import { useMemo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import type { Trecho } from '../types';
import { paresDeFontes, remarkCitacoes, trechosDaCitacao } from '../lib/citations';
import Citacao from './Citacao';

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline underline-offset-2 dark:text-blue-300">
      {children}
    </a>
  ),
  h1: ({ children }) => <h3 className="mt-4 mb-2 text-base font-bold first:mt-0">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-4 mb-2 text-base font-bold first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-5 mb-1 text-base font-bold first:mt-0">{children}</h4>,
  h4: ({ children }) => <h4 className="mt-4 mb-1 font-semibold first:mt-0">{children}</h4>,
  p: ({ children }) => <p className="my-3 first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  blockquote: ({ children }) => (
    <blockquote className="my-3 border-l-2 border-slate-400 pl-4 text-slate-700 dark:border-slate-500 dark:text-slate-300">{children}</blockquote>
  ),
  // Bloco de código: rola na horizontal dentro da bolha em vez de estourar a largura
  pre: ({ children }) => (
    <pre className="my-3 max-w-full overflow-x-auto rounded-lg border border-slate-300 bg-slate-100 p-3 font-mono text-[13px] leading-relaxed text-slate-900 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-[inherit] [&_code]:whitespace-pre">
      {children}
    </pre>
  ),
  code: ({ children }) => <code className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[0.85em] break-words dark:bg-slate-700">{children}</code>,
  table: ({ children }) => (
    <div className="my-3 max-w-full overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border border-slate-300 px-2 py-1 text-left font-semibold dark:border-slate-600">{children}</th>,
  td: ({ children }) => <td className="border border-slate-300 px-2 py-1 dark:border-slate-600">{children}</td>,
};

interface Props {
  texto: string;
  fontes: string[];
  /** undefined em mensagens antigas (sem trechos guardados) */
  trechos?: Trecho[];
}

export default function Markdown({ texto, fontes, trechos }: Props) {
  const verificavel = trechos !== undefined;
  const plugins = useMemo(
    () => [remarkGfm, remarkCitacoes(paresDeFontes(fontes, trechos))],
    [fontes, trechos],
  );
  const comps = useMemo(
    () =>
      ({
        ...components,
        citacao: ({ arquivo, pagina }: { arquivo?: string; pagina?: string }) => (
          <Citacao
            arquivo={arquivo ?? ''}
            pagina={Number(pagina)}
            trechos={trechosDaCitacao(trechos ?? [], arquivo ?? '', Number(pagina))}
            verificavel={verificavel}
          />
        ),
      }) as Components,
    [trechos, verificavel],
  );
  return (
    <div className="min-w-0 break-words text-[15px] leading-7">
      <ReactMarkdown remarkPlugins={plugins} components={comps}>
        {texto}
      </ReactMarkdown>
    </div>
  );
}
