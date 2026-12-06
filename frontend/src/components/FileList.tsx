import { Loader2, Trash2 } from 'lucide-react';
import type { FileInfo } from '../types';
import IconButton from './ui/IconButton';
import { plural } from '../lib/parse';

/** Só mostra status quando há algo a fazer ou esperar; "pronto" é o normal e não precisa de rótulo. */
function StatusLabel({ status }: { status: FileInfo['status'] }) {
  if (status === 'ready') return null;
  if (status === 'processing')
    return <span className="flex items-center gap-1.5 text-blue-800 dark:text-blue-300"><Loader2 size={12} className="animate-spin" aria-hidden="true" /> Preparando...</span>;
  if (status === 'error')
    return <span className="text-red-800 dark:text-red-300">Não foi possível ler. Remova e envie de novo.</span>;
  return <span className="text-slate-700 dark:text-slate-300">Na fila...</span>;
}

interface Props {
  files: FileInfo[];
  onDelete: (name: string) => void;
  /** Arquivos que o usuário desmarcou (não entram nas respostas) */
  desmarcados: string[];
  onToggle: (name: string) => void;
}

export default function FileList({ files, onDelete, desmarcados, onToggle }: Props) {
  if (files.length === 0) return null;
  return (
    <ul className="space-y-1">
      {files.map(file => {
        const marcado = !desmarcados.includes(file.nome);
        return (
          <li key={file.nome} className="group flex items-start gap-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700/40">
            {/* A caixa e o nome formam um só alvo: clicar no nome marca/desmarca a fonte */}
            <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-start gap-2.5 px-2 py-2">
              <input
                type="checkbox"
                checked={marcado}
                onChange={() => onToggle(file.nome)}
                aria-describedby={`meta-${file.nome}`}
                className="mt-0.5 h-[18px] w-[18px] flex-shrink-0 accent-blue-700"
              />
              <span className="min-w-0">
                <span className={`block truncate text-sm font-semibold ${marcado ? '' : 'text-slate-700 dark:text-slate-300'}`} title={file.nome}>{file.nome}</span>
                <span id={`meta-${file.nome}`} className="block text-xs text-slate-700 tabular-nums dark:text-slate-300">
                  {file.paginas > 0 ? plural(file.paginas, 'página', 'páginas') : ''}
                  {!marcado && <span>{file.paginas > 0 ? ' · ' : ''}fora das respostas</span>}
                </span>
                <span className="block text-xs font-semibold"><StatusLabel status={file.status} /></span>
              </span>
            </label>
            <IconButton variante="danger" onClick={() => onDelete(file.nome)} aria-label={`Remover ${file.nome}`} title="Remover arquivo" className="revela-no-hover border-0">
              <Trash2 size={16} aria-hidden="true" />
            </IconButton>
          </li>
        );
      })}
    </ul>
  );
}
