import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

const BACKEND = process.env.BACKEND_INTERNAL_URL ?? 'http://backend:8000/api';
const PORT = Number(process.env.MCP_PORT ?? 3000);
const USER_ID = Number(process.env.DEFAULT_USER_ID ?? 1);

type ApiEnvelope<T> = { data: T };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(`${BACKEND}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': String(USER_ID),
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
    });

    if (response.status === 204) {
      return undefined as T;
    }

    const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T> & { message?: string };
    if (!response.ok) {
      throw new Error(payload.message ?? `Backend error ${response.status}`);
    }
    return payload.data;
  } finally {
    clearTimeout(timeout);
  }
}

function ok(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] };
}

function fail(error: unknown) {
  const message = error instanceof Error ? error.message : 'Unknown error';
  return { isError: true, content: [{ type: 'text' as const, text: message }] };
}

const server = new McpServer({ name: 'smarttask-mcp-server', version: '1.0.0' });

server.registerTool(
  'get_tasks',
  {
    description: 'List tasks for the current user, optionally filtered by status and priority.',
    inputSchema: {
      status: z.enum(['pending', 'in_progress', 'completed']).optional(),
      priority: z.enum(['low', 'medium', 'high']).optional(),
    },
  },
  async (args) => {
    try {
      const query = new URLSearchParams();
      if (args.status) query.set('status', args.status);
      if (args.priority) query.set('priority', args.priority);
      return ok(await api(`/tasks?${query}`));
    } catch (error) {
      return fail(error);
    }
  },
);

server.registerTool(
  'create_task',
  {
    description: 'Create a task for the current user.',
    inputSchema: {
      title: z.string().min(1).max(255),
      description: z.string().optional(),
      priority: z.enum(['low', 'medium', 'high']).default('medium'),
      due_date: z.string().optional(),
    },
  },
  async (args) => {
    try {
      return ok(await api('/tasks', { method: 'POST', body: JSON.stringify(args) }));
    } catch (error) {
      return fail(error);
    }
  },
);

server.registerTool(
  'complete_task',
  {
    description: 'Mark a task as completed.',
    inputSchema: { task_id: z.number().int().positive() },
  },
  async ({ task_id }) => {
    try {
      return ok(await api(`/tasks/${task_id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'completed' }),
      }));
    } catch (error) {
      return fail(error);
    }
  },
);

server.registerTool(
  'delete_task',
  {
    description: 'Delete a task. Requires explicit confirmation from the user.',
    inputSchema: {
      task_id: z.number().int().positive(),
      confirmation: z.literal(true),
    },
  },
  async ({ task_id }) => {
    try {
      await api(`/tasks/${task_id}`, { method: 'DELETE' });
      return ok({ deleted: true, task_id });
    } catch (error) {
      return fail(error);
    }
  },
);

server.registerResource(
  'all-tasks',
  'tasks://all',
  { description: 'All tasks owned by the current user' },
  async () => {
    try {
      const tasks = await api('/tasks');
      return { contents: [{ uri: 'tasks://all', mimeType: 'application/json', text: JSON.stringify(tasks) }] };
    } catch (error) {
      return { contents: [{ uri: 'tasks://all', mimeType: 'text/plain', text: String(error) }] };
    }
  },
);

server.registerPrompt(
  'daily_report',
  { description: 'Generate a daily report from the current tasks', argsSchema: {} },
  async () => ({
    messages: [{
      role: 'user',
      content: { type: 'text', text: 'Summarize pending tasks and high priority items for today.' },
    }],
  }),
);

const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
await server.connect(transport);

createServer(async (req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok' }));
    return;
  }
  if (req.url !== '/mcp') {
    res.writeHead(404);
    res.end();
    return;
  }
  await transport.handleRequest(req, res);
}).listen(PORT, '0.0.0.0', () => {
  console.log(`MCP server listening on http://0.0.0.0:${PORT}/mcp`);
});
