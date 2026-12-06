import type { FileInfo } from '../types';
import FileList from './FileList';
import BotaoAdicionarArquivo from './BotaoAdicionarArquivo';
import ZonaSoltar from './ZonaSoltar';

interface Props {
  files: FileInfo[];
  hasNotebook: boolean;
  isUploading: boolean;
  onUpload: (files: File[]) => void;
  onDelete: (name: string) => void;
  desmarcados: string[];
  onToggle: (name: string) => void;
}

export default function SourcesPanel({ files, hasNotebook, isUploading, onUpload, onDelete, desmarcados, onToggle }: Props) {
  const desabilitado = isUploading || !hasNotebook;
  return (
    <ZonaSoltar onSoltar={onUpload} desabilitado={desabilitado} className="-m-2 p-2">
      <section aria-labelledby="fontes-titulo" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="fontes-titulo" className="text-base font-bold">
            Fontes{files.length > 0 && <span className="ml-1.5 font-semibold text-slate-700 tabular-nums dark:text-slate-300">{files.length}</span>}
          </h2>
          {/* Secundário: a ação primária do notebook vazio fica no centro da tela */}
          <BotaoAdicionarArquivo onUpload={onUpload} disabled={desabilitado} loading={isUploading} variante="secondary">
            Adicionar
          </BotaoAdicionarArquivo>
        </div>
        {hasNotebook && files.length === 0 ? (
          <p className="text-sm text-slate-700 dark:text-slate-300">PDF ou Markdown. Você também pode arrastar arquivos para cá.</p>
        ) : files.length > 1 ? (
          <p className="text-sm text-slate-700 dark:text-slate-300">As respostas usam só os arquivos marcados.</p>
        ) : null}
        <FileList files={files} onDelete={onDelete} desmarcados={desmarcados} onToggle={onToggle} />
      </section>
    </ZonaSoltar>
  );
}
