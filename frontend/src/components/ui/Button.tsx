// Padrão dos controles retangulares (Button, IconButton, Input, Select):
// altura h-10 (40px) em tudo; raio rounded-lg; borda slate-400 (slate-600 no escuro) nos campos;
// foco visível com anel azul (focus-visible:ring-2 ring-blue-600, azul-400 no escuro); disabled com opacity-50.
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { FOCO, VARIANTES, type Variante } from './estilos';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante;
  loading?: boolean;
  icone?: ReactNode;
}

export default function Button({ variante = 'primary', loading = false, icone, disabled, className = '', children, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${FOCO} ${VARIANTES[variante]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : icone}
      {children}
    </button>
  );
}
