import { useId, useRef, useState } from 'react';
import type { Trecho } from '../types';

interface Props {
  /** Número da citação na resposta (1, 2, 3...); o mesmo do rodapé "Fontes" */
  numero?: number;
  arquivo: string;
  pagina: number;
  /** Partes do arquivo lidas para esta resposta, com esse arquivo e página; vazio = não confirmada */
  trechos: Trecho[];
  /** false em mensagens antigas, sem o texto guardado: não dá para confirmar nem negar */
  verificavel: boolean;
}

/**
 * Citação compacta: só o número no meio do texto, para não interromper a leitura.
 * Arquivo, página e o texto usado aparecem no popover (hover ou foco de teclado).
 */
export default function Citacao({ numero, arquivo, pagina, trechos, verificavel }: Props) {
  const [aberto, setAberto] = useState(false);
  // Perto do topo da tela o popover abriria por baixo do cabeçalho fixo; nesse caso abre para baixo
  const [paraBaixo, setParaBaixo] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const id = useId();
  const abrir = () => {
    setParaBaixo((ref.current?.getBoundingClientRect().top ?? 999) < 320);
    setAberto(true);
  };
  const naoConfirmada = verificavel && trechos.length === 0;

  const estilo = naoConfirmada
    ? 'border border-dashed border-slate-500 bg-transparent text-slate-800 dark:border-slate-400 dark:text-slate-200'
    : 'bg-blue-100 text-blue-900 hover:bg-blue-200 dark:bg-slate-700 dark:text-blue-100 dark:hover:bg-slate-600';

  return (
    <span
      className="relative mx-0.5 inline-block align-baseline"
      onMouseEnter={abrir}
      onMouseLeave={() => setAberto(false)}
      onBlur={() => setAberto(false)}
      onKeyDown={e => e.key === 'Escape' && setAberto(false)}
    >
      <button
        ref={ref}
        type="button"
        aria-describedby={id}
        aria-label={`Fonte ${numero ?? ''}: ${arquivo}, página ${pagina}${naoConfirmada ? ' (não confirmada)' : ''}`}
        onFocus={abrir}
        className={`inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 text-xs font-bold tabular-nums leading-none transition-colors ${estilo}`}
      >
        {numero ?? `p. ${pagina}`}
        {naoConfirmada && <span aria-hidden="true">?</span>}
      </button>
      <span
        id={id}
        role="tooltip"
        hidden={!aberto}
        className={`absolute left-0 z-30 block w-80 max-w-[80vw] text-left ${paraBaixo ? 'top-full pt-1.5' : 'bottom-full pb-1.5'}`}
      >
        <span className="block rounded-lg border border-slate-300 bg-white p-3 text-sm font-normal leading-snug text-slate-900 shadow-lg dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
          <span className="block break-words text-xs font-semibold text-slate-700 dark:text-slate-300">
            {arquivo} · pág. {pagina}
          </span>
          {naoConfirmada ? (
            <span className="mt-1 block text-slate-800 dark:text-slate-200">
              Não confirmada: esta página não estava entre as partes lidas para esta resposta. Confira no arquivo.
            </span>
          ) : !verificavel ? (
            <span className="mt-1 block text-slate-800 dark:text-slate-200">
              O texto citado não foi guardado nesta mensagem antiga.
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
