import type { Overview, StudyMode } from '../types';
import { plural } from '../lib/parse';

export function TotalsLine({ totais }: { totais: Overview['totais'] }) {
  return (
    <p className="text-sm text-slate-600 dark:text-slate-400">
      {plural(totais.arquivos, 'arquivo', 'arquivos')} · {plural(totais.paginas, 'página', 'páginas')} ·{' '}
      {plural(totais.trechos_indexados, 'trecho', 'trechos')} · {plural(totais.perguntas_feitas, 'pergunta', 'perguntas')}
    </p>
  );
}

interface SuggestionsProps {
  overview: Overview | null;
  busy: boolean;
  onRun: (mode: StudyMode) => void;
  /** "list" no painel lateral, "empty" no estado vazio do chat */
  variant?: 'list' | 'empty';
}

export function SuggestionList({ overview, busy, onRun, variant = 'list' }: SuggestionsProps) {
  const suggestions = overview?.sugestoes ?? [];
  if (suggestions.length === 0) {
    return <p className="text-sm text-slate-600 dark:text-slate-400">Sem sugestões por enquanto. Envie um arquivo para começar.</p>;
  }
  return (
    <ul className={variant === 'empty' ? 'space-y-2 text-left' : 'space-y-1'}>
      {suggestions.map(s => (
        <li key={s.texto}>
          {s.modo ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onRun(s.modo as StudyMode)}
              className="w-full min-h-9 text-left px-3 py-2 rounded-lg text-sm font-semibold text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-slate-700 disabled:opacity-50 disabled:hover:bg-transparent border border-slate-300 dark:border-slate-600"
            >
              {s.texto}
            </button>
          ) : (
            <p className="px-3 py-2 text-sm text-slate-700 dark:text-slate-300">{s.texto}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

export function OverviewPanel({ overview, busy, onRun }: Omit<SuggestionsProps, 'variant'>) {
  return (
    <section aria-labelledby="visao-geral" className="space-y-3">
      <h3 id="visao-geral" className="text-base font-bold">Visão geral</h3>
      {overview ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          {[
            ['Arquivos', `${overview.totais.arquivos_prontos}/${overview.totais.arquivos} prontos`],
            ['Páginas', overview.totais.paginas],
            ['Trechos', overview.totais.trechos_indexados],
            ['Perguntas', overview.totais.perguntas_feitas],
          ].map(([label, value]) => (
            <div key={label as string} className="flex justify-between col-span-2">
              <dt className="text-slate-600 dark:text-slate-400">{label}</dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-400">Carregando visão geral...</p>
      )}
      <div>
        <h4 className="text-sm font-semibold mb-1">Sugestões de estudo</h4>
        <SuggestionList overview={overview} busy={busy} onRun={onRun} />
      </div>
    </section>
  );
}
