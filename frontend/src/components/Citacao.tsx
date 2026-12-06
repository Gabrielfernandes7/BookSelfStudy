import { useId, useState } from 'react';
import { FileText, CircleHelp } from 'lucide-react';
import type { Trecho } from '../types';

interface Props {
  arquivo: string;
  pagina: number;
  /** Trechos recuperados com esse arquivo e página; vazio = não verificada */
  trechos: Trecho[];
  /** false em mensagens antigas, sem trechos guardados: não dá para verificar nem negar */
  verificavel: boolean;
}

/** Chip de citação com popover (hover e foco de teclado). Não navega para lugar nenhum. */
export default function Citacao({ arquivo, pagina, trechos, verificavel }: Props) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  const naoVerificada = verificavel && trechos.length === 0;

  const estilo = naoVerificada
    ? 'border-dashed border-slate-500 bg-transparent text-slate-700 dark:border-slate-400 dark:text-slate-300'
    : 'border-blue-300 bg-blue-50 text-blue-900 dark:border-slate-600 dark:bg-slate-700 dark:text-blue-200';

  return (
    <span
      className="relative mx-0.5 inline-block align-baseline"
      onMouseEnter={() => setAberto(true)}
      onMouseLeave={() => setAberto(false)}
      onBlur={() => setAberto(false)}
      onKeyDown={e => e.key === 'Escape' && setAberto(false)}
    >
      <button
        type="button"
        aria-describedby={id}
        onFocus={() => setAberto(true)}
        className={`inline-flex max-w-[16rem] items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-semibold leading-tight ${estilo}`}
      >
        {naoVerificada ? <CircleHelp size={12} className="flex-shrink-0" aria-hidden="true" /> : <FileText size={12} className="flex-shrink-0" aria-hidden="true" />}
        <span className="truncate">{arquivo} · pág. {pagina}</span>
        {naoVerificada && <span className="sr-only"> (fonte não verificada)</span>}
      </button>
      <span
        id={id}
        role="tooltip"
        hidden={!aberto}
        className="absolute bottom-full left-0 z-30 block w-80 max-w-[80vw] pb-1.5 text-left"
      >
       <span className="block rounded-lg border border-slate-300 bg-white p-3 text-sm font-normal leading-snug text-slate-900 shadow-lg dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
        <span className="block break-words text-xs font-semibold text-slate-700 dark:text-slate-300">
          {arquivo} · pág. {pagina}
        </span>
        {naoVerificada ? (
          <span className="mt-1 block text-slate-800 dark:text-slate-200">
            Fonte não verificada: este trecho não foi recuperado para esta resposta, então o modelo pode ter citado algo que não está nas fontes usadas.
          </span>
        ) : !verificavel ? (
          <span className="mt-1 block text-slate-800 dark:text-slate-200">
            O texto do trecho não foi guardado para esta mensagem antiga.
          </span>
        ) : (
          <span className="mt-1 block max-h-56 space-y-2 overflow-y-auto">
            {trechos.map(t => (
              <span key={t.id} className="block whitespace-pre-wrap break-words border-l-2 border-blue-600 pl-2 dark:border-blue-400">{t.texto}</span>
            ))}
          </span>
        )}
       </span>
      </span>
    </span>
  );
}
