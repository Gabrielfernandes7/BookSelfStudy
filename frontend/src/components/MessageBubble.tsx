import { useId, useMemo, useState } from 'react';
import { Copy, Check, AlertTriangle, SearchX, Loader2, Square, BookmarkPlus, BookmarkCheck, ChevronDown } from 'lucide-react';
import type { Message } from '../types';
import { parseFlashcards, parseQuestions } from '../lib/parse';
import { numerarCitacoes, paresDeFontes, type CitacaoNumerada } from '../lib/citations';
import Flashcards from './Flashcards';
import Markdown from './MarkdownLazy';
import Quiz from './Quiz';

/** Citações numeradas da mensagem, na ordem em que aparecem no texto. */
function useCitacoesNumeradas(msg: Message): CitacaoNumerada[] {
  return useMemo(
    () => (msg.role === 'assistant' ? numerarCitacoes(msg.content, paresDeFontes(msg.sources ?? [], msg.trechos)) : []),
    [msg.role, msg.content, msg.sources, msg.trechos],
  );
}

export function AssistantContent({ msg }: { msg: Message }) {
  const fontes = msg.sources ?? [];
  const numeros = useCitacoesNumeradas(msg);
  const mdProps = { fontes, trechos: msg.trechos, numeros };
  // Os parsers rodam uma vez por mensagem, não a cada render
  const cards = useMemo(
    () => (msg.cartoes && msg.cartoes.length > 0 ? msg.cartoes : parseFlashcards(msg.content)),
    [msg.cartoes, msg.content],
  );
  const pairs = useMemo(() => (cards.length > 0 ? null : parseQuestions(msg.content)), [cards, msg.content]);
  if (msg.streaming) return <Markdown texto={msg.content} {...mdProps} />;
  if (msg.questoes && msg.questoes.length > 0) return <Quiz questoes={msg.questoes} />;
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

// Botões da linha de ações da resposta: discretos, 36px de altura, foco visível.
const ACAO = 'inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100';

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
      className={ACAO}
    >
      {copiado ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {copiado ? 'Copiado' : 'Copiar'}
    </button>
  );
}

