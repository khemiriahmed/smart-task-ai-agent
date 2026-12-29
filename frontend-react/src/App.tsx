import { useCallback, useEffect, useState } from 'react';
import './App.css';

type Task = {
  id: number;
  title: string;
  description: string | null;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'in_progress' | 'completed';
  due_date: string | null;
};

type ChatResult = {
  reply: string;
  tool?: string;
  toolArguments?: Record<string, unknown>;
  toolStatus?: 'success' | 'error';
  needsConfirmation?: boolean;
};

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api';
const AGENT_URL = import.meta.env.VITE_AGENT_URL ?? 'http://localhost:8081';

const USER_HEADERS = { 'Content-Type': 'application/json', 'X-User-Id': '1' };

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<Task['priority']>('medium');
  const [dueDate, setDueDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [message, setMessage] = useState('');
  const [chat, setChat] = useState<ChatResult[]>([]);
  const [pendingTool, setPendingTool] = useState<ChatResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [chatError, setChatError] = useState('');
  const [error, setError] = useState('');

  const loadTasks = useCallback(async () => {
    setError('');
    const query = new URLSearchParams();
    if (statusFilter) query.set('status', statusFilter);
    if (priorityFilter) query.set('priority', priorityFilter);
    try {
      const response = await fetch(`${API_URL}/tasks?${query}`, { headers: { 'X-User-Id': '1' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = (await response.json()) as { data: Task[] };
      setTasks(payload.data);
    } catch {
      setError('Impossible de charger les tâches.');
    }
  }, [statusFilter, priorityFilter]);

  useEffect(() => { void loadTasks(); }, [loadTasks]);

  const createTask = async () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setError('');
    try {
      const response = await fetch(`${API_URL}/tasks`, {
        method: 'POST',
        headers: USER_HEADERS,
        body: JSON.stringify({ title: trimmed, priority, due_date: dueDate || null }),
      });
      if (!response.ok) throw new Error('create');
      const payload = (await response.json()) as { data: Task };
      setTitle('');
      setDueDate('');
      setTasks(prev => [payload.data, ...prev]);
    } catch {
      setError('Création refusée par l’API.');
    }
  };

  const changeStatus = async (id: number, status: Task['status']) => {
    setBusyId(id);
    try {
      const response = await fetch(`${API_URL}/tasks/${id}/status`, {
        method: 'PATCH',
        headers: USER_HEADERS,
        body: JSON.stringify({ status }),
      });
      if (!response.ok) throw new Error('status');
      const payload = (await response.json()) as { data: Task };
      setTasks(prev => prev.map(task => (task.id === id ? payload.data : task)));
    } catch {
      setError('Mise à jour impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const removeTask = async (id: number) => {
    setBusyId(id);
    try {
      const response = await fetch(`${API_URL}/tasks/${id}`, { method: 'DELETE', headers: { 'X-User-Id': '1' } });
      if (!response.ok) throw new Error('delete');
      setTasks(prev => prev.filter(task => task.id !== id));
    } catch {
      setError('Suppression impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const sendMessage = async (confirmation?: boolean) => {
    if (!message.trim()) return;
    setLoading(true);
    setChatError('');
    try {
      const response = await fetch(`${AGENT_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, confirmation }),
      });
      const result = (await response.json()) as ChatResult;
      if (!response.ok && response.status !== 502) {
        setChatError(result.reply);
      }
      setChat(prev => [...prev, result]);
      setPendingTool(result.needsConfirmation ? result : null);
      await loadTasks();
    } catch {
      setChatError('Agent indisponible.');
      setChat(prev => [...prev, { reply: 'Agent indisponible.', toolStatus: 'error' }]);
    } finally {
      setLoading(false);
      setMessage('');
    }
  };

  return (
    <main>
      <h1>SmartTask AI Agent</h1>

      <section>
        <h2>Nouvelle tâche</h2>
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Titre" />
        <select value={priority} onChange={e => setPriority(e.target.value as Task['priority'])}>
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
        </select>
        <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
        <button onClick={() => void createTask()}>Créer</button>
      </section>

      <section>
        <h2>Filtres</h2>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">Tous statuts</option>
          <option value="pending">pending</option>
          <option value="in_progress">in_progress</option>
          <option value="completed">completed</option>
        </select>
        <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}>
          <option value="">Toutes priorités</option>
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
        </select>
      </section>

      {error && <p className="error">{error}</p>}

      <section>
        <h2>Tâches</h2>
        <ul>
          {tasks.length === 0 && <li>Aucune tâche.</li>}
          {tasks.map(task => (
            <li key={task.id}>
              <strong>{task.title}</strong> — {task.priority} / {task.status}
              {task.due_date && <small> — échéance: {task.due_date.slice(0, 10)}</small>}
              <button disabled={busyId === task.id || task.status === 'completed'} onClick={() => void changeStatus(task.id, 'completed')}>
                Terminer
              </button>
              <button disabled={busyId === task.id} onClick={() => void removeTask(task.id)}>Supprimer</button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Chat IA</h2>
        <input
          value={message}
          onChange={e => setMessage(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') void sendMessage(); }}
          placeholder="Crée une tâche pour…"
          disabled={loading}
        />
        <button disabled={loading || !message.trim()} onClick={() => void sendMessage()}>
          {loading ? 'Envoi…' : 'Envoyer'}
        </button>
        {chatError && <p className="error">{chatError}</p>}
        {pendingTool && (
          <div className="confirm">
            <span>{pendingTool.reply}</span>
            <button onClick={() => void sendMessage(true)}>Confirmer</button>
            <button onClick={() => setPendingTool(null)}>Annuler</button>
          </div>
        )}
        <ul>
          {chat.map((item, index) => (
            <li key={index} className={item.toolStatus === 'error' ? 'error' : 'ok'}>
              {item.reply}
              {item.tool && (
                <small>
                  {' '}— outil: <code>{item.tool}</code> ({item.toolStatus})
                </small>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
