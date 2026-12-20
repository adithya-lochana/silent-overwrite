import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { listStrategies, listTickets, resetTickets } from './api';
import { readSettings, Settings, USERS, User, writeSettings } from './settings';

export function App() {
  const queryClient = useQueryClient();
  const [settings, setSettings] = useState<Settings>(() => readSettings());

  useEffect(() => writeSettings(settings), [settings]);

  const tickets = useQuery({ queryKey: ['tickets'], queryFn: listTickets });
  const strategies = useQuery({ queryKey: ['strategies'], queryFn: listStrategies, staleTime: Infinity });

  const reset = useMutation({
    mutationFn: resetTickets,
    onSuccess: (data) => queryClient.setQueryData(['tickets'], data),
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
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
