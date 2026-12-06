import { useState } from 'react';
import { CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import type { Questao } from '../types';
import Button from './ui/Button';

export default function Quiz({ questoes }: { questoes: Questao[] }) {
  const [indice, setIndice] = useState(0);
  const [escolha, setEscolha] = useState<string | null>(null);
  const [acertos, setAcertos] = useState(0);
  const [fim, setFim] = useState(false);

  const reiniciar = () => {
    setIndice(0);
    setEscolha(null);
    setAcertos(0);
    setFim(false);
  };

  if (fim) {
    return (
      <div role="status" className="space-y-3">
        <p className="text-base font-bold">Quiz concluído</p>
        <p className="text-sm tabular-nums">{acertos} de {questoes.length} {questoes.length === 1 ? 'questão correta' : 'questões corretas'}.</p>
        <Button variante="secondary" onClick={reiniciar} icone={<RotateCcw size={16} aria-hidden="true" />}>
          Refazer quiz
        </Button>
      </div>
    );
  }

  const q = questoes[indice];
  const respondida = escolha !== null;
  const acertou = escolha === q.gabarito;
  const ultima = indice === questoes.length - 1;

  const escolher = (letra: string) => {
    if (respondida) return;
    setEscolha(letra);
    if (letra === q.gabarito) setAcertos(a => a + 1);
  };

  const proxima = () => {
    if (ultima) {
      setFim(true);
    } else {
      setIndice(indice + 1);
      setEscolha(null);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-slate-700 tabular-nums dark:text-slate-300">
        Questão {indice + 1} de {questoes.length}
      </p>
      <p className="font-semibold">{q.enunciado}</p>
      <ul className="space-y-2" aria-label="Alternativas">
        {Object.entries(q.alternativas).map(([letra, texto]) => {
          const ehGabarito = respondida && letra === q.gabarito;
          const ehErrada = respondida && letra === escolha && !acertou;
          return (
            <li key={letra}>
              <button
                type="button"
                disabled={respondida}
                onClick={() => escolher(letra)}
                className={`flex min-h-10 w-full items-start gap-3 rounded-lg border px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-blue-400 text-sm transition-colors ${
                  ehGabarito
                    ? 'border-green-700 bg-green-50 text-green-950 dark:border-green-500 dark:bg-green-950 dark:text-green-100'
                    : ehErrada
                      ? 'border-red-700 bg-red-50 text-red-950 dark:border-red-500 dark:bg-red-950 dark:text-red-100'
                      : 'border-slate-300 bg-white hover:border-blue-600 hover:bg-blue-50 disabled:hover:border-slate-300 disabled:hover:bg-white dark:border-slate-600 dark:bg-slate-800 dark:hover:border-blue-400 dark:hover:bg-slate-700 dark:disabled:hover:border-slate-600 dark:disabled:hover:bg-slate-800'
                } ${respondida && !ehGabarito && !ehErrada ? 'opacity-70' : ''}`}
              >
                <span className="font-bold">{letra}.</span>
                <span className="min-w-0 flex-1 break-words">{texto}</span>
                {ehGabarito && <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" aria-label="Alternativa correta" />}
                {ehErrada && <XCircle size={16} className="mt-0.5 flex-shrink-0" aria-label="Sua resposta" />}
              </button>
            </li>
          );
        })}
      </ul>
      {respondida && (
        <div role="status" className="space-y-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900">
          <p className="font-semibold">{acertou ? 'Você acertou.' : `Você errou. Gabarito: ${q.gabarito}.`}</p>
          {q.explicacao && <p className="break-words">{q.explicacao}</p>}
        </div>
      )}
      <div className="flex justify-end">
        <Button disabled={!respondida} onClick={proxima}>
          {ultima ? 'Ver resultado' : 'Próxima'}
        </Button>
      </div>
    </div>
  );
}
