import { useMemo, useState } from 'react';
import { BrainCircuit, Copy, Check, AlertTriangle, SearchX, Loader2, Square } from 'lucide-react';
import type { Message } from '../types';
import { parseFlashcards, parseQuestions } from '../lib/parse';
import Flashcards from './Flashcards';
import Markdown from './Markdown';

function AssistantContent({ msg }: { msg: Message }) {
  const fontes = msg.sources ?? [];
  const mdProps = { fontes, trechos: msg.trechos };
  // Os parsers rodam uma vez por mensagem, não a cada render
  const cards = useMemo(
    () => (msg.cartoes && msg.cartoes.length > 0 ? msg.cartoes : parseFlashcards(msg.content)),
    [msg.cartoes, msg.content],
  );
  const pairs = useMemo(() => (cards.length > 0 ? null : parseQuestions(msg.content)), [cards, msg.content]);
  if (msg.streaming) return <Markdown texto={msg.content} {...mdProps} />;
  if (cards.length > 0) return <Flashcards cartoes={cards} />;
  if (pairs) {
    return (
      <div className="space-y-2">
        {pairs.map((p, i) => (
          <details key={i} className="group rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-3 open:bg-slate-50 dark:open:bg-slate-900">
            <summary className="cursor-pointer font-semibold list-none flex items-start gap-2">
              <span className="text-blue-800 dark:text-blue-300">{i + 1}.</span>
              <span className="flex-1">{p.pergunta}</span>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400 group-open:hidden">Mostrar resposta</span>
            </summary>
            <div className="mt-3 border-t border-slate-200 dark:border-slate-700 pt-3">
              <Markdown texto={p.resposta} {...mdProps} />
            </div>
          </details>
        ))}
      </div>
    );
  }
  return <Markdown texto={msg.content} {...mdProps} />;
}

function CopyButton({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      // Sem permissão de área de transferência: o usuário pode selecionar o texto manualmente.
    }
  };
  return (
    <button
      type="button"
      onClick={copiar}
      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 min-h-9"
    >
      {copiado ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {copiado ? 'Copiado' : 'Copiar'}
    </button>
  );
}

/** Agrupa "arquivo (pág. N)" por arquivo: "arquivo: págs. 3, 7". */
function agruparFontes(sources: string[]): { arquivo: string; paginas: string[] }[] {
  const grupos = new Map<string, string[]>();
  for (const s of sources) {
    const m = s.match(/^(.*) \(pág\. (\d+)\)$/);
    const arquivo = m ? m[1] : s;
    const lista = grupos.get(arquivo) ?? [];
    if (m && !lista.includes(m[2])) lista.push(m[2]);
    grupos.set(arquivo, lista);
  }
  return [...grupos].map(([arquivo, paginas]) => ({ arquivo, paginas }));
}

function FontesRodape({ sources }: { sources: string[] }) {
  return (
    <div className="min-w-0 text-xs text-slate-700 dark:text-slate-300">
      <span className="font-semibold">Fontes: </span>
      <ul className="inline">
        {agruparFontes(sources).map((g, i) => (
          <li key={g.arquivo} className="inline break-words">
            {i > 0 && ' · '}
            {g.arquivo}
            {g.paginas.length > 0 && ` (${g.paginas.length === 1 ? 'pág.' : 'págs.'} ${g.paginas.join(', ')})`}
          </li>
        ))}
      </ul>
    </div>
  );
}

function NaoEncontrado({ texto }: { texto: string }) {
  return (
    <div role="status" className="flex max-w-[72ch] items-start gap-3 rounded-2xl border border-slate-400 bg-slate-50 px-5 py-4 dark:border-slate-600 dark:bg-slate-800">
      <SearchX size={22} className="mt-0.5 flex-shrink-0 text-slate-700 dark:text-slate-300" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-semibold break-words">{texto}</p>
        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">Tente outra pergunta ou selecione mais fontes.</p>
      </div>
    </div>
  );
}

export default function MessageBubble({ msg }: { msg: Message }) {
  const isUser = msg.role === 'user';

  if (!isUser && msg.encontrado === false && !msg.isError && !msg.streaming) {
    return <div className="flex justify-start"><NaoEncontrado texto={msg.content} /></div>;
  }

  const temFontes = !isUser && !msg.isError && !msg.streaming && (msg.sources?.length ?? 0) > 0;
  const podeCopiar = !isUser && !msg.isError && !msg.streaming && !!msg.content;
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`min-w-0 rounded-2xl px-6 py-4 ${
          isUser
            ? 'max-w-[85%] bg-blue-700 text-white font-medium leading-relaxed'
            : `w-full max-w-[72ch] ${msg.isError
              ? 'bg-red-50 dark:bg-red-950 border border-red-300 dark:border-red-800 text-red-900 dark:text-red-200'
              : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700'}`
        }`}
      >
        {!isUser && msg.model && (
          <div className="flex items-center gap-1.5 mb-2 text-xs text-slate-600 dark:text-slate-400">
            <BrainCircuit size={12} aria-hidden="true" />
            <span>{msg.model}</span>
          </div>
        )}
        {!isUser && msg.warning && (
          <p role="note" className="mb-3 flex items-start gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-600 dark:bg-amber-950 dark:text-amber-200">
            <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
            {msg.warning}
          </p>
        )}
        {msg.streaming && !msg.content && (
          <p role="status" className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
            <Loader2 size={16} className="animate-spin text-blue-700 dark:text-blue-300" aria-hidden="true" />
            {msg.status ?? 'Analisando referências...'}
          </p>
        )}
        {isUser ? <div className="whitespace-pre-wrap break-words">{msg.content}</div> : msg.content && <AssistantContent msg={msg} />}
        {msg.interrompido && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Square size={12} aria-hidden="true" />
            {msg.content ? 'Resposta interrompida.' : 'Geração interrompida antes da resposta.'}
          </p>
        )}
        {(temFontes || podeCopiar) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-slate-200 pt-2 dark:border-slate-700">
            {temFontes ? <FontesRodape sources={msg.sources!} /> : <span />}
            {podeCopiar && <CopyButton texto={msg.content} />}
          </div>
        )}
      </div>
    </div>
  );
}
