import { ChartBar } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { allRuns, latestPerStrategy, RaceRun } from './race-results';
import { STRATEGY_INFO } from './strategy-info';

const ORDER = ['last-write-wins', 'app-compare', 'orm-version-column', 'conditional-409', 'etag-412'];

const when = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

/** The race script's committed results: lost writes per strategy, as a chart and a table. */
export function RaceResults({ runs = allRuns() }: { runs?: RaceRun[] }) {
  if (runs.length === 0) return null;
  const latest = latestPerStrategy(runs, ORDER);
  const scale = Math.max(...latest.map((r) => r.attempted), 1);

  return (
    <Card role="region" aria-labelledby="race-heading">
      <CardHeader>
        <CardTitle id="race-heading" className="flex items-center gap-2">
          <ChartBar aria-hidden="true" className="size-5 text-muted-foreground" />
          Race results: many saves at once
        </CardTitle>
        <CardDescription>
          The race script sends many concurrent saves to one ticket with one strategy and counts accepted saves whose
          change is missing at the end. These are the committed runs from <code>race/results/</code>; nothing here is
          measured in your browser.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <figure className="flex flex-col gap-3">
          <figcaption className="text-sm font-medium">Lost writes in the newest run without delay, per strategy</figcaption>
          <ul className="flex flex-col gap-2" aria-label="Lost writes per strategy">
            {latest.map((run) => {
              const protects = STRATEGY_INFO[run.strategy]?.protects;
              return (
                <li
                  key={run.strategy}
                  data-strategy={run.strategy}
                  className="grid grid-cols-[9rem_1fr] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[10rem_1fr_15rem]"
                >
                  <span className="font-mono text-xs">{run.strategy}</span>
                  <span className="h-4 overflow-hidden rounded-sm bg-muted" aria-hidden="true">
                    <span
                      className={`block h-full ${protects ? 'bg-emerald-500' : 'bg-red-500'}`}
                      style={{ width: `${(run.lost / scale) * 100}%` }}
                    />
                  </span>
                  <span className="col-start-2 sm:col-start-auto">
                    <strong>{run.lost}</strong> lost of {run.accepted} accepted ({run.attempted} sent)
                  </span>
                </li>
              );
            })}
          </ul>
        </figure>

        <Table aria-label="All race runs">
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Date</TableHead>
              <TableHead scope="col">Strategy</TableHead>
              <TableHead scope="col" className="text-right">Writers</TableHead>
              <TableHead scope="col" className="text-right">Saves sent</TableHead>
              <TableHead scope="col" className="text-right">Delay</TableHead>
              <TableHead scope="col">Isolation</TableHead>
              <TableHead scope="col" className="text-right">Accepted</TableHead>
              <TableHead scope="col" className="text-right">Refused</TableHead>
              <TableHead scope="col" className="text-right">Lost</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.map((run) => (
              <TableRow key={`${run.date}-${run.strategy}`}>
                <TableCell className="whitespace-nowrap">{when(run.date)}</TableCell>
                <TableCell className="font-mono text-xs">{run.strategy}</TableCell>
                <TableCell className="text-right">{run.parameters.writers}</TableCell>
                <TableCell className="text-right">{run.parameters.iterations}</TableCell>
                <TableCell className="text-right">{run.parameters.delayMs} ms</TableCell>
                <TableCell>{run.transactionIsolation}</TableCell>
                <TableCell className="text-right">{run.accepted}</TableCell>
                <TableCell className="text-right">{run.refused}</TableCell>
                <TableCell className="text-right font-semibold">{run.lost}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
