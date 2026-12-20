import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { listStrategies, listTickets, resetTickets } from './api';
import { EditForm } from './EditForm';
import { readSettings, Settings, USERS, User, writeSettings } from './settings';

export function App() {
  const queryClient = useQueryClient();
  const [settings, setSettings] = useState<Settings>(() => readSettings());
  const [editingId, setEditingId] = useState<number | null>(null);
  const userId = useId();
  const trapId = useId();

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

  return (
    <div className="min-h-screen bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Silent Overwrite</h1>
            <p className="text-sm text-muted-foreground">
              Two people edit the same ticket. Watch which save strategies lose a change without telling anyone.
            </p>
          </div>
          <Button variant="outline" onClick={() => reset.mutate()} disabled={reset.isPending}>
            <RotateCcw aria-hidden="true" />
            Reset tickets
          </Button>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-6">
        <Card>
          <CardHeader>
            <CardTitle>Save strategy</CardTitle>
            <CardDescription>
              Choose how the API decides whether a save may overwrite the stored ticket. Every save from this window
              uses the selected strategy.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <RadioGroup
              aria-label="Save strategy"
              value={settings.strategy}
              onValueChange={(strategy) => setSettings({ ...settings, strategy })}
              className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3"
            >
              {strategies.data?.map((s) => {
                const selected = s.name === settings.strategy;
                return (
                  <label
                    key={s.name}
                    className={
                      'relative flex cursor-pointer flex-col gap-2 rounded-lg border bg-background p-3 transition-colors ' +
                      'hover:border-primary/50 hover:bg-accent/50 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 ' +
                      (selected ? 'border-primary bg-primary/5 ring-1 ring-primary' : '')
                    }
                  >
                    <span className="flex items-center gap-2">
                      <RadioGroupItem
                        value={s.name}
                        aria-labelledby={`strategy-${s.name}-name`}
                        aria-describedby={`strategy-${s.name}`}
                      />
                      <span id={`strategy-${s.name}-name`} className="font-mono text-xs font-semibold">
                        {s.name}
                      </span>
                    </span>
                    <span id={`strategy-${s.name}`} className="text-xs leading-snug text-muted-foreground">
                      {s.description}
                    </span>
                  </label>
                );
              })}
            </RadioGroup>

            <div className="flex flex-wrap items-center gap-6">
              <div className="flex items-center gap-2">
                <Label htmlFor={userId}>Editing as</Label>
                <NativeSelect
                  id={userId}
                  value={settings.user}
                  onChange={(e) => setSettings({ ...settings, user: e.target.value as User })}
                >
                  {USERS.map((u) => (
                    <NativeSelectOption key={u}>{u}</NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id={trapId}
                  checked={settings.refetchTrap}
                  onCheckedChange={(refetchTrap) => setSettings({ ...settings, refetchTrap })}
                />
                <Label htmlFor={trapId}>Refetch trap</Label>
                {settings.refetchTrap && <Badge variant="destructive">on</Badge>}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle id="tickets-heading">Tickets</CardTitle>
          </CardHeader>
          <CardContent>
            {tickets.isPending && <p className="text-sm text-muted-foreground">Loading tickets…</p>}
            {tickets.isError && (
              <p role="alert" className="text-sm text-destructive">
                Could not load tickets. Is the API running?
              </p>
            )}
            {tickets.data && (
              <Table aria-labelledby="tickets-heading">
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">#</TableHead>
                    <TableHead scope="col">Title</TableHead>
                    <TableHead scope="col">Status</TableHead>
                    <TableHead scope="col">Priority</TableHead>
                    <TableHead scope="col">Assignee</TableHead>
                    <TableHead scope="col">Version</TableHead>
                    <TableHead scope="col">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tickets.data.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell>{t.id}</TableCell>
                      <TableCell className="font-medium">{t.title}</TableCell>
                      <TableCell>{t.status}</TableCell>
                      <TableCell>{t.priority}</TableCell>
                      <TableCell>{t.assignee || '—'}</TableCell>
                      <TableCell>
                        <Badge variant="secondary">{t.version}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingId(t.id)}
                          aria-label={`Edit ticket ${t.id}`}
                        >
                          Edit
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Dialog open={editingId !== null} onOpenChange={(open) => !open && setEditingId(null)}>
          <DialogContent
            showCloseButton={false}
            aria-describedby={undefined}
            className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
          >
            <DialogTitle className="sr-only">Edit ticket {editingId}</DialogTitle>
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
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
