import { useState } from 'react';
import axios from 'axios';
import type { RevisaoPendente } from '../types';
import Dialog from './Dialog';
import Button from './ui/Button';

interface Props {
  apiBase: string;
  notebookId: string;
  cartoes: RevisaoPendente[];
  onClose: () => void;
}

export default function ReviewSession({ apiBase, notebookId, cartoes, onClose }: Props) {
  const [indice, setIndice] = useState(0);
  const [mostrar, setMostrar] = useState(false);
  const [acertos, setAcertos] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const terminou = indice >= cartoes.length;
  const cartao = cartoes[indice];

  const responder = async (acertou: boolean) => {
    setEnviando(true);
    setErro(null);
    try {
      await axios.post(`${apiBase}/notebooks/${notebookId}/saidas/${cartao.saida_id}/cartoes/${cartao.indice}/revisao`, { acertou });
      if (acertou) setAcertos(a => a + 1);
      setIndice(i => i + 1);
      setMostrar(false);
    } catch {
      setErro('Não foi possível registrar a revisão. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog titulo="Revisão de hoje" onClose={onClose}>
      {cartoes.length === 0 ? (
        <div className="space-y-4">
          <p>Nenhum cartão para revisar hoje.</p>
          <Button onClick={onClose}>Fechar</Button>
        </div>
      ) : terminou ? (
        <div role="status" className="space-y-4">
          <p className="text-lg font-bold tabular-nums">{acertos} {acertos === 1 ? 'acerto' : 'acertos'} de {cartoes.length}</p>
          <p className="text-sm text-slate-700 dark:text-slate-300">Os cartões voltam a aparecer conforme o seu desempenho.</p>
          <Button onClick={onClose}>Concluir</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-700 tabular-nums dark:text-slate-300">
            Cartão {indice + 1} de {cartoes.length} · {cartao.titulo_da_saida}
          </p>
          <div className="min-h-32 rounded-xl border border-slate-300 bg-slate-50 px-5 py-4 dark:border-slate-600 dark:bg-slate-900">
            <p className="mb-1 text-sm font-semibold text-slate-700 dark:text-slate-300">Frente</p>
            <p className="whitespace-pre-wrap break-words">{cartao.frente}</p>
            {mostrar && (
              <>
                <p className="mb-1 mt-4 text-sm font-semibold text-slate-700 dark:text-slate-300">Verso</p>
                <p className="whitespace-pre-wrap break-words" aria-live="polite">{cartao.verso}</p>
              </>
            )}
          </div>
          {erro && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{erro}</p>}
          {!mostrar ? (
            <Button onClick={() => setMostrar(true)}>Mostrar resposta</Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variante="danger" disabled={enviando} onClick={() => responder(false)}>Errei</Button>
              <Button loading={enviando} onClick={() => responder(true)}>Acertei</Button>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
