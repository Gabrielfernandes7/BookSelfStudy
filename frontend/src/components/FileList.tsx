import { FileText, Loader2, Trash2 } from 'lucide-react';
import type { FileInfo } from '../types';
import { formatSize, plural } from '../lib/parse';

function StatusLabel({ status }: { status: FileInfo['status'] }) {
  if (status === 'processing')
    return <span className="flex items-center gap-1.5 text-blue-700 dark:text-blue-300"><Loader2 size={12} className="animate-spin" aria-hidden="true" /> Processando</span>;
  if (status === 'ready')
    return <span className="flex items-center gap-1.5 text-green-800 dark:text-green-400"><span className="w-1.5 h-1.5 rounded-full bg-green-600 dark:bg-green-400" aria-hidden="true" /> Pronto</span>;
  if (status === 'error')
    return <span className="flex items-center gap-1.5 text-red-700 dark:text-red-400"><span className="w-1.5 h-1.5 rounded-full bg-red-600 dark:bg-red-400" aria-hidden="true" /> Erro na indexação</span>;
  return <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400"><span className="w-1.5 h-1.5 rounded-full bg-slate-500" aria-hidden="true" /> Aguardando</span>;
}

interface Props {
  files: FileInfo[];
  hasNotebook: boolean;
  onDelete: (name: string) => void;
  /** Arquivos desmarcados em "Usar nesta conversa" */
  desmarcados: string[];
  onToggle: (name: string) => void;
}

export default function FileList({ files, hasNotebook, onDelete, desmarcados, onToggle }: Props) {
  return (
    <ul className="divide-y divide-slate-300 dark:divide-slate-700">
      {files.map(file => (
        <li key={file.nome} className="group py-3 first:pt-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 overflow-hidden">
              <FileText className="text-blue-700 dark:text-blue-300 flex-shrink-0" size={16} aria-hidden="true" />
              <span className="text-sm font-semibold truncate" title={file.nome}>{file.nome}</span>
            </div>
            <button
              type="button"
              onClick={() => onDelete(file.nome)}
              aria-label={`Excluir ${file.nome}`}
              title="Excluir arquivo"
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950 opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
            >
              <Trash2 size={14} />
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            {plural(file.paginas, 'página', 'páginas')} · {plural(file.trechos, 'trecho', 'trechos')} · {formatSize(file.tamanho_bytes)}
          </p>
          <div className="mt-1 text-xs font-semibold"><StatusLabel status={file.status} /></div>
          <label className="mt-1 flex min-h-9 cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={!desmarcados.includes(file.nome)}
              onChange={() => onToggle(file.nome)}
              className="h-[18px] w-[18px] accent-blue-700"
            />
            Usar nesta conversa
          </label>
        </li>
      ))}
      {hasNotebook && files.length === 0 && (
        <li className="text-center py-8 text-sm text-slate-600 dark:text-slate-400">Nenhum arquivo adicionado ainda.</li>
      )}
    </ul>
  );
}
