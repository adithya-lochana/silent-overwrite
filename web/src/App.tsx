import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { listStrategies, listTickets, resetTickets } from './api';
import { EditForm } from './EditForm';
import { readSettings, Settings, USERS, User, writeSettings } from './settings';

export function App() {
  const queryClient = useQueryClient();
  const [settings, setSettings] = useState<Settings>(() => readSettings());
  const [editingId, setEditingId] = useState<number | null>(null);

  useEffect(() => writeSettings(settings), [settings]);

  const tickets = useQuery({ queryKey: ['tickets'], queryFn: listTickets });
  const strategies = useQuery({ queryKey: ['strategies'], queryFn: listStrategies, staleTime: Infinity });

  const reset = useMutation({
    mutationFn: resetTickets,
    onSuccess: (data) => {
      setEditingId(null);
      queryClient.setQueryData(['tickets'], data);
      queryClient.removeQueries({ queryKey: ['ticket'] });
    },
  });

  const activeStrategy = strategies.data?.find((s) => s.name === settings.strategy);

  return (
    <main>
      <header className="toolbar">
        <h1>Silent Overwrite</h1>

        <label>
          Editing as{' '}
          <select
            value={settings.user}
            onChange={(e) => setSettings({ ...settings, user: e.target.value as User })}
          >
            {USERS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>

        <label>
          Save strategy{' '}
          <select
            value={settings.strategy}
            onChange={(e) => setSettings({ ...settings, strategy: e.target.value })}
            disabled={!strategies.data}
          >
            {strategies.data?.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </label>

        <label className="trap">
          <input
            type="checkbox"
            checked={settings.refetchTrap}
            onChange={(e) => setSettings({ ...settings, refetchTrap: e.target.checked })}
          />{' '}
          Refetch trap
        </label>

        <button type="button" onClick={() => reset.mutate()} disabled={reset.isPending}>
          Reset tickets
        </button>
      </header>

      {activeStrategy && <p className="strategy-note">{activeStrategy.description}</p>}

      <section aria-labelledby="tickets-heading">
        <h2 id="tickets-heading">Tickets</h2>
        {tickets.isPending && <p>Loading tickets…</p>}
        {tickets.isError && <p role="alert">Could not load tickets. Is the API running?</p>}
        {tickets.data && (
          <table>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Title</th>
                <th scope="col">Status</th>
                <th scope="col">Priority</th>
                <th scope="col">Assignee</th>
                <th scope="col">Version</th>
                <th scope="col"><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {tickets.data.map((t) => (
                <tr key={t.id}>
                  <td>{t.id}</td>
                  <td>{t.title}</td>
                  <td>{t.status}</td>
                  <td>{t.priority}</td>
                  <td>{t.assignee || '—'}</td>
                  <td>{t.version}</td>
                  <td>
                    <button type="button" onClick={() => setEditingId(t.id)} aria-label={`Edit ticket ${t.id}`}>
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {editingId !== null && (
        // A new key starts a new edit: the form captures the version again.
        <EditForm
          key={editingId}
          ticketId={editingId}
          strategy={settings.strategy}
          user={settings.user}
          refetchTrap={settings.refetchTrap}
          onClose={() => setEditingId(null)}
        />
      )}
    </main>
  );
}
