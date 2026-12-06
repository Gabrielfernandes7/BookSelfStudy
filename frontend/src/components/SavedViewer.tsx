import type { Saida } from '../types';
import Dialog from './Dialog';
import { AssistantContent } from './MessageBubble';
import { dataCurta } from '../lib/parse';

export default function SavedViewer({ saida, onClose }: { saida: Saida; onClose: () => void }) {
  return (
    <Dialog titulo={saida.titulo} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-700 dark:text-slate-300">Salvo em {dataCurta(saida.criado_em)}</p>
      <AssistantContent
        msg={{
          role: 'assistant',
          content: saida.conteudo,
          sources: saida.fontes,
          cartoes: saida.modo === 'flashcards' ? saida.cartoes : undefined,
        }}
      />
      {saida.fontes.length > 0 && (
        <p className="mt-4 break-words border-t border-slate-200 pt-2 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300">
          <span className="font-semibold">Fontes: </span>{saida.fontes.join(' · ')}
        </p>
      )}
    </Dialog>
  );
}
