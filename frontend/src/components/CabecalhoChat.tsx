import { Eraser, Moon, MoreHorizontal, Pencil, Plus, Settings2, Sun, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ConversaResumo } from '../types';
import Button from './ui/Button';
import Menu, { type ItemMenu } from './ui/Menu';
import Select from './ui/Select';

interface Props {
  conversas: ConversaResumo[];
  conversaId: string | null;
  /** Resposta ou material sendo gerado: trocar/alterar conversa fica bloqueado */
  busy: boolean;
  carregando: boolean;
  temMensagens: boolean;
  isDarkMode: boolean;
  onSelecionar: (id: string) => void;
  onNova: () => void;
  onRenomear: () => void;
  onLimpar: () => void;
  onExcluir: () => void;
  onModelo: () => void;
  onTema: () => void;
  /** Botões extras nas pontas (no celular, os de abrir as laterais) */
  inicio?: ReactNode;
  fim?: ReactNode;
}

const MOTIVO_OCUPADO = 'Aguarde a resposta terminar (ou clique em Parar).';

/**
 * Cabeçalho da conversa: só o que se usa em toda sessão fica à vista (qual conversa e "Nova conversa").
 * Ações raras (renomear, limpar, excluir) e preferências (modelo, tema) ficam no menu "…".
 */
export default function CabecalhoChat({
  conversas, conversaId, busy, carregando, temMensagens, isDarkMode,
  onSelecionar, onNova, onRenomear, onLimpar, onExcluir, onModelo, onTema, inicio, fim,
}: Props) {
  const semConversa = !conversaId;
  const itens: ItemMenu[] = [
    { rotulo: 'Renomear conversa', icone: <Pencil size={16} aria-hidden="true" />, onSelect: onRenomear, disabled: semConversa || busy, motivo: busy ? MOTIVO_OCUPADO : 'Ainda não há conversa.' },
    { rotulo: 'Limpar mensagens', icone: <Eraser size={16} aria-hidden="true" />, onSelect: onLimpar, disabled: semConversa || busy || !temMensagens, motivo: busy ? MOTIVO_OCUPADO : 'A conversa já está vazia.' },
    { rotulo: 'Excluir conversa', icone: <Trash2 size={16} aria-hidden="true" />, onSelect: onExcluir, disabled: semConversa || busy, motivo: busy ? MOTIVO_OCUPADO : 'Ainda não há conversa.', perigo: true },
    { rotulo: 'Modelo de IA...', icone: <Settings2 size={16} aria-hidden="true" />, onSelect: onModelo, separar: true },
    {
      rotulo: isDarkMode ? 'Usar tema claro' : 'Usar tema escuro',
      icone: isDarkMode ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />,
      onSelect: onTema,
    },
  ];

  return (
    <header
      data-regiao="cabecalho"
      className="sticky top-0 z-20 flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5 sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-900"
    >
      {inicio}
      {/* Com uma conversa só, um seletor não tem o que selecionar: mostra apenas o título */}
      {conversas.length > 1 ? (
        <Select
          aria-label="Conversa"
          wrapperClassName="min-w-0 flex-1 max-w-md"
          value={conversaId ?? ''}
          disabled={busy || carregando}
          title={busy ? MOTIVO_OCUPADO : 'Trocar de conversa'}
          onChange={(e) => onSelecionar(e.target.value)}
        >
          {conversas.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}
        </Select>
      ) : (
        <h2 className="min-w-0 flex-1 truncate px-1 text-base font-semibold">
          {conversas.find(c => c.id === conversaId)?.titulo ?? 'Nova conversa'}
        </h2>
      )}
      <div className="ml-auto flex flex-shrink-0 items-center gap-1">
        {/* Numa conversa vazia, "Nova conversa" não faria nada: some em vez de ficar desabilitado */}
        {temMensagens && (
          <Button
            variante="secondary"
            onClick={onNova}
            disabled={busy}
            title={busy ? MOTIVO_OCUPADO : 'Começar uma nova conversa'}
            icone={<Plus size={16} aria-hidden="true" />}
          >
            <span className="hidden sm:inline">Nova conversa</span>
            <span className="sr-only sm:hidden">Nova conversa</span>
          </Button>
        )}
        <Menu rotulo="Mais opções da conversa" itens={itens}>
          <MoreHorizontal size={18} aria-hidden="true" />
        </Menu>
        {fim}
      </div>
    </header>
  );
}
