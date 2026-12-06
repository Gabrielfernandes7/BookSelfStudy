import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Moon, MoreHorizontal, Pencil, Plus, Search, Sun, Trash2 } from 'lucide-react';
import Menu from './ui/Menu';
import type { Notebook } from '../types';
import { dataCurta, plural } from '../lib/parse';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import Input from './ui/Input';

interface Props {
  notebooks: Notebook[];
  carregando: boolean;
  notice: string | null;
  isDarkMode: boolean;
  onToggleTema: () => void;
  onCriar: () => void;
  onAbrir: (id: string) => void;
  onRenomear: (nb: Notebook) => void;
  onExcluir: (nb: Notebook) => void;
}

function ultimaAtividade(nb: Notebook): string {
  const datas = (nb.conversas ?? []).map(c => c.atualizada_em).filter(Boolean).sort();
  return datas.length > 0 ? datas[datas.length - 1] : nb.created_at;
}

/** Conversa mais recente do notebook, para mostrar "onde você parou". */
function ultimaConversa(nb: Notebook): string | null {
  const lista = [...(nb.conversas ?? [])].sort((a, b) => (b.atualizada_em ?? '').localeCompare(a.atualizada_em ?? ''));
  return lista[0]?.titulo ?? null;
}

/** O notebook mais recente vem em destaque com UMA ação: continuar de onde parou. */
function Continuar({ nb, onAbrir, onRenomear, onExcluir }: { nb: Notebook; onAbrir: (id: string) => void; onRenomear: (nb: Notebook) => void; onExcluir: (nb: Notebook) => void }) {
  const conversa = ultimaConversa(nb);
  return (
    <section aria-labelledby="continuar-titulo" className="rounded-2xl bg-slate-100 p-5 sm:p-6 dark:bg-slate-800">
      <div className="flex items-start justify-between gap-2">
        <h2 id="continuar-titulo" className="min-w-0 text-xl font-bold tracking-tight break-words">{nb.name}</h2>
        <Menu
          rotulo={`Opções do notebook ${nb.name}`}
          itens={[
            { rotulo: 'Renomear', icone: <Pencil size={16} aria-hidden="true" />, onSelect: () => onRenomear(nb) },
            { rotulo: 'Excluir notebook', icone: <Trash2 size={16} aria-hidden="true" />, onSelect: () => onExcluir(nb), perigo: true },
          ]}
        >
          <MoreHorizontal size={18} aria-hidden="true" />
        </Menu>
      </div>
      <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
        {conversa ? <>Última conversa: <span className="font-semibold text-slate-900 dark:text-slate-100">{conversa}</span> · </> : null}
        {dataCurta(ultimaAtividade(nb))}
      </p>
      <Button onClick={() => onAbrir(nb.id)} className="mt-4" icone={<ArrowRight size={16} aria-hidden="true" />}>
        Continuar estudando
      </Button>
    </section>
  );
}

export default function Inicio({ notebooks, carregando, notice, isDarkMode, onToggleTema, onCriar, onAbrir, onRenomear, onExcluir }: Props) {
  const [busca, setBusca] = useState('');
  const ordenados = useMemo(
    () => [...notebooks].sort((a, b) => ultimaAtividade(b).localeCompare(ultimaAtividade(a))),
    [notebooks],
  );
  const termo = busca.trim().toLowerCase();
  const recente = termo ? null : ordenados[0];
  const outros = ordenados.filter(n => n !== recente && (!termo || n.name.toLowerCase().includes(termo)));

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-8 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <BookOpen className="text-blue-700 dark:text-blue-300" size={20} aria-hidden="true" />
          <span className="text-lg font-bold tracking-tight">Estudo</span>
        </div>
        <div className="flex items-center gap-1">
          {notebooks.length > 0 && (
            <Button variante="secondary" onClick={onCriar} icone={<Plus size={16} aria-hidden="true" />}>Novo notebook</Button>
          )}
          <IconButton onClick={onToggleTema} aria-label={isDarkMode ? 'Usar tema claro' : 'Usar tema escuro'}>
            {isDarkMode ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
          </IconButton>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-3xl space-y-8">
          {notice && (
            <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{notice}</p>
          )}

          {carregando ? (
            <p role="status" className="text-sm text-slate-700 dark:text-slate-300">Carregando notebooks...</p>
          ) : notebooks.length === 0 ? (
            <div className="space-y-4 py-10">
              <h1 className="text-2xl font-bold tracking-tight">Estude com seus próprios arquivos</h1>
              <p className="max-w-[60ch] text-slate-700 dark:text-slate-300">
                Crie um notebook, adicione PDFs ou Markdown e faça perguntas. Cada resposta mostra a página de onde veio.
              </p>
              <Button onClick={onCriar} icone={<Plus size={16} aria-hidden="true" />}>Criar notebook</Button>
            </div>
          ) : (
            <>
              <h1 className="sr-only">Seus notebooks</h1>
              {recente && <Continuar nb={recente} onAbrir={onAbrir} onRenomear={onRenomear} onExcluir={onExcluir} />}

              {(outros.length > 0 || termo) && (
                <section aria-labelledby="outros-titulo" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 id="outros-titulo" className="text-base font-bold">{termo ? 'Resultados' : 'Outros notebooks'}</h2>
                    {notebooks.length > 5 && (
                      <div className="relative w-full sm:w-64">
                        <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-700 dark:text-slate-300" />
                        <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar notebook pelo nome" placeholder="Buscar pelo nome" className="pl-9" />
                      </div>
                    )}
                  </div>
                  {outros.length === 0 ? (
                    <p className="text-sm text-slate-700 dark:text-slate-300">Nenhum notebook com esse nome.</p>
                  ) : (
                    <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                      {outros.map(nb => {
                        const nConv = nb.conversas?.length ?? 0;
                        return (
                          <li key={nb.id} className="group flex items-center gap-1 py-1">
                            <button
                              type="button"
                              onClick={() => onAbrir(nb.id)}
                              className="min-w-0 flex-1 rounded-lg px-3 py-2 text-left transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:bg-slate-800 dark:focus-visible:ring-blue-400"
                            >
                              <span className="block truncate font-semibold">{nb.name}</span>
                              <span className="mt-0.5 block text-sm text-slate-700 tabular-nums dark:text-slate-300">
                                {nConv > 0 ? `${plural(nConv, 'conversa', 'conversas')} · ` : ''}{dataCurta(ultimaAtividade(nb))}
                              </span>
                            </button>
                            {/* Renomear e excluir são raros: aparecem no hover/foco da linha (sempre em telas de toque) */}
                            <div className="revela-no-hover flex items-center">
                              <IconButton onClick={() => onRenomear(nb)} aria-label={`Renomear notebook ${nb.name}`}>
                                <Pencil size={16} aria-hidden="true" />
                              </IconButton>
                              <IconButton variante="danger" className="border-0" onClick={() => onExcluir(nb)} aria-label={`Excluir notebook ${nb.name}`}>
                                <Trash2 size={16} aria-hidden="true" />
                              </IconButton>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
