import { useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Check, Copy } from 'lucide-react';
import 'katex/dist/katex.min.css';

import type { Trecho } from '../types';
import { chaveCitacao, paresDeFontes, remarkCitacoes, trechosDaCitacao, type CitacaoNumerada } from '../lib/citations';
import Citacao from './Citacao';
import { rehypeRealce } from '../lib/realce';

/**
 * Converte delimitadores LaTeX alternativos \(\) e \[\] para $ e $$ fora de blocos de código,
 * garantindo que fórmulas geradas por diferentes LLMs sejam renderizadas pelo remark-math.
 */
function normalizarDelimitadoresLatex(texto: string): string {
  const partes = texto.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return partes
    .map((parte, i) => {
      if (i % 2 === 1) return parte;
      return parte
        .replace(/\\\[([\s\S]*?)\\\]/g, (_, eq) => `$$${eq}$$`)
        .replace(/\\\((.+?)\\\)/g, (_, eq) => `$${eq}$`);
    })
    .join('');
}

function extrairTexto(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extrairTexto).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as { props?: { children?: ReactNode } }).props;
    return props?.children ? extrairTexto(props.children) : '';
  }
  return '';
}

function CodeBlock({ children }: { children: ReactNode }) {
  const [copiado, setCopiado] = useState(false);

  const copiar = async () => {
    const texto = extrairTexto(children).replace(/\n$/, '');
    if (!texto) return;
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      // Sem permissão de área de transferência.
    }
  };

  return (
    <div className="group relative my-3 max-w-full">
      <button
        type="button"
        onClick={copiar}
        aria-label="Copiar código"
        className="absolute right-2 top-2 z-10 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white/90 px-2 py-1 text-xs font-medium text-slate-700 opacity-0 transition-opacity hover:bg-slate-100 group-hover:opacity-100 focus-visible:opacity-100 dark:border-slate-600 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        {copiado ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
        {copiado ? 'Copiado' : 'Copiar'}
      </button>
      <pre className="max-w-full overflow-x-auto rounded-lg border border-slate-300 bg-slate-100 p-3 pr-16 font-mono text-[13px] leading-relaxed text-slate-900 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-[inherit] [&_code]:whitespace-pre">
        {children}
      </pre>
    </div>
  );
}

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
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  code: ({ className, children, ...props }) => {
    const isBlock = Boolean(className?.includes('hljs') || className?.includes('language-'));
    if (isBlock) {
      return (
        <code className={className} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[0.85em] break-words dark:bg-slate-700" {...props}>
        {children}
      </code>
    );
  },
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
  /** Numeração das citações da mensagem inteira (pode vir de fora quando a mensagem é dividida em vários blocos) */
  numeros?: CitacaoNumerada[];
}

export default function Markdown({ texto, fontes, trechos, numeros }: Props) {
  const verificavel = trechos !== undefined;
  const textoNormalizado = useMemo(() => normalizarDelimitadoresLatex(texto), [texto]);
  const remarkPlugins = useMemo(
    () => [remarkGfm, remarkMath, remarkCitacoes(paresDeFontes(fontes, trechos))],
    [fontes, trechos],
  );
  const rehypePlugins = useMemo(() => [rehypeKatex, rehypeRealce], []);
  const numeroPorChave = useMemo(
    () => new Map((numeros ?? []).map(c => [chaveCitacao(c.arquivo, c.pagina), c.numero])),
    [numeros],
  );
  const comps = useMemo(
    () =>
      ({
        ...components,
        citacao: ({ arquivo, pagina }: { arquivo?: string; pagina?: string }) => (
          <Citacao
            numero={numeroPorChave.get(chaveCitacao(arquivo ?? '', Number(pagina)))}
            arquivo={arquivo ?? ''}
            pagina={Number(pagina)}
            trechos={trechosDaCitacao(trechos ?? [], arquivo ?? '', Number(pagina))}
            verificavel={verificavel}
          />
        ),
      }) as Components,
    [trechos, verificavel, numeroPorChave],
  );
  return (
    <div className="min-w-0 break-words text-[15px] leading-7">
      <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={comps}>
        {textoNormalizado}
      </ReactMarkdown>
    </div>
  );
}