function SalvarButton({ onSalvar }: { onSalvar: () => Promise<boolean> }) {
  const [estado, setEstado] = useState<'idle' | 'salvando' | 'salvo' | 'erro'>('idle');
  const salvar = async () => {
    setEstado('salvando');
    setEstado((await onSalvar()) ? 'salvo' : 'erro');
  };
  return (
    <button
      type="button"
      onClick={salvar}
      title="Guardar em Salvos, no Estúdio"
      disabled={estado === 'salvando' || estado === 'salvo'}
      className={`${ACAO} ${estado === 'erro' ? '!text-red-700 dark:!text-red-400' : ''}`}
    >
      {estado === 'salvando' ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
        : estado === 'salvo' ? <BookmarkCheck size={14} aria-hidden="true" /> : <BookmarkPlus size={14} aria-hidden="true" />}
      <span role="status">{estado === 'salvo' ? 'Salvo' : estado === 'salvando' ? 'Salvando...' : estado === 'erro' ? 'Falhou. Tentar de novo' : 'Salvar'}</span>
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

/**
 * Lista de fontes da resposta, recolhida por padrão: quem quer conferir abre; quem só quer ler
 * não precisa passar por ela. Os números são os mesmos dos chips no texto.
 */
function ListaFontes({ numeradas, sources, id }: { numeradas: CitacaoNumerada[]; sources: string[]; id: string }) {
  if (numeradas.length > 0) {
    return (
      <ol id={id} className="mt-2 space-y-1 text-sm text-slate-800 dark:text-slate-200">
        {numeradas.map(c => (
          <li key={c.numero} className="flex gap-2 break-words">
            <span className="inline-flex h-5 min-w-5 flex-shrink-0 items-center justify-center rounded bg-blue-100 px-1 text-xs font-bold tabular-nums text-blue-900 dark:bg-slate-700 dark:text-blue-100">{c.numero}</span>
            <span className="min-w-0">{c.arquivo}, pág. {c.pagina}</span>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ul id={id} className="mt-2 space-y-1 text-sm text-slate-800 dark:text-slate-200">
      {agruparFontes(sources).map(g => (
        <li key={g.arquivo} className="break-words">
          {g.arquivo}
          {g.paginas.length > 0 && `, ${g.paginas.length === 1 ? 'pág.' : 'págs.'} ${g.paginas.join(', ')}`}
        </li>
      ))}
    </ul>
  );
}

function NaoEncontrado({ texto }: { texto: string }) {
  return (
    <div role="status" className="flex max-w-[72ch] items-start gap-3 rounded-2xl border border-slate-400 bg-slate-50 px-5 py-4 dark:border-slate-600 dark:bg-slate-800">
      <SearchX size={22} className="mt-0.5 flex-shrink-0 text-slate-700 dark:text-slate-300" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-semibold break-words">{texto}</p>
        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">Tente outra pergunta ou marque mais fontes.</p>
      </div>
    </div>
  );
}

interface BubbleProps {
  msg: Message;
  onSalvar?: (msg: Message) => Promise<boolean>;
  /** Última resposta da conversa: as ações ficam sempre visíveis, como no ChatGPT e no Claude */
  ultima?: boolean;
}

export default function MessageBubble({ msg, onSalvar, ultima = false }: BubbleProps) {
  const isUser = msg.role === 'user';
  const numeradas = useCitacoesNumeradas(msg);
  const [fontesAbertas, setFontesAbertas] = useState(false);
  const idFontes = useId();

  if (!isUser && msg.encontrado === false && !msg.isError && !msg.streaming) {
    return <div className="flex justify-start"><NaoEncontrado texto={msg.content} /></div>;
  }

  const sources = msg.sources ?? [];
  const terminada = !isUser && !msg.isError && !msg.streaming;
  const temFontes = terminada && (sources.length > 0 || numeradas.length > 0);
  const qtdFontes = numeradas.length > 0 ? numeradas.length : agruparFontes(sources).length;
  const podeCopiar = terminada && !!msg.content;
  const podeSalvar = podeCopiar && !!msg.modo && !!onSalvar;

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="min-w-0 max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-blue-700 px-5 py-3 font-medium leading-relaxed text-white">
          {msg.content}
        </div>
      </div>
    );
  }

  return (
    <div className="group flex justify-start">
      <div
        className={`w-full min-w-0 max-w-[72ch] rounded-2xl px-6 py-4 ${msg.isError
          ? 'border border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200'
          : 'border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-800'}`}
      >
        {msg.warning && (
          <p role="note" className="mb-3 flex items-start gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-600 dark:bg-amber-950 dark:text-amber-200">
            <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
            {msg.warning}
          </p>
        )}
        {msg.streaming && !msg.content && (
          <p role="status" className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
            <Loader2 size={16} className="animate-spin text-blue-700 dark:text-blue-300" aria-hidden="true" />
            {msg.status ?? 'Lendo suas fontes...'}
          </p>
        )}
        {msg.content && <AssistantContent msg={msg} />}
        {msg.interrompido && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Square size={12} aria-hidden="true" />
            {msg.content ? 'Resposta interrompida.' : 'Geração interrompida antes da resposta.'}
          </p>
        )}
        {(temFontes || podeCopiar) && (
          <div className="-mx-2 mt-3 border-t border-slate-200 pt-1 dark:border-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              {temFontes ? (
                <button
                  type="button"
                  aria-expanded={fontesAbertas}
                  aria-controls={fontesAbertas ? idFontes : undefined}
                  onClick={() => setFontesAbertas(a => !a)}
                  className={ACAO}
                >
                  Fontes ({qtdFontes})
                  <ChevronDown size={14} aria-hidden="true" className={`transition-transform ${fontesAbertas ? 'rotate-180' : ''}`} />
                </button>
              ) : <span />}
              {/* Ações secundárias: aparecem no hover/foco; sempre visíveis na última resposta e em telas de toque */}
              <div className={`revela-no-hover flex items-center gap-1 ${ultima ? 'sempre-visivel' : ''}`}>
                {msg.model && <span className="hidden px-2 text-xs sm:inline text-slate-700 dark:text-slate-300" title="Modelo de IA que gerou esta resposta">{msg.model}</span>}
                {podeSalvar && <SalvarButton onSalvar={() => onSalvar!(msg)} />}
                {podeCopiar && <CopyButton texto={msg.content} />}
              </div>
            </div>
            {temFontes && fontesAbertas && (
              <div className="px-2 pb-1">
                <ListaFontes numeradas={numeradas} sources={sources} id={idFontes} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
