import type { Overview } from '../types';
import { plural } from '../lib/parse';

/** Resumo curto do notebook: só o que o estudante reconhece (arquivos e páginas), sem contagens técnicas. */
export function TotalsLine({ totais }: { totais: Overview['totais'] }) {
  if (totais.arquivos === 0) return null;
  return (
    <p className="text-sm text-slate-700 tabular-nums dark:text-slate-300">
      {plural(totais.arquivos, 'arquivo', 'arquivos')} · {plural(totais.paginas, 'página', 'páginas')}
    </p>
  );
}
