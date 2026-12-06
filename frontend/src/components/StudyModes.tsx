import { BookText, CircleHelp, Layers, ListChecks, Lightbulb, Loader2, Map } from 'lucide-react';
import type { StudyMode } from '../types';

const MODES: { mode: StudyMode; label: string; hint: string; Icon: typeof Map }[] = [
  { mode: 'resumo', label: 'Resumo', hint: 'Resumo por tópicos', Icon: BookText },
  { mode: 'perguntas', label: 'Perguntas', hint: 'Perguntas de revisão com resposta oculta', Icon: CircleHelp },
  { mode: 'flashcards', label: 'Flashcards', hint: 'Cartões de frente e verso', Icon: Layers },
  { mode: 'conceitos', label: 'Conceitos', hint: 'Glossário dos termos-chave', Icon: ListChecks },
  { mode: 'plano', label: 'Plano', hint: 'Plano de estudo em etapas', Icon: Map },
  { mode: 'explicar', label: 'Explicar', hint: 'Explica o tema digitado no campo de pergunta', Icon: Lightbulb },
];

interface Props {
  disabled: boolean;
  loadingMode: StudyMode | null;
  onRun: (mode: StudyMode) => void;
  /** "strip": faixa compacta acima do campo; "list": lista com descrição, para a tela vazia */
  variant?: 'strip' | 'list';
  disabledReason?: string;
}

export default function StudyModes({ disabled, loadingMode, onRun, variant = 'strip', disabledReason }: Props) {
  const list = variant === 'list';
  return (
    <div role="group" aria-label="Modos de estudo" className={list ? 'grid gap-2 sm:grid-cols-2' : 'flex flex-wrap gap-2 mb-3'}>
      {MODES.map(({ mode, label, hint, Icon }) => {
        const isLoading = loadingMode === mode;
        return (
          <button
            key={mode}
            type="button"
            title={disabled ? (disabledReason ?? 'Adicione e indexe um arquivo para estudar') : hint}
            disabled={disabled || loadingMode !== null}
            onClick={() => onRun(mode)}
            className={`flex min-h-9 items-center gap-2 px-3 py-2 rounded-lg border text-sm font-semibold transition-colors ${list ? 'text-left' : ''}
              border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100
              hover:bg-blue-50 hover:border-blue-600 dark:hover:bg-slate-700 dark:hover:border-blue-400
              disabled:opacity-50 disabled:hover:bg-white dark:disabled:hover:bg-slate-800 disabled:hover:border-slate-300 dark:disabled:hover:border-slate-600`}
          >
            {isLoading ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Icon size={16} aria-hidden="true" />}
            {list ? (
              <span className="min-w-0">
                <span className="block">{label}</span>
                <span className="block text-xs font-normal text-slate-700 dark:text-slate-300">{hint}</span>
              </span>
            ) : label}
          </button>
        );
      })}
    </div>
  );
}
