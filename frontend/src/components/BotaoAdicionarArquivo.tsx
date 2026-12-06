import { useRef, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import Button from './ui/Button';
import type { Variante } from './ui/estilos';

interface Props {
  onUpload: (files: File[]) => void;
  disabled?: boolean;
  loading?: boolean;
  variante?: Variante;
  className?: string;
  children?: ReactNode;
}

/** Botão que abre o seletor de arquivos (PDF ou Markdown). Usado na lateral de fontes e no estado vazio do chat. */
export default function BotaoAdicionarArquivo({ onUpload, disabled = false, loading = false, variante = 'primary', className = '', children }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        type="file"
        multiple
        ref={inputRef}
        accept=".pdf,.md"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const arquivos = e.target.files ? [...e.target.files] : [];
          if (arquivos.length > 0) onUpload(arquivos);
          e.target.value = '';
        }}
      />
      <Button
        variante={variante}
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
        loading={loading}
        icone={<Plus size={16} aria-hidden="true" />}
        className={className}
      >
        {loading ? 'Enviando...' : (children ?? 'Adicionar arquivo')}
      </Button>
    </>
  );
}
