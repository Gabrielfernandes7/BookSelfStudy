import type { SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { CAMPO } from './estilos';

/** <select> nativo sem aparência do sistema, com ChevronDown próprio, para ficar igual em todo lugar. */
export default function Select({ className = '', wrapperClassName = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { wrapperClassName?: string }) {
  return (
    <div className={`relative ${wrapperClassName}`}>
      <select className={`${CAMPO} appearance-none truncate pr-9 font-semibold ${className}`} {...rest}>
        {children}
      </select>
      <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-700 dark:text-slate-300" />
    </div>
  );
}
