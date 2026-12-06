import { useId, useState } from 'react';
import { ChevronDown, Layers, Trash2, FileText } from 'lucide-react';
import type { RevisaoPendente, Saida, StudyMode } from '../types';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import StudyModes from './StudyModes';
import { dataCurta, plural } from '../lib/parse';

const NOME_MODO: Record<StudyMode, string> = {
  resumo: 'Resumo',
  perguntas: 'Perguntas',
  flashcards: 'Flashcards',
  conceitos: 'Conceitos',
  plano: 'Plano',
  explicar: 'Explicação',
  quiz: 'Quiz',
};

interface Props {
  temNotebook: boolean;
  desabilitado: boolean;
  motivo?: string;
  loadingMode: StudyMode | null;
  onRun: (mode: StudyMode) => void;
  pendentes: RevisaoPendente[] | null;
  onRevisar: () => void;
  saidas: Saida[] | null;
  onAbrir: (saida: Saida) => void;
  onExcluir: (saida: Saida) => void;
}

/** Revisão de hoje: só existe na tela quando há cartões a revisar (uma ação, com a contagem no botão). */
function RevisaoHoje({ qtd, onRevisar }: { qtd: number; onRevisar: () => void }) {
  if (qtd === 0) return null;
  return (
    <section aria-label="Revisão de hoje" className="rounded-xl bg-blue-50 p-3 dark:bg-slate-800">
      <p className="mb-2 text-sm font-semibold text-blue-950 dark:text-blue-100">
        {qtd === 1 ? 'Há 1 cartão para revisar hoje.' : `Há ${qtd} cartões para revisar hoje.`}
      </p>
      <Button onClick={onRevisar} icone={<Layers size={16} aria-hidden="true" />} className="w-full">
        Revisar {plural(qtd, 'cartão', 'cartões')}
      </Button>
    </section>
  );
}

/** Salvos: recolhido por padrão, com a contagem; não aparece enquanto não houver nada salvo. */
function Salvos({ saidas, onAbrir, onExcluir }: { saidas: Saida[]; onAbrir: (s: Saida) => void; onExcluir: (s: Saida) => void }) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  if (saidas.length === 0) return null;
  return (
    <section aria-label="Salvos">
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls={aberto ? id : undefined}
        onClick={() => setAberto(a => !a)}
        className="flex h-10 w-full items-center justify-between rounded-lg px-3 text-sm font-bold hover:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:bg-slate-700/60 dark:focus-visible:ring-blue-400"
      >
        <span>Salvos <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-300">{saidas.length}</span></span>
        <ChevronDown size={16} aria-hidden="true" className={`transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>
      {aberto && (
        <ul id={id} className="mt-1 space-y-1">
          {saidas.map(s => (
            <li key={s.id} className="group flex items-center gap-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700/50">
              <button
                type="button"
                onClick={() => onAbrir(s)}
                className="flex min-h-10 min-w-0 flex-1 items-start gap-2 rounded-lg px-3 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-blue-400"
              >
                <FileText size={16} className="mt-0.5 flex-shrink-0 text-blue-700 dark:text-blue-300" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{s.titulo}</span>
                  <span className="block text-xs text-slate-700 dark:text-slate-300">{NOME_MODO[s.modo] ?? s.modo} · {dataCurta(s.criado_em)}</span>
                </span>
              </button>
              <IconButton variante="danger" onClick={() => onExcluir(s)} aria-label={`Excluir ${s.titulo}`} title="Excluir" className="revela-no-hover border-0">
                <Trash2 size={16} aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function StudioPanel({ temNotebook, desabilitado, motivo, loadingMode, onRun, pendentes, onRevisar, saidas, onAbrir, onExcluir }: Props) {
  if (!temNotebook) {
    return <p className="text-sm text-slate-700 dark:text-slate-300">Abra um notebook para criar material de estudo.</p>;
  }
  return (
    <div className="space-y-5">
      <RevisaoHoje qtd={pendentes?.length ?? 0} onRevisar={onRevisar} />
      <section aria-labelledby="estudo-modos" className="space-y-2">
        <h3 id="estudo-modos" className="text-sm font-bold">Criar material</h3>
        {desabilitado && motivo && <p className="text-sm text-slate-700 dark:text-slate-300">{motivo}</p>}
        <StudyModes disabled={desabilitado} disabledReason={motivo} loadingMode={loadingMode} onRun={onRun} />
      </section>
      <Salvos saidas={saidas ?? []} onAbrir={onAbrir} onExcluir={onExcluir} />
    </div>
  );
}
