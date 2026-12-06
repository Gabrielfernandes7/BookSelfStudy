import { useEffect, useRef } from 'react';
import { AlertCircle, Send, Square } from 'lucide-react';
import Button from './ui/Button';
import Input from './ui/Input';

interface Props {
  valor: string;
  onChange: (v: string) => void;
  onEnviar: () => void;
  onParar: () => void;
  /** Resposta em streaming: mostra "Parar" no lugar de "Enviar" */
  respondendo: boolean;
  busy: boolean;
  desabilitado: boolean;
  placeholder: string;
  /** Linha curta sob o campo (ex.: "Usando 1 de 2 arquivos"); vazio quando está tudo no padrão */
  dica?: string;
  avisoModelo?: string | null;
  notice?: string | null;
  /** Muda quando o campo deve receber foco (ex.: modo "Explicar" sem tema) */
  focarToken?: number;
}

export default function ComposerPergunta({ valor, onChange, onEnviar, onParar, respondendo, busy, desabilitado, placeholder, dica, avisoModelo, notice, focarToken }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focarToken) ref.current?.focus();
  }, [focarToken]);

  return (
    <div className="px-3 pb-3 pt-2 sm:px-6 sm:pb-5 lg:px-8">
      <div className="mx-auto max-w-3xl">
        {avisoModelo && (
          <p role="note" className="mb-3 flex items-start gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-600 dark:bg-amber-950 dark:text-amber-200">
            <AlertCircle size={16} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
            {avisoModelo}
          </p>
        )}
        {notice && (
          <p role="alert" className="mb-3 flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
            <AlertCircle size={16} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
            {notice}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onEnviar();
          }}
          className="relative"
        >
          <Input
            ref={ref}
            type="text"
            disabled={desabilitado || busy}
            aria-label="Sua pergunta ou tema"
            aria-describedby={dica ? 'dica-composer' : undefined}
            className="h-12 pr-28 text-base"
            placeholder={placeholder}
            value={valor}
            onChange={(e) => onChange(e.target.value)}
          />
          <div className="absolute right-1 top-1/2 -translate-y-1/2">
            {respondendo ? (
              <Button variante="secondary" onClick={onParar} icone={<Square size={14} fill="currentColor" aria-hidden="true" />}>
                Parar
              </Button>
            ) : (
              <Button type="submit" disabled={busy || !valor.trim() || desabilitado} aria-label="Enviar pergunta" className="w-12 px-0">
                <Send size={18} aria-hidden="true" />
              </Button>
            )}
          </div>
        </form>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-1 text-xs text-slate-700 dark:text-slate-300">
          <p id="dica-composer" className="font-semibold">{dica}</p>
          <p>A IA pode errar. Confira as fontes.</p>
        </div>
      </div>
    </div>
  );
}
