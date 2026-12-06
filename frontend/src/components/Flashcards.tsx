import { useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCw } from 'lucide-react';
import type { Flashcard } from '../types';

export default function Flashcards({ cartoes }: { cartoes: Flashcard[] }) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const card = cartoes[index];

  const go = (next: number) => {
    setIndex(next);
    setRevealed(false);
  };

  return (
    <div className="space-y-3 min-w-72">
      <button
        type="button"
        onClick={() => setRevealed(r => !r)}
        aria-label={revealed ? 'Mostrar a frente do cartão' : 'Mostrar o verso do cartão'}
        className="w-full min-h-36 text-left rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 hover:border-blue-600 dark:hover:border-blue-400 px-5 py-4 transition-colors"
      >
        <span className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">
          {revealed ? 'Verso' : 'Frente'}
        </span>
        <span className="block whitespace-pre-wrap text-base" aria-live="polite">
          {revealed ? card.verso : card.frente}
        </span>
        {!revealed && (
          <span className="mt-3 flex items-center gap-1.5 text-sm text-blue-700 dark:text-blue-300">
            <RotateCw size={14} aria-hidden="true" /> Clique para ver o verso
          </span>
        )}
      </button>
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => go(index - 1)}
          disabled={index === 0}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-semibold border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <ChevronLeft size={16} aria-hidden="true" /> Anterior
        </button>
        <span className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">
          {index + 1} de {cartoes.length}
        </span>
        <button
          type="button"
          onClick={() => go(index + 1)}
          disabled={index === cartoes.length - 1}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-semibold border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:hover:bg-transparent"
        >
          Próximo <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
