import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { FOCO, VARIANTES } from './estilos';

export interface ItemMenu {
  rotulo: string;
  icone?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  /** Motivo exibido como dica quando o item está desabilitado */
  motivo?: string;
  perigo?: boolean;
  /** Linha divisória antes do item, para separar grupos (ex.: conversa x preferências) */
  separar?: boolean;
}

interface Props {
  /** Nome acessível do botão que abre o menu */
  rotulo: string;
  /** Conteúdo do botão (ícone) */
  children: ReactNode;
  itens: ItemMenu[];
  /** Lado em que o menu se alinha ao botão */
  alinhar?: 'esquerda' | 'direita';
  /** Abre para cima (útil perto do rodapé) */
  paraCima?: boolean;
}

/**
 * Menu de ações (padrão WAI-ARIA "menu button").
 * Enter/Espaço/↓ abrem e focam o primeiro item; ↑/↓/Home/End navegam; Esc ou Tab fecham.
 * Ao fechar com Esc ou escolher um item, o foco volta ao botão.
 */
export default function Menu({ rotulo, children, itens, alinhar = 'direita', paraCima = false }: Props) {
  const [aberto, setAberto] = useState(false);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const habilitados = () => [...(listaRef.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not(:disabled)') ?? [])];

  const fechar = (devolverFoco: boolean) => {
    setAberto(false);
    if (devolverFoco) botaoRef.current?.focus();
  };

  useEffect(() => {
    if (!aberto) return;
    habilitados()[0]?.focus();
    const foraDoMenu = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (!listaRef.current?.contains(alvo) && !botaoRef.current?.contains(alvo)) setAberto(false);
    };
    document.addEventListener('pointerdown', foraDoMenu);
    return () => document.removeEventListener('pointerdown', foraDoMenu);
  }, [aberto]);

  const navegar = (e: React.KeyboardEvent) => {
    const lista = habilitados();
    const atual = lista.indexOf(document.activeElement as HTMLButtonElement);
    const ir = (i: number) => {
      e.preventDefault();
      lista[(i + lista.length) % lista.length]?.focus();
    };
    if (e.key === 'ArrowDown') ir(atual + 1);
    else if (e.key === 'ArrowUp') ir(atual - 1);
    else if (e.key === 'Home') ir(0);
    else if (e.key === 'End') ir(lista.length - 1);
    else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      fechar(true);
    } else if (e.key === 'Tab') fechar(false);
  };

  return (
    <div className="relative">
      <button
        ref={botaoRef}
        type="button"
        aria-label={rotulo}
        title={rotulo}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={aberto ? id : undefined}
        onClick={() => setAberto(a => !a)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !aberto) {
            e.preventDefault();
            setAberto(true);
          }
        }}
        className={`inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${FOCO} ${VARIANTES.ghost} ${aberto ? 'bg-slate-200/70 dark:bg-slate-700/60' : ''}`}
      >
        {children}
      </button>
      {aberto && (
        <div
          ref={listaRef}
          id={id}
          role="menu"
          aria-label={rotulo}
          onKeyDown={navegar}
          className={`absolute z-50 min-w-56 rounded-xl border border-slate-300 bg-white p-1 shadow-[0_8px_24px_rgba(15,23,42,0.14)] dark:border-slate-600 dark:bg-slate-800 ${
            alinhar === 'direita' ? 'right-0' : 'left-0'
          } ${paraCima ? 'bottom-full mb-1' : 'top-full mt-1'}`}
        >
          {itens.map(item => (
            <div key={item.rotulo}>
              {item.separar && <div role="separator" className="my-1 h-px bg-slate-200 dark:bg-slate-700" />}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                title={item.disabled ? item.motivo : undefined}
                onClick={() => {
                  fechar(true);
                  item.onSelect();
                }}
                className={`flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium transition-colors focus-visible:bg-slate-100 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent dark:hover:bg-slate-700 dark:focus-visible:bg-slate-700 ${
                  item.perigo ? 'text-red-800 dark:text-red-300' : 'text-slate-900 dark:text-slate-100'
                } focus-visible:outline-offset-[-2px]`}
              >
                {item.icone}
                {item.rotulo}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
