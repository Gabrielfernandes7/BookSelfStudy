import { useState, type ReactNode } from 'react';

interface Props {
  onSoltar: (files: File[]) => void;
  desabilitado?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Área que aceita arquivos arrastados. Só ganha destaque visual durante o arrasto,
 * para não ocupar a tela com uma caixa tracejada quando ninguém está arrastando nada.
 */
export default function ZonaSoltar({ onSoltar, desabilitado = false, className = '', children }: Props) {
  const [arrastando, setArrastando] = useState(false);
  return (
    <div
      className={`${className} ${arrastando ? 'rounded-xl outline-2 outline-dashed outline-blue-600 bg-blue-50/60 dark:outline-blue-400 dark:bg-slate-800' : ''}`}
      onDragOver={(e) => {
        if (desabilitado || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setArrastando(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastando(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setArrastando(false);
        const arquivos = [...e.dataTransfer.files];
        if (!desabilitado && arquivos.length > 0) onSoltar(arquivos);
      }}
    >
      {children}
    </div>
  );
}
