import { useId, useState } from 'react';
import { BookText, ChevronDown, CircleHelp, Layers, ListChecks, Lightbulb, ListTodo, Map } from 'lucide-react';
import type { StudyMode } from '../types';
import Button from './ui/Button';

interface Modo {
  mode: StudyMode;
  label: string;
  hint: string;
  Icon: typeof Map;
}

// Os três mais usados para estudar ficam à vista; o resto entra em "Mais tipos" (lei de Hick: menos opções, decisão mais rápida).
const PRINCIPAIS: Modo[] = [
  { mode: 'resumo', label: 'Resumo', hint: 'Resumo por tópicos', Icon: BookText },
  { mode: 'flashcards', label: 'Flashcards', hint: 'Cartões de frente e verso para revisar', Icon: Layers },
  { mode: 'quiz', label: 'Quiz', hint: 'Questões de múltipla escolha com gabarito', Icon: ListTodo },
];
const OUTROS: Modo[] = [
  { mode: 'perguntas', label: 'Perguntas', hint: 'Perguntas de revisão com resposta oculta', Icon: CircleHelp },
  { mode: 'conceitos', label: 'Conceitos', hint: 'Glossário dos termos-chave', Icon: ListChecks },
  { mode: 'plano', label: 'Plano de estudo', hint: 'Plano de estudo em etapas', Icon: Map },
  { mode: 'explicar', label: 'Explicar um tema', hint: 'Digite o tema no campo de pergunta e clique aqui', Icon: Lightbulb },
];

interface Props {
  disabled: boolean;
  loadingMode: StudyMode | null;
  onRun: (mode: StudyMode) => void;
  disabledReason?: string;
}

export default function StudyModes({ disabled, loadingMode, onRun, disabledReason }: Props) {
  // Se o modo em andamento é um dos "outros", a lista abre sozinha para o usuário ver o carregamento
  const [maisAberto, setMaisAberto] = useState(false);
  const idMais = useId();
  const mostrarOutros = maisAberto || OUTROS.some(m => m.mode === loadingMode);

  const botao = ({ mode, label, hint, Icon }: Modo) => (
    <Button
      key={mode}
      variante="secondary"
      title={disabled ? (disabledReason ?? 'Adicione um arquivo para criar material') : hint}
      disabled={disabled || loadingMode !== null}
      onClick={() => onRun(mode)}
      loading={loadingMode === mode}
      icone={<Icon size={16} className="flex-shrink-0" aria-hidden="true" />}
      className="w-full justify-start px-3 text-left"
    >
      <span className="truncate">{label}</span>
    </Button>
  );

  return (
    <div role="group" aria-label="Tipos de material" className="space-y-2">
      {PRINCIPAIS.map(botao)}
      <button
        type="button"
        aria-expanded={mostrarOutros}
        aria-controls={idMais}
        onClick={() => setMaisAberto(a => !a)}
        className="flex h-10 w-full items-center justify-between rounded-lg px-3 text-sm font-semibold text-slate-800 hover:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-200 dark:hover:bg-slate-700/60 dark:focus-visible:ring-blue-400"
      >
        Mais tipos
        <ChevronDown size={16} aria-hidden="true" className={`transition-transform ${mostrarOutros ? 'rotate-180' : ''}`} />
      </button>
      {mostrarOutros && <div id={idMais} className="space-y-2">{OUTROS.map(botao)}</div>}
    </div>
  );
}
