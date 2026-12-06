import type { ComponentProps } from 'react';
import { CAMPO } from './estilos';

export default function Input({ className = '', invalid, ...rest }: ComponentProps<'input'> & { invalid?: boolean }) {
  return <input aria-invalid={invalid || undefined} className={`${CAMPO} ${invalid ? 'border-red-700 dark:border-red-400' : ''} ${className}`} {...rest} />;
}
