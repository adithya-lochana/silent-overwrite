import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { STRATEGY_INFO } from './strategy-info';

/** Explains the selected strategy: what its save does, its SQL, and whether it protects saves. */
export function StrategyCard({ name }: { name: string }) {
  const info = STRATEGY_INFO[name];
  if (!info) return null;
  const Icon = info.protects ? ShieldCheck : ShieldAlert;

  return (
    <section
      aria-label={`How ${name} saves`}
      className={
        'flex flex-col gap-3 rounded-lg border p-4 ' +
        (info.protects ? 'border-emerald-300 bg-emerald-50/60' : 'border-red-300 bg-red-50/60')
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-semibold">{name}</span>
        <span
          data-testid="protects-label"
          className={
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ' +
            (info.protects ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800')
          }
        >
          <Icon className="size-3.5" aria-hidden="true" />
          {info.protects ? 'Protects saves' : 'Does not protect saves'}
        </span>
      </div>
      <p className="text-sm">{info.summary}</p>

      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-muted-foreground">The save runs</span>
        <pre className="overflow-x-auto rounded-md bg-zinc-900 px-3 py-2 font-mono text-xs leading-relaxed text-zinc-100">
          {info.sql.join('\n')}
        </pre>
      </div>

      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium text-muted-foreground">A save from an old version gets</dt>
          <dd>{info.staleSave}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">{info.protects ? 'Why it holds' : 'Where the change gets lost'}</dt>
          <dd>{info.why}</dd>
        </div>
      </dl>
    </section>
  );
}
