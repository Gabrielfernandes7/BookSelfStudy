import { FileUp, Loader2, MessageCircleQuestion, Sparkles } from 'lucide-react';
import type { Overview, StudyMode } from '../types';
import BotaoAdicionarArquivo from './BotaoAdicionarArquivo';
import ZonaSoltar from './ZonaSoltar';

/** Nome do arquivo sem extensão e sem separadores, para soar natural numa pergunta. */
function nomeLegivel(arquivo: string): string | null {
  const nome = arquivo.replace(/\.(pdf|md)$/i, '').replace(/[-_]+/g, ' ').trim();
  // Nomes sem palavras (ex.: "1796091564483") não ajudam a pergunta: melhor uma pergunta genérica
  return /\p{L}{3}/u.test(nome) ? nome : null;
}

/**
 * Perguntas de partida. Não há endpoint que gere perguntas a partir do conteúdo, então usamos
 * os nomes dos arquivos (já vindos de /overview) e perguntas genéricas que funcionam para qualquer material.
 */
function perguntasSugeridas(arquivos: string[]): string[] {
  const [primeiro, segundo] = arquivos.map(nomeLegivel).filter((n): n is string => n !== null);
  const lista = [
    primeiro ? `Quais são as ideias principais de "${primeiro}"?` : 'Quais são as ideias principais destas fontes?',
    segundo ? `Como "${primeiro}" e "${segundo}" se relacionam?` : 'Explique os conceitos mais importantes com exemplos.',
    'Por onde devo começar a estudar este conteúdo?',
  ];
  return lista;
}

interface Props {
  overview: Overview | null;
  isUploading: boolean;
  /** Todos os arquivos foram desmarcados na lateral */
  semFonteAtiva: boolean;
  desabilitado: boolean;
  onUpload: (files: File[]) => void;
  onPerguntar: (texto: string) => void;
  onRun: (mode: StudyMode) => void;
}

/**
 * Estado vazio da conversa, com UMA ação principal por situação:
 * sem arquivos → adicionar arquivo; arquivos sendo preparados → esperar; pronto → escolher uma pergunta.
 */
export default function ChatVazio({ overview, isUploading, semFonteAtiva, desabilitado, onUpload, onPerguntar, onRun }: Props) {
  if (!overview) {
    return <p role="status" className="py-16 text-center text-sm text-slate-700 dark:text-slate-300">Carregando notebook...</p>;
  }

  const arquivos = overview.arquivos;
  if (arquivos.length === 0) {
    return (
      <ZonaSoltar onSoltar={onUpload} desabilitado={isUploading} className="mx-auto max-w-xl py-10">
        <div className="flex flex-col items-center gap-4 rounded-2xl border-2 border-dashed border-slate-400 px-6 py-12 text-center dark:border-slate-600">
          <FileUp size={28} className="text-blue-700 dark:text-blue-300" aria-hidden="true" />
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-balance">Comece adicionando o material de estudo</h2>
            <p className="text-slate-700 dark:text-slate-300">PDF ou Markdown. Depois é só perguntar: cada resposta mostra de que página veio.</p>
          </div>
          <BotaoAdicionarArquivo onUpload={onUpload} loading={isUploading} className="px-6" />
          <p className="text-sm text-slate-700 dark:text-slate-300">ou arraste os arquivos para cá</p>
        </div>
      </ZonaSoltar>
    );
  }

  if (overview.totais.arquivos_prontos === 0) {
    return (
      <div role="status" className="mx-auto flex max-w-xl items-center gap-3 py-16 text-slate-800 dark:text-slate-200">
        <Loader2 size={20} className="animate-spin text-blue-700 dark:text-blue-300" aria-hidden="true" />
        <p>Preparando seus arquivos para as perguntas. Isso leva alguns segundos por arquivo.</p>
      </div>
    );
  }

  if (semFonteAtiva) {
    return (
      <div className="mx-auto max-w-xl py-16">
        <h2 className="text-xl font-bold">Nenhum arquivo marcado</h2>
        <p className="mt-1.5 text-slate-700 dark:text-slate-300">Marque ao menos um arquivo em Fontes para perguntar.</p>
      </div>
    );
  }

  const material = overview.sugestoes.find(s => s.modo);
  return (
    <div className="mx-auto max-w-xl space-y-6 py-10">
      <div className="space-y-1.5">
        <h2 className="text-2xl font-bold tracking-tight text-balance">O que você quer entender?</h2>
        <p className="text-slate-700 dark:text-slate-300">Escolha uma pergunta para começar ou escreva a sua abaixo.</p>
      </div>
      <ul aria-label="Perguntas sugeridas" className="space-y-2">
        {perguntasSugeridas(arquivos.filter(a => a.status === 'ready').map(a => a.nome)).map(p => (
          <li key={p}>
            <button
              type="button"
              disabled={desabilitado}
              onClick={() => onPerguntar(p)}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-slate-300 px-4 py-2.5 text-left text-[15px] font-medium text-slate-900 transition-colors hover:border-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:text-slate-100 dark:hover:border-blue-400 dark:hover:bg-slate-800 dark:focus-visible:ring-blue-400"
            >
              <MessageCircleQuestion size={18} className="flex-shrink-0 text-blue-700 dark:text-blue-300" aria-hidden="true" />
              {p}
            </button>
          </li>
        ))}
      </ul>
      {material?.modo && (
        <button
          type="button"
          disabled={desabilitado}
          onClick={() => onRun(material.modo as StudyMode)}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-blue-800 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-blue-300 dark:focus-visible:ring-blue-400"
        >
          <Sparkles size={16} aria-hidden="true" />
          {material.texto}
        </button>
      )}
    </div>
  );
}
