import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { z } from 'zod';

const MCP_URL = process.env.MCP_SERVER_URL ?? 'http://mcp-server:3000/mcp';
const PORT = Number(process.env.AGENT_PORT ?? 8081);
const API_KEY = process.env.OPENAI_API_KEY ?? '';
const MODEL = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';

type ToolCall = { name: string; arguments: Record<string, unknown> };
type ChatResult = {
  reply: string;
  tool?: string;
  toolArguments?: Record<string, unknown>;
  toolStatus?: 'success' | 'error';
  needsConfirmation?: boolean;
};

let client = new Client({ name: 'smarttask-ai-agent', version: '1.0.0' });
let mcpConnected = false;
let cachedTools: { name: string; description?: string; inputSchema: unknown }[] | null = null;
let cachedToolsAt = 0;
const TOOLS_TTL_MS = 60_000;

async function ensureMcpConnection(): Promise<Client> {
  if (mcpConnected) return client;
  const next = new Client({ name: 'smarttask-ai-agent', version: '1.0.0' });
  await next.connect(new StreamableHTTPClientTransport(new URL(MCP_URL)));
  client = next;
  mcpConnected = true;
  console.log(`Connected to MCP server at ${MCP_URL}`);
  return client;
}

async function getTools() {
  const connected = await ensureMcpConnection();
  const now = Date.now();
  if (!cachedTools || now - cachedToolsAt > TOOLS_TTL_MS) {
    const listed = await connected.listTools();
    cachedTools = listed.tools.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }));
    cachedToolsAt = now;
  }
  return cachedTools;
}

try {
  await ensureMcpConnection();
} catch (error) {
  console.error(`MCP server unavailable at startup: ${error instanceof Error ? error.message : 'unknown'}`);
}

function parseToolCall(text: string): ToolCall | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as { name?: string; arguments?: Record<string, unknown> };
    if (!parsed.name) return null;
    return { name: parsed.name, arguments: parsed.arguments ?? {} };
  } catch {
    return null;
  }
}

async function providerDecision(message: string): Promise<ToolCall | null> {
  if (!API_KEY) {
    const lower = message.toLowerCase();
    if (lower.includes('supprim') || lower.includes('delete')) {
      const id = message.match(/\b(\d+)\b/)?.[1];
      return id ? { name: 'delete_task', arguments: { task_id: Number(id) } } : null;
    }
    if (lower.includes('termin') || lower.includes('complete') || lower.includes('fini')) {
      const id = message.match(/\b(\d+)\b/)?.[1];
      return id ? { name: 'complete_task', arguments: { task_id: Number(id) } } : null;
    }
    if (lower.includes('liste') || lower.includes('list') || lower.includes('montre') || lower.includes('voir')) {
      return { name: 'get_tasks', arguments: {} };
    }
    if (lower.includes('cré') || lower.includes('cre') || lower.includes('create') || lower.includes('ajoute')) {
      const title = message.replace(/^(crée|créer|cree|create|ajoute)[^:]*:\s*/i, '').trim();
      return title ? { name: 'create_task', arguments: { title, priority: 'medium' } } : null;
    }
    return null;
  }

  const tools = await getTools();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        messages: [
          {
            role: 'system',
            content: `Choose one MCP tool or answer with no_tool. Available tools: ${JSON.stringify(tools)}. Reply with JSON only: {"name":"tool_name","arguments":{}} or {"name":"no_tool"}. For delete_task, never set confirmation unless the user explicitly confirms.`,
          },
          { role: 'user', content: message },
        ],
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`AI provider error ${response.status}`);
    const payload = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const call = parseToolCall(payload.choices?.[0]?.message?.content ?? '');
    return call?.name === 'no_tool' ? null : call;
  } finally {
    clearTimeout(timeout);
  }
}

const BodySchema = z.object({
  message: z.string().min(1).max(2000),
  confirmation: z.boolean().optional(),
});

createServer(async (req, res) => {
  const send = (status: number, payload: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
  };

  if (req.url === '/health') return send(200, { status: 'ok', mcpConnected });
  if (req.url === '/tools') {
    try {
      const tools = await getTools();
      return send(200, { tools: tools.map(t => t.name) });
    } catch {
      return send(503, { tools: [], message: 'MCP server indisponible' });
    }
  }
  if (req.url !== '/chat' || req.method !== 'POST') return send(404, { message: 'Not found' });

  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);

  try {
    const body = BodySchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    const call = await providerDecision(body.message);

    if (!call) {
      return send(200, { reply: 'Je ne peux pas encore effectuer cette demande. Précisez la tâche à créer, à lister, à terminer ou à supprimer.' } satisfies ChatResult);
    }

    if (call.name === 'delete_task') {
      const confirmed = body.confirmation === true;
      if (!confirmed) {
        return send(200, {
          reply: 'Confirmez-vous la suppression de cette tâche ?',
          tool: 'delete_task',
          toolArguments: call.arguments,
          needsConfirmation: true,
        } satisfies ChatResult);
      }
      call.arguments.confirmation = true;
    }

    await ensureMcpConnection();
    const raw = await client.callTool({ name: call.name, arguments: call.arguments });
    const result = raw as { isError?: boolean; content: { type: string; text?: string }[] };
    const isError = result.isError === true;
    const text = result.content
      .filter((item) => item.type === 'text' && typeof item.text === 'string')
      .map(item => item.text ?? '')
      .join('\n');

    const reply = isError
      ? `L'outil ${call.name} a échoué : ${text}`
      : `Action ${call.name} effectuée avec succès. ${text}`;

    send(isError ? 502 : 200, {
      reply,
      tool: call.name,
      toolArguments: call.arguments,
      toolStatus: isError ? 'error' : 'success',
    } satisfies ChatResult);
  } catch (error) {
    mcpConnected = false;
    cachedTools = null;
    cachedToolsAt = 0;
    const message = error instanceof Error ? error.message : 'Erreur inconnue';
    send(502, { reply: `Erreur de l'agent : ${message}`, toolStatus: 'error' } satisfies ChatResult);
  }
}).listen(PORT, '0.0.0.0', () => {
  console.log(`AI agent listening on http://0.0.0.0:${PORT}`);
});
