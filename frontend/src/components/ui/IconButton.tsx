import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { FOCO, VARIANTES, type Variante } from './estilos';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  'aria-label': string;
  variante?: Variante;
  children: ReactNode;
}

/** Botão quadrado 40x40 só com ícone; o aria-label é obrigatório e vira o title. */
export default function IconButton({ variante = 'ghost', className = '', children, type = 'button', title, ...rest }: Props) {
  return (
    <button
      type={type}
      title={title ?? rest['aria-label']}
      className={`inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${FOCO} ${VARIANTES[variante]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
