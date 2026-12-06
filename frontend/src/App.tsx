import React, { useState, useRef, useEffect, useCallback } from 'react';
import axios from 'axios';
import { BookOpen, Loader2, Pencil, Home, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react';
import type { ConversaResumo, Message, Notebook, Overview, RevisaoPendente, Saida, StudyMode, StudyResponse } from './types';
import Inicio from './components/Inicio';
import RenameDialog from './components/RenameDialog';
import IconButton from './components/ui/IconButton';
import SourcesPanel from './components/SourcesPanel';
import StudioPanel from './components/StudioPanel';
import ReviewSession from './components/ReviewSession';
import SavedViewer from './components/SavedViewer';
import MessageBubble from './components/MessageBubble';
import ErrorBoundary from './components/ErrorBoundary';
import { modelWarning } from './lib/models';
import { lerStreamNdjson } from './lib/stream';
import { parseFlashcards, plural } from './lib/parse';
import { TotalsLine } from './components/NotebookOverview';
import CabecalhoChat from './components/CabecalhoChat';
import ComposerPergunta from './components/ComposerPergunta';
import ChatVazio from './components/ChatVazio';
import DialogoModelo from './components/DialogoModelo';

const API_BASE_URL = 'http://localhost:8000';

const MODE_LABELS: Record<StudyMode, string> = {
  resumo: 'Gerar resumo',
  perguntas: 'Gerar perguntas de revisão',
  flashcards: 'Gerar flashcards',
  conceitos: 'Listar conceitos-chave',
  plano: 'Montar plano de estudo',
  explicar: 'Explicar',
  quiz: 'Gerar quiz',
};

const TITULO_MODO: Record<StudyMode, string> = {
  resumo: 'Resumo',
  perguntas: 'Perguntas de revisão',
  flashcards: 'Flashcards',
  conceitos: 'Conceitos-chave',
  plano: 'Plano de estudo',
  explicar: 'Explicação',
  quiz: 'Quiz',
};

const NOME_PADRAO = 'Novo notebook';

const chaveFontes = (notebookId: string) => `study_fontes_desmarcadas:${notebookId}`;

function lerDesmarcados(notebookId: string): string[] {
  try {
    const bruto = JSON.parse(localStorage.getItem(chaveFontes(notebookId)) ?? '[]');
    return Array.isArray(bruto) ? bruto.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function errorDetail(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error) && typeof error.response?.data?.detail === 'string') {
    return error.response.data.detail;
  }
  return fallback;
}

type Tela = 'inicio' | 'notebook';

/** Sinal discreto de revisão pendente no botão do estúdio, para não precisar abrir a lateral para saber. */
function ContadorRevisao({ qtd }: { qtd: number }) {
  if (qtd === 0) return null;
  return (
    <span aria-hidden="true" className="pointer-events-none absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-700 px-1 text-[10px] font-bold tabular-nums text-white">
      {qtd}
    </span>
  );
}

const LARGA = '(min-width: 1280px)';
const telaLarga = () => (typeof window !== 'undefined' ? window.matchMedia(LARGA).matches : true);
type Renomeando = { tipo: 'notebook' | 'conversa'; id: string; valor: string } | null;

function AppContent() {
  const [tela, setTela] = useState<Tela>('inicio');
  const [carregandoLista, setCarregandoLista] = useState(true);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [conversas, setConversas] = useState<ConversaResumo[]>([]);
  const [conversaId, setConversaId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [carregandoMsgs, setCarregandoMsgs] = useState(false);
  const [renomeando, setRenomeando] = useState<Renomeando>(null);
  const [salvandoNome, setSalvandoNome] = useState(false);
  const [input, setInput] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isQuerying, setIsQuerying] = useState(false);
  const [loadingMode, setLoadingMode] = useState<StudyMode | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDarkMode, setIsDarkMode] = useState(() => localStorage.getItem('study_theme') === 'dark');
  const [desmarcados, setDesmarcados] = useState<string[]>([]);
  const [saidas, setSaidas] = useState<Saida[] | null>(null);
  const [pendentes, setPendentes] = useState<RevisaoPendente[] | null>(null);
  const [revisao, setRevisao] = useState<RevisaoPendente[] | null>(null);
  const [saidaAberta, setSaidaAberta] = useState<Saida | null>(null);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  // As laterais só começam abertas em telas largas (>=1280px). Abaixo disso a conversa ganha a tela
  // inteira e as laterais abrem sob demanda: menos coisa para ler no primeiro contato.
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(telaLarga);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(telaLarga);
  const [modeloAberto, setModeloAberto] = useState(false);
  const [focarComposer, setFocarComposer] = useState(0);
  const [leftWidth, setLeftWidth] = useState(() => {
    const saved = Number(localStorage.getItem('study_left_width'));
    return saved >= 220 && saved <= 380 ? saved : 288;
  });
  const [rightWidth, setRightWidth] = useState(() => {
    const saved = Number(localStorage.getItem('study_right_width'));
    return saved >= 260 && saved <= 480 ? saved : 320;
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const conversaIdRef = useRef<string | null>(null);

  const activeNotebook = notebooks.find(n => n.id === activeId) ?? null;
  const lastModel = activeNotebook?.last_model;
  const busy = isQuerying || loadingMode !== null;
  const nomesArquivos = overview?.arquivos.map(f => f.nome) ?? [];
  const arquivosSelecionados = nomesArquivos.filter(n => !desmarcados.includes(n));
  const fontesAtivas = arquivosSelecionados.length;
  const semFonte = fontesAtivas === 0;
  // Todas marcadas = sem filtro no servidor
  const arquivosParaEnvio = arquivosSelecionados.length < nomesArquivos.length ? arquivosSelecionados : undefined;
  const canStudy = !!activeNotebook && (overview?.totais.arquivos_prontos ?? 0) > 0 && !semFonte;
  const motivoSemFonte = nomesArquivos.length === 0
    ? 'Adicione um arquivo primeiro.'
    : 'Marque ao menos um arquivo em Fontes.';
  const conversaAtual = conversas.find(c => c.id === conversaId) ?? null;
  const qtdPendentes = pendentes?.length ?? 0;

  const definirConversa = useCallback((id: string | null) => {
    conversaIdRef.current = id;
    setConversaId(id);
  }, []);

  // Appearance
  useEffect(() => {
    localStorage.setItem('study_theme', isDarkMode ? 'dark' : 'light');
    document.documentElement.classList.toggle('dark', isDarkMode);
  }, [isDarkMode]);

  // Responsividade: em 1024px as laterais deixam de ser gavetas sobrepostas e viram colunas;
  // em 1280px passam a caber abertas sem apertar a conversa.
  useEffect(() => {
    const colunas = window.matchMedia('(min-width: 1024px)');
    const larga = window.matchMedia(LARGA);
    const onColunas = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    const onLarga = (e: MediaQueryListEvent) => {
      setLeftSidebarOpen(e.matches);
      setRightSidebarOpen(e.matches);
    };
    colunas.addEventListener('change', onColunas);
    larga.addEventListener('change', onLarga);
    return () => {
      colunas.removeEventListener('change', onColunas);
      larga.removeEventListener('change', onLarga);
    };
  }, []);

  // Fecha painéis mobile ao pressionar Escape
  useEffect(() => {
    if (isDesktop || (!leftSidebarOpen && !rightSidebarOpen)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLeftSidebarOpen(false);
        setRightSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDesktop, leftSidebarOpen, rightSidebarOpen]);

  const startResize = (side: 'left' | 'right', e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const initial = side === 'left' ? leftWidth : rightWidth;
    const min = side === 'left' ? 220 : 260;
    const max = side === 'left' ? 380 : 480;
    let latest = initial;

    const onMove = (ev: PointerEvent) => {
      const delta = side === 'left' ? ev.clientX - startX : startX - ev.clientX;
      latest = Math.min(max, Math.max(min, initial + delta));
      if (side === 'left') setLeftWidth(latest);
      else setRightWidth(latest);
    };
    const onUp = () => {
      localStorage.setItem(side === 'left' ? 'study_left_width' : 'study_right_width', String(latest));
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const fetchOverview = useCallback(async (id: string) => {
    try {
      const res = await axios.get<Overview>(`${API_BASE_URL}/notebooks/${id}/overview`);
      setOverview(res.data);
    } catch (error) {
      console.error('Failed to fetch overview:', error);
    }
  }, []);

  const fetchSaidas = useCallback(async (id: string) => {
    try {
      const res = await axios.get<Saida[]>(`${API_BASE_URL}/notebooks/${id}/saidas`);
      if (activeIdRef.current === id) setSaidas(res.data);
    } catch (error) {
      console.error('Failed to fetch saidas:', error);
      if (activeIdRef.current === id) setSaidas([]);
    }
  }, []);

  const fetchPendentes = useCallback(async (id: string) => {
    try {
      const res = await axios.get<RevisaoPendente[]>(`${API_BASE_URL}/notebooks/${id}/revisoes/pendentes`);
      if (activeIdRef.current === id) setPendentes(res.data);
    } catch (error) {
      console.error('Failed to fetch pendentes:', error);
      if (activeIdRef.current === id) setPendentes([]);
    }
  }, []);

  // Atualiza a lista de conversas do notebook (e o resumo usado na página Início)
  const fetchConversas = useCallback(async (id: string): Promise<ConversaResumo[] | null> => {
    try {
      const res = await axios.get<ConversaResumo[]>(`${API_BASE_URL}/notebooks/${id}/conversas`);
      setNotebooks(prev => prev.map(n => n.id === id ? { ...n, conversas: res.data } : n));
      if (activeIdRef.current === id) setConversas(res.data);
      return res.data;
    } catch (error) {
      console.error('Failed to fetch conversas:', error);
      return null;
    }
  }, []);

  const fetchMensagens = useCallback(async (id: string, cid: string) => {
    setCarregandoMsgs(true);
    try {
      const res = await axios.get<Message[]>(`${API_BASE_URL}/notebooks/${id}/conversas/${cid}/mensagens`);
      if (activeIdRef.current === id && conversaIdRef.current === cid) setMessages(res.data);
    } catch (error) {
      console.error('Failed to fetch mensagens:', error);
      if (activeIdRef.current === id && conversaIdRef.current === cid) {
        setMessages([]);
        setNotice('Não foi possível carregar as mensagens desta conversa.');
      }
    } finally {
      if (activeIdRef.current === id && conversaIdRef.current === cid) setCarregandoMsgs(false);
    }
  }, []);

  const fetchNotebooks = useCallback(async () => {
    try {
      const res = await axios.get<Notebook[]>(`${API_BASE_URL}/notebooks`);
      setNotebooks(res.data);
      return true;
    } catch (error) {
      console.error('Failed to load notebooks:', error);
      return false;
    }
  }, []);

  // Initial Data
  useEffect(() => {
    const load = async () => {
      const [ok, models] = await Promise.all([
        fetchNotebooks(),
        axios.get<string[]>(`${API_BASE_URL}/models`).then(r => r.data).catch(() => ['gemma3:4b']),
      ]);
      setAvailableModels(models);
      if (!ok) setNotice('Não foi possível conectar ao servidor. Verifique se o backend está rodando.');
      setCarregandoLista(false);
    };
    load();
  }, [fetchNotebooks]);

  // Ao abrir um notebook: carrega visão geral, saídas, revisões e conversas (a mais recente é aberta)
  useEffect(() => {
    setOverview(null);
    setNotice(null);
    setSaidas(null);
    setPendentes(null);
    setConversas([]);
    setMessages([]);
    setCarregandoMsgs(false);
    abortRef.current?.abort();
    activeIdRef.current = activeId;
    definirConversa(null);
    setDesmarcados(activeId ? lerDesmarcados(activeId) : []);
    if (!activeId) return;
    fetchOverview(activeId);
    fetchSaidas(activeId);
    fetchPendentes(activeId);
    fetchConversas(activeId).then(lista => {
      if (activeIdRef.current !== activeId || !lista || lista.length === 0) return;
      definirConversa(lista[0].id);
      fetchMensagens(activeId, lista[0].id);
    });
  }, [activeId, fetchOverview, fetchSaidas, fetchPendentes, fetchConversas, fetchMensagens, definirConversa]);

  useEffect(() => {
    if (!activeId || availableModels.length === 0) return;
    setSelectedModel(lastModel && availableModels.includes(lastModel) ? lastModel : availableModels[0]);
  }, [activeId, lastModel, availableModels]);

  // Polling enquanto algum arquivo estiver sendo indexado
  const hasPending = overview?.arquivos.some(f => f.status === 'processing' || f.status === null) ?? false;
  useEffect(() => {
    if (!activeId || !hasPending) return;
    const interval = setInterval(() => fetchOverview(activeId), 3000);
    return () => clearInterval(interval);
  }, [activeId, hasPending, fetchOverview]);

  // Scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isQuerying, loadingMode]);

  const abrirNotebook = (id: string) => {
    setActiveId(id);
    setTela('notebook');
    if (!telaLarga()) {
      setLeftSidebarOpen(false);
      setRightSidebarOpen(false);
    }
  };

  const voltarInicio = () => {
    abortRef.current?.abort();
    setActiveId(null);
    setTela('inicio');
    setNotice(null);
    fetchNotebooks();
  };

  const createNotebook = async () => {
    try {
      const res = await axios.post<Notebook>(`${API_BASE_URL}/notebooks`, { name: NOME_PADRAO, nome_provisorio: true });
      setNotebooks(prev => [...prev, { ...res.data, conversas: res.data.conversas ?? [] }]);
      abrirNotebook(res.data.id);
    } catch (error) {
      console.error('Failed to create notebook:', error);
      setNotice('Não foi possível criar o notebook. Tente novamente.');
    }
  };

  const deleteNotebook = async (nb: Notebook) => {
    if (!window.confirm(`Apagar o notebook "${nb.name}" com seus arquivos e conversas? Esta ação não pode ser desfeita.`)) return;
    try {
      await axios.delete(`${API_BASE_URL}/notebooks/${nb.id}`);
      setNotebooks(prev => prev.filter(n => n.id !== nb.id));
    } catch (error) {
      console.error('Failed to delete notebook:', error);
      setNotice('Não foi possível apagar o notebook.');
    }
  };

  const salvarNome = async (valor: string) => {
    if (!renomeando || salvandoNome) return;
    const alvo = renomeando;
    setSalvandoNome(true);
    try {
      if (alvo.tipo === 'notebook') {
        const res = await axios.patch<Notebook>(`${API_BASE_URL}/notebooks/${alvo.id}`, { nome: valor });
        setNotebooks(prev => prev.map(n => n.id === res.data.id ? { ...n, name: res.data.name, nome_provisorio: res.data.nome_provisorio } : n));
      } else {
        await axios.patch(`${API_BASE_URL}/notebooks/${alvo.id.split('/')[0]}/conversas/${alvo.id.split('/')[1]}`, { titulo: valor });
        await fetchConversas(alvo.id.split('/')[0]);
      }
      setRenomeando(null);
    } catch (error) {
      console.error('Failed to rename:', error);
      setRenomeando(null);
      setNotice(errorDetail(error, alvo.tipo === 'notebook' ? 'Não foi possível renomear o notebook.' : 'Não foi possível renomear a conversa.'));
    } finally {
      setSalvandoNome(false);
    }
  };

  const selecionarConversa = (cid: string) => {
    if (!activeId || busy || cid === conversaIdRef.current) return;
    definirConversa(cid);
    setMessages([]);
    setNotice(null);
    fetchMensagens(activeId, cid);
  };

  const novaConversa = async () => {
    if (!activeId || busy) return;
    const nbId = activeId;
    try {
      const res = await axios.post<{ id: string }>(`${API_BASE_URL}/notebooks/${nbId}/conversas`, {});
      if (activeIdRef.current !== nbId) return;
      definirConversa(res.data.id);
      setMessages([]);
      setNotice(null);
      await fetchConversas(nbId);
    } catch (error) {
      console.error('Failed to create conversa:', error);
      setNotice(errorDetail(error, 'Não foi possível criar a conversa.'));
    }
  };

  const excluirConversa = async () => {
    if (!activeId || !conversaId || busy) return;
    const nbId = activeId;
    const titulo = conversaAtual?.titulo ?? 'esta conversa';
    if (!window.confirm(`Excluir a conversa "${titulo}" e todas as suas mensagens?`)) return;
    try {
      await axios.delete(`${API_BASE_URL}/notebooks/${nbId}/conversas/${conversaId}`);
      const lista = await fetchConversas(nbId);
      if (activeIdRef.current !== nbId) return;
      if (lista && lista.length > 0) {
        definirConversa(lista[0].id);
        setMessages([]);
        fetchMensagens(nbId, lista[0].id);
      } else {
        definirConversa(null);
        setMessages([]);
      }
    } catch (error) {
      console.error('Failed to delete conversa:', error);
      setNotice(errorDetail(error, 'Não foi possível excluir a conversa.'));
    }
  };

  const limparConversa = async () => {
    if (!activeId || !conversaId || busy) return;
    if (!window.confirm('Apagar todas as mensagens desta conversa? A conversa continua existindo, vazia.')) return;
    try {
      await axios.delete(`${API_BASE_URL}/notebooks/${activeId}/conversas/${conversaId}/mensagens`);
      setMessages([]);
      fetchConversas(activeId);
      fetchOverview(activeId);
    } catch (error) {
      console.error('Failed to clear conversa:', error);
      setNotice('Não foi possível limpar a conversa.');
    }
  };

  const handleUpload = async (files: File[]) => {
    if (!activeNotebook || files.length === 0) return;
    const notebookId = activeNotebook.id;
    setIsUploading(true);
    setNotice(null);
    const falhas: string[] = [];
    for (const file of files) {
      const formData = new FormData();
      formData.append('file', file);
      try {
        const res = await axios.post<{ notebook?: Notebook | null }>(`${API_BASE_URL}/notebooks/${notebookId}/upload`, formData);
        const novo = res.data.notebook;
        if (novo) {
          setNotebooks(prev => prev.map(n => n.id === notebookId ? { ...n, name: novo.name, nome_provisorio: novo.nome_provisorio } : n));
        }
      } catch (error) {
        console.error('Upload failed:', error);
        falhas.push(errorDetail(error, `O envio de "${file.name}" falhou. Confira se o arquivo é PDF ou Markdown e tente de novo.`));
      }
    }
    if (falhas.length > 0) setNotice(falhas.join(' '));
    await fetchOverview(notebookId);
    setIsUploading(false);
  };

  const deleteFile = async (filename: string) => {
    if (!activeNotebook) return;
    if (!window.confirm(`Remover "${filename}" deste notebook?`)) return;
    try {
      await axios.delete(`${API_BASE_URL}/notebooks/${activeNotebook.id}/files/${encodeURIComponent(filename)}`);
      await fetchOverview(activeNotebook.id);
    } catch (error) {
      console.error('Delete file failed:', error);
      setNotice(`Não foi possível remover "${filename}".`);
    }
  };

  const toggleFonte = (nome: string) => {
    if (!activeNotebook) return;
    const next = desmarcados.includes(nome) ? desmarcados.filter(n => n !== nome) : [...desmarcados, nome];
    setDesmarcados(next);
    try {
      localStorage.setItem(chaveFontes(activeNotebook.id), JSON.stringify(next));
    } catch {
      // Sem armazenamento local: a seleção vale só nesta sessão.
    }
  };

  const stopQuery = () => abortRef.current?.abort();

  // Depois de enviar: adota a conversa criada pelo servidor (se não havia) e atualiza a lista e os títulos
  const aposEnvio = async (notebookId: string, novaConversaId?: string) => {
    if (activeIdRef.current !== notebookId) return;
    if (novaConversaId && !conversaIdRef.current) definirConversa(novaConversaId);
    const lista = await fetchConversas(notebookId);
    if (activeIdRef.current === notebookId && !conversaIdRef.current && lista && lista.length > 0) {
      definirConversa(lista[0].id);
    }
  };

  /** Envia a pergunta do campo ou, se informada, uma pergunta sugerida (um clique, sem digitar). */
  const enviarPergunta = async (sugerida?: string) => {
    const pergunta = (sugerida ?? input).trim();
    if (!pergunta || busy || !activeNotebook || semFonte) return;

    const notebookId = activeNotebook.id;
    const userMsg: Message = { role: 'user', content: pergunta };
    let msg: Message = { role: 'assistant', content: '', streaming: true, status: 'Buscando nas fontes...', model: selectedModel };
    let idDaConversa: string | undefined;
    setMessages(prev => [...prev, userMsg, msg]);
    if (!sugerida) setInput('');
    setIsQuerying(true);
    setNotice(null);

    const controller = new AbortController();
    abortRef.current = controller;
    // A mensagem em andamento é sempre a última; ignora se o usuário saiu do notebook
    const publicar = () => {
      if (activeIdRef.current === notebookId) setMessages(prev => [...prev.slice(0, -1), { ...msg }]);
    };

    try {
      const response = await fetch(`${API_BASE_URL}/query/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notebook_id: notebookId,
          conversa_id: conversaIdRef.current ?? undefined,
          question: userMsg.content,
          model: selectedModel,
          arquivos: arquivosParaEnvio,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const corpo = await response.json().catch(() => null);
        throw new Error(typeof corpo?.detail === 'string' ? corpo.detail : 'Não consegui obter uma resposta.');
      }
      await lerStreamNdjson(response, ev => {
        if (ev.tipo === 'status') {
          msg = { ...msg, status: ev.texto };
        } else if (ev.tipo === 'fontes') {
          msg = { ...msg, sources: ev.fontes, trechos: ev.trechos, encontrado: ev.encontrado, warning: ev.aviso };
          if (!ev.encontrado) msg.content = ev.texto ?? '';
        } else if (ev.tipo === 'token') {
          msg = { ...msg, content: msg.content + ev.texto };
        } else if (ev.tipo === 'fim') {
          if (ev.conversa_id) idDaConversa = ev.conversa_id;
          msg = { ...msg, encontrado: ev.encontrado };
          if (!ev.encontrado) msg = { ...msg, sources: [], trechos: [] };
        } else if (ev.tipo === 'erro') {
          throw new Error(ev.texto);
        }
        publicar();
      });
      msg = { ...msg, streaming: false };
    } catch (error) {
      if (controller.signal.aborted) {
        msg = { ...msg, streaming: false, interrompido: true };
      } else {
        console.error('Query failed:', error);
        const detalhe = error instanceof Error && error.message !== 'Failed to fetch' ? error.message : '';
        msg = {
          role: 'assistant',
          isError: true,
          content: detalhe || 'Não consegui obter uma resposta. Verifique se o Ollama está rodando e tente de novo.',
        };
      }
    } finally {
      publicar();
      abortRef.current = null;
      setIsQuerying(false);
    }
    await aposEnvio(notebookId, idDaConversa);
    fetchOverview(notebookId);
  };

  const runStudyMode = async (mode: StudyMode) => {
    if (!activeNotebook || busy) return;
    const tema = input.trim();
    if (mode === 'explicar' && !tema) {
      setNotice('Digite o tema no campo de pergunta e clique de novo em "Explicar um tema".');
      setFocarComposer(n => n + 1);
      if (!isDesktop) setRightSidebarOpen(false);
      return;
    }
    const notebookId = activeNotebook.id;
    setNotice(null);
    setLoadingMode(mode);
    const label = mode === 'explicar' ? `${MODE_LABELS[mode]}: ${tema}` : MODE_LABELS[mode];
    const userMsg: Message = { role: 'user', content: label };
    setMessages(prev => [...prev, userMsg]);
    if (mode === 'explicar') setInput('');
    if (!isDesktop) setRightSidebarOpen(false);

    try {
      const res = await axios.post<StudyResponse>(`${API_BASE_URL}/notebooks/${notebookId}/study`, {
        modo: mode,
        modelo: selectedModel || undefined,
        tema: mode === 'explicar' ? tema : undefined,
        arquivos: arquivosParaEnvio,
        conversa_id: conversaIdRef.current ?? undefined,
      });
      const assistantMsg: Message = {
        role: 'assistant',
        content: res.data.resposta,
        sources: res.data.fontes,
        trechos: res.data.trechos ?? [],
        encontrado: res.data.encontrado,
        model: selectedModel,
        cartoes: res.data.cartoes,
        questoes: res.data.questoes,
        warning: res.data.aviso,
        modo: mode,
        tema: mode === 'explicar' ? tema : undefined,
      };
      if (activeIdRef.current === notebookId) setMessages(prev => [...prev, assistantMsg]);
      await aposEnvio(notebookId, res.data.conversa_id);
      fetchOverview(notebookId);
    } catch (error) {
      console.error('Study mode failed:', error);
      if (activeIdRef.current === notebookId) {
        setMessages(prev => [...prev, {
          role: 'assistant',
          isError: true,
          content: errorDetail(error, 'Não consegui gerar este material. Verifique se o Ollama está rodando e tente de novo.'),
        }]);
      }
    } finally {
      setLoadingMode(null);
    }
  };

  const salvarSaida = async (msg: Message): Promise<boolean> => {
    if (!activeNotebook || !msg.modo) return false;
    const notebookId = activeNotebook.id;
    const base = msg.modo === 'explicar' && msg.tema ? msg.tema : activeNotebook.name;
    const titulo = `${TITULO_MODO[msg.modo]} — ${base}`.slice(0, 120);
    const cartoes = msg.modo === 'flashcards'
      ? (msg.cartoes && msg.cartoes.length > 0 ? msg.cartoes : parseFlashcards(msg.content))
      : [];
    try {
      const res = await axios.post<Saida>(`${API_BASE_URL}/notebooks/${notebookId}/saidas`, {
        modo: msg.modo,
        titulo,
        conteudo: msg.content,
        fontes: msg.sources ?? [],
        cartoes: cartoes.map(c => ({ frente: c.frente, verso: c.verso })),
      });
      if (activeIdRef.current === notebookId) {
        setSaidas(prev => [res.data, ...(prev ?? [])]);
        fetchPendentes(notebookId);
      }
      return true;
    } catch (error) {
      console.error('Failed to save output:', error);
      setNotice(errorDetail(error, 'Não foi possível salvar.'));
      return false;
    }
  };

  const excluirSaida = async (saida: Saida) => {
    if (!activeNotebook) return;
    if (!window.confirm(`Excluir "${saida.titulo}" dos salvos?`)) return;
    try {
      await axios.delete(`${API_BASE_URL}/notebooks/${activeNotebook.id}/saidas/${saida.id}`);
      setSaidas(prev => (prev ?? []).filter(s => s.id !== saida.id));
      fetchPendentes(activeNotebook.id);
    } catch (error) {
      console.error('Failed to delete output:', error);
      setNotice('Não foi possível excluir o item salvo.');
    }
  };

  const fecharRevisao = () => {
    setRevisao(null);
    if (activeId) fetchPendentes(activeId);
  };

  const dialogoNome = renomeando && (
    <RenameDialog
      key={renomeando.id}
      titulo={renomeando.tipo === 'notebook' ? 'Renomear notebook' : 'Renomear conversa'}
      rotulo={renomeando.tipo === 'notebook' ? 'Nome do notebook' : 'Título da conversa'}
      valorInicial={renomeando.valor}
      salvando={salvandoNome}
      onSalvar={salvarNome}
      onClose={() => !salvandoNome && setRenomeando(null)}
    />
  );

  if (tela === 'inicio') {
    return (
      <>
        <Inicio
          notebooks={notebooks}
          carregando={carregandoLista}
          notice={notice}
          isDarkMode={isDarkMode}
          onToggleTema={() => setIsDarkMode(!isDarkMode)}
          onCriar={createNotebook}
          onAbrir={abrirNotebook}
          onRenomear={(nb) => setRenomeando({ tipo: 'notebook', id: nb.id, valor: nb.name })}
          onExcluir={deleteNotebook}
        />
        {dialogoNome}
      </>
    );
  }

  const rotuloEstudio = qtdPendentes > 0 ? `Mostrar estúdio (${plural(qtdPendentes, 'cartão', 'cartões')} para revisar)` : 'Mostrar estúdio';
  const ultimaResposta = messages.map(m => m.role).lastIndexOf('assistant');
  const parcial = !semFonte && fontesAtivas < nomesArquivos.length;
  const abrirLateral = (lado: 'fontes' | 'estudio') => {
    if (lado === 'fontes') setLeftSidebarOpen(true);
    else setRightSidebarOpen(true);
    // Em telas estreitas as laterais são gavetas: só uma aberta por vez
    if (!isDesktop) (lado === 'fontes' ? setRightSidebarOpen : setLeftSidebarOpen)(false);
  };

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-white text-slate-900 transition-colors duration-200 dark:bg-slate-900 dark:text-slate-100">

      {/* Fundo escurecido atrás das gavetas em telas estreitas */}
      {!isDesktop && (leftSidebarOpen || rightSidebarOpen) && (
        <div
          aria-hidden="true"
          onClick={() => {
            setLeftSidebarOpen(false);
            setRightSidebarOpen(false);
          }}
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
        />
      )}

      {/* Lateral esquerda: notebook e fontes */}
      {leftSidebarOpen ? (
        <aside
          id="fontes-sidebar"
          aria-label="Fontes"
          style={isDesktop ? { width: leftWidth } : undefined}
          className="fixed inset-y-0 left-0 z-40 flex w-80 max-w-[85vw] flex-shrink-0 flex-col border-r border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800 lg:static lg:z-auto lg:max-w-none lg:dark:bg-slate-800/50"
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2.5">
            <button
              type="button"
              onClick={voltarInicio}
              title="Voltar para o início"
              className="flex h-10 min-w-0 items-center gap-2 rounded-lg px-2 hover:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:bg-slate-700 dark:focus-visible:ring-blue-400"
            >
              <BookOpen className="flex-shrink-0 text-blue-700 dark:text-blue-300" size={20} aria-hidden="true" />
              <span className="truncate text-lg font-bold tracking-tight">Estudo</span>
            </button>
            <IconButton onClick={() => setLeftSidebarOpen(false)} aria-label="Ocultar fontes" aria-expanded={true} aria-controls="fontes-sidebar">
              <PanelLeftClose size={19} aria-hidden="true" />
            </IconButton>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto px-4 pb-4 pt-2">
            {activeNotebook && (
              <div className="group">
                <div className="flex items-start gap-1">
                  <h1 className="min-w-0 flex-1 break-words text-lg font-bold leading-snug tracking-tight">{activeNotebook.name}</h1>
                  <IconButton
                    onClick={() => setRenomeando({ tipo: 'notebook', id: activeNotebook.id, valor: activeNotebook.name })}
                    aria-label={`Renomear notebook: ${activeNotebook.name}`}
                    className="revela-no-hover -mt-1.5"
                  >
                    <Pencil size={16} aria-hidden="true" />
                  </IconButton>
                </div>
                {overview && <TotalsLine totais={overview.totais} />}
              </div>
            )}

            <SourcesPanel
              files={overview?.arquivos ?? []}
              hasNotebook={!!activeNotebook && !!overview}
              isUploading={isUploading}
              onUpload={handleUpload}
              onDelete={deleteFile}
              desmarcados={desmarcados}
              onToggle={toggleFonte}
            />
          </div>
        </aside>
      ) : (
        /* Faixa recolhida: reabrir as fontes ou voltar ao início. No celular (<640px) a faixa some
           e o botão vai para o cabeçalho da conversa, porque cada pixel de largura conta. */
        <div data-regiao="faixa-fontes" className="hidden sm:flex w-14 flex-shrink-0 flex-col items-center gap-1 border-r border-slate-200 bg-slate-50 pt-2.5 dark:border-slate-700 dark:bg-slate-800/50">
          <IconButton onClick={() => abrirLateral('fontes')} aria-label="Mostrar fontes" aria-expanded={false} aria-controls="fontes-sidebar">
            <PanelLeftOpen size={19} aria-hidden="true" />
          </IconButton>
          <IconButton onClick={voltarInicio} aria-label="Voltar para o início">
            <Home size={18} aria-hidden="true" />
          </IconButton>
        </div>
      )}

      {isDesktop && leftSidebarOpen && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar painel de fontes"
          onPointerDown={(e) => startResize('left', e)}
          className="hidden w-1 flex-shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-blue-500/40 active:bg-blue-600 lg:block"
        />
      )}

      <main className="flex min-w-0 flex-1">
        {/* Centro: conversa */}
        <section aria-label="Conversa" className="relative flex min-w-0 flex-1 flex-col">
          <CabecalhoChat
            conversas={conversas}
            conversaId={conversaId}
            busy={busy}
            carregando={carregandoMsgs}
            temMensagens={messages.length > 0}
            isDarkMode={isDarkMode}
            onSelecionar={selecionarConversa}
            onNova={novaConversa}
            onRenomear={() => conversaAtual && setRenomeando({ tipo: 'conversa', id: `${activeId}/${conversaAtual.id}`, valor: conversaAtual.titulo })}
            onLimpar={limparConversa}
            onExcluir={excluirConversa}
            onModelo={() => setModeloAberto(true)}
            onTema={() => setIsDarkMode(!isDarkMode)}
            inicio={
              <IconButton onClick={() => abrirLateral('fontes')} aria-label="Mostrar fontes" aria-expanded={leftSidebarOpen} aria-controls="fontes-sidebar" className="sm:hidden">
                <PanelLeftOpen size={19} aria-hidden="true" />
              </IconButton>
            }
            fim={
              <IconButton onClick={() => abrirLateral('estudio')} aria-label={rotuloEstudio} aria-expanded={rightSidebarOpen} aria-controls="estudio-sidebar" className="relative sm:hidden">
                <PanelRightOpen size={19} aria-hidden="true" />
                <ContadorRevisao qtd={qtdPendentes} />
              </IconButton>
            }
          />

          <div ref={scrollRef} data-regiao="mensagens" className="flex-1 overflow-y-auto px-3 py-6 sm:px-6 sm:py-10 lg:px-8">
            <div className="mx-auto max-w-3xl space-y-8">
              {carregandoMsgs ? (
                <p role="status" className="py-16 text-center text-sm text-slate-700 dark:text-slate-300">Carregando mensagens...</p>
              ) : messages.length === 0 && !busy && (
                <ChatVazio
                  overview={overview}
                  isUploading={isUploading}
                  semFonteAtiva={semFonte && nomesArquivos.length > 0}
                  desabilitado={busy || !canStudy}
                  onUpload={handleUpload}
                  onPerguntar={enviarPergunta}
                  onRun={runStudyMode}
                />
              )}

              {messages.map((msg, idx) => (
                <ErrorBoundary key={idx} inline>
                  <MessageBubble msg={msg} onSalvar={salvarSaida} ultima={idx === ultimaResposta} />
                </ErrorBoundary>
              ))}

              {loadingMode && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-3 rounded-2xl border border-slate-300 bg-slate-50 px-6 py-4 dark:border-slate-700 dark:bg-slate-800" role="status">
                    <Loader2 className="animate-spin text-blue-700 dark:text-blue-300" size={18} aria-hidden="true" />
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">{`${MODE_LABELS[loadingMode]}...`}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <ComposerPergunta
            valor={input}
            onChange={setInput}
            onEnviar={() => enviarPergunta()}
            onParar={stopQuery}
            respondendo={isQuerying}
            busy={busy}
            desabilitado={!activeNotebook || semFonte}
            placeholder={!activeNotebook ? 'Abra um notebook para começar' : semFonte ? motivoSemFonte : 'Pergunte algo sobre suas fontes...'}
            dica={parcial ? `Usando ${fontesAtivas} de ${plural(nomesArquivos.length, 'arquivo', 'arquivos')}` : undefined}
            avisoModelo={selectedModel ? modelWarning(selectedModel) : null}
            notice={notice}
            focarToken={focarComposer}
          />
        </section>

        {isDesktop && rightSidebarOpen && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Redimensionar painel do estúdio"
            onPointerDown={(e) => startResize('right', e)}
            className="hidden w-1 flex-shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-blue-500/40 active:bg-blue-600 lg:block"
          />
        )}

        {/* Lateral direita: estúdio (criar material, revisar, salvos) */}
        {rightSidebarOpen ? (
          <aside
            id="estudio-sidebar"
            aria-label="Estúdio"
            style={isDesktop ? { width: rightWidth } : undefined}
            className="fixed inset-y-0 right-0 z-40 flex w-80 max-w-[85vw] flex-shrink-0 flex-col border-l border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900 lg:static lg:z-auto lg:max-w-none"
          >
            <div className="flex items-center justify-between px-4 py-2.5">
              <h2 className="text-base font-bold">Estúdio</h2>
              <IconButton onClick={() => setRightSidebarOpen(false)} aria-label="Ocultar estúdio" aria-expanded={true} aria-controls="estudio-sidebar">
                <PanelRightClose size={19} aria-hidden="true" />
              </IconButton>
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-4 pt-2">
              <StudioPanel
                temNotebook={!!activeNotebook}
                desabilitado={!canStudy}
                motivo={semFonte ? motivoSemFonte : undefined}
                loadingMode={loadingMode}
                onRun={runStudyMode}
                pendentes={pendentes}
                onRevisar={() => setRevisao(pendentes ?? [])}
                saidas={saidas}
                onAbrir={setSaidaAberta}
                onExcluir={excluirSaida}
              />
            </div>
          </aside>
        ) : (
          <div data-regiao="faixa-estudio" className="hidden sm:flex w-14 flex-shrink-0 flex-col items-center border-l border-slate-200 bg-slate-50 pt-2.5 dark:border-slate-800 dark:bg-slate-900">
            <IconButton onClick={() => abrirLateral('estudio')} aria-label={rotuloEstudio} aria-expanded={false} aria-controls="estudio-sidebar" className="relative">
              <PanelRightOpen size={19} aria-hidden="true" />
              <ContadorRevisao qtd={qtdPendentes} />
            </IconButton>
          </div>
        )}
      </main>

      {revisao && activeNotebook && (
        <ReviewSession apiBase={API_BASE_URL} notebookId={activeNotebook.id} cartoes={revisao} onClose={fecharRevisao} />
      )}
      {saidaAberta && <SavedViewer saida={saidaAberta} onClose={() => setSaidaAberta(null)} />}
      {modeloAberto && (
        <DialogoModelo modelos={availableModels} atual={selectedModel} onEscolher={setSelectedModel} onClose={() => setModeloAberto(false)} />
      )}
      {dialogoNome}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
