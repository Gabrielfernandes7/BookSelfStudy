import { useEffect, useRef, useState } from 'react';
import Dialog from './Dialog';
import Button from './ui/Button';
import Input from './ui/Input';

interface Props {
  titulo: string;
  rotulo: string;
  valorInicial: string;
  salvando?: boolean;
  onSalvar: (valor: string) => void;
  onClose: () => void;
}

/** Diálogo curto para renomear: Enter salva, Esc cancela. Limite de 120 caracteres, igual ao servidor. */
export default function RenameDialog({ titulo, rotulo, valorInicial, salvando = false, onSalvar, onClose }: Props) {
  const [valor, setValor] = useState(valorInicial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // O Dialog foca o próprio contêiner ao montar; foca o campo no quadro seguinte.
    const id = requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.select();
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const nome = valor.trim();
  const pode = nome.length > 0 && nome !== valorInicial && !salvando;

  return (
    <Dialog titulo={titulo} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (pode) onSalvar(nome);
        }}
        className="space-y-4"
      >
        <div className="space-y-1.5">
          <label htmlFor="renomear-campo" className="text-sm font-semibold">{rotulo}</label>
          <Input id="renomear-campo" ref={ref} value={valor} maxLength={120} onChange={(e) => setValor(e.target.value)} disabled={salvando} />
        </div>
        <div className="flex justify-end gap-2">
          <Button variante="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button type="submit" disabled={!pode} loading={salvando}>Salvar</Button>
        </div>
      </form>
    </Dialog>
  );
}
