import React, { useState, useRef, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  Upload, Send, BookOpen, Loader2, Moon, Sun,
  Trash2, Plus, BrainCircuit, X, MessageSquareX, AlertCircle, Square
} from 'lucide-react';
import type { Message, Notebook, Overview, StudyMode, StudyResponse } from './types';
import StudyModes from './components/StudyModes';
import FileList from './components/FileList';
import MessageBubble from './components/MessageBubble';
import ErrorBoundary from './components/ErrorBoundary';
import { modelWarning } from './lib/models';
import { lerStreamNdjson } from './lib/stream';
import { OverviewPanel, SuggestionList, TotalsLine } from './components/NotebookOverview';

const API_BASE_URL = 'http://localhost:8000';

const MODE_LABELS: Record<StudyMode, string> = {
  resumo: 'Gerar resumo',
  perguntas: 'Gerar perguntas de revisão',
  flashcards: 'Gerar flashcards',
  conceitos: 'Listar conceitos-chave',
  plano: 'Montar plano de estudo',
  explicar: 'Explicar',
};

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

function AppContent() {
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [activeNotebook, setActiveNotebook] = useState<Notebook | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isQuerying, setIsQuerying] = useState(false);
  const [loadingMode, setLoadingMode] = useState<StudyMode | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDarkMode, setIsDarkMode] = useState(() => localStorage.getItem('study_theme') === 'dark');
  const [showNewNotebookModal, setShowNewNotebookModal] = useState(false);
  const [newNotebookName, setNewNotebookName] = useState('');
  const [desmarcados, setDesmarcados] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeIdRef = useRef<string | null>(null);

  const busy = isQuerying || loadingMode !== null;
  const nomesArquivos = overview?.arquivos.map(f => f.nome) ?? [];
  const arquivosSelecionados = nomesArquivos.filter(n => !desmarcados.includes(n));
  const nenhumaFonte = nomesArquivos.length > 0 && arquivosSelecionados.length === 0;
  // Todas marcadas = sem filtro no servidor
  const arquivosParaEnvio = arquivosSelecionados.length < nomesArquivos.length ? arquivosSelecionados : undefined;
  const canStudy = !!activeNotebook && (overview?.totais.arquivos_prontos ?? 0) > 0 && !nenhumaFonte;
  const motivoSemFonte = 'Selecione ao menos uma fonte em "Usar nesta conversa" no painel de referências.';

  // Appearance
  useEffect(() => {
    localStorage.setItem('study_theme', isDarkMode ? 'dark' : 'light');
    document.documentElement.classList.toggle('dark', isDarkMode);
  }, [isDarkMode]);

  const fetchOverview = useCallback(async (id: string) => {
    try {
      const res = await axios.get<Overview>(`${API_BASE_URL}/notebooks/${id}/overview`);
      setOverview(res.data);
    } catch (error) {
      console.error('Failed to fetch overview:', error);
    }
  }, []);

  // Initial Data
  useEffect(() => {
    const load = async () => {
      try {
        const [nbs, models] = await Promise.all([
          axios.get<Notebook[]>(`${API_BASE_URL}/notebooks`),
          axios.get<string[]>(`${API_BASE_URL}/models`).catch(() => ({ data: ['gemma3:4b'] })),
        ]);
        setNotebooks(nbs.data);
        setAvailableModels(models.data);
        if (nbs.data.length > 0) setActiveNotebook(nbs.data[0]);
      } catch (error) {
        console.error('Failed to load initial data:', error);
        setNotice('Não foi possível conectar ao servidor. Verifique se o backend está rodando.');
      }
    };
    load();
  }, []);

  // Sync messages, model and overview when the active notebook changes
  useEffect(() => {
    setOverview(null);
    setNotice(null);
    abortRef.current?.abort();
    activeIdRef.current = activeNotebook?.id ?? null;
    setDesmarcados(activeNotebook ? lerDesmarcados(activeNotebook.id) : []);
    if (activeNotebook) {
      fetchOverview(activeNotebook.id);
      setMessages(activeNotebook.history || []);
    } else {
      setMessages([]);
    }
  }, [activeNotebook, fetchOverview]);

  useEffect(() => {
    if (!activeNotebook || availableModels.length === 0) return;
    setSelectedModel(
      activeNotebook.last_model && availableModels.includes(activeNotebook.last_model)
        ? activeNotebook.last_model
        : availableModels[0]
    );
  }, [activeNotebook, availableModels]);

  // Polling enquanto algum arquivo estiver sendo indexado
  const hasPending = overview?.arquivos.some(f => f.status === 'processing' || f.status === null) ?? false;
  useEffect(() => {
    if (!activeNotebook || !hasPending) return;
    const interval = setInterval(() => fetchOverview(activeNotebook.id), 3000);
    return () => clearInterval(interval);
  }, [activeNotebook, hasPending, fetchOverview]);

  // Scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isQuerying, loadingMode]);

  const createNotebook = async () => {
    if (!newNotebookName.trim()) return;
    try {
      const res = await axios.post(`${API_BASE_URL}/notebooks`, { name: newNotebookName });
      setNotebooks([...notebooks, res.data]);
      setActiveNotebook(res.data);
      setNewNotebookName('');
      setShowNewNotebookModal(false);
    } catch (error) {
      console.error('Failed to create notebook:', error);
      setNotice('Não foi possível criar o notebook. Tente novamente.');
    }
  };

  const deleteNotebook = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('Tem certeza que deseja apagar este notebook e todas as suas referências?')) return;
    try {
      await axios.delete(`${API_BASE_URL}/notebooks/${id}`);
      const updated = notebooks.filter(n => n.id !== id);
      setNotebooks(updated);
      if (activeNotebook?.id === id) {
        setActiveNotebook(updated.length > 0 ? updated[0] : null);
      }
    } catch (error) {
      console.error('Failed to delete notebook:', error);
      setNotice('Não foi possível apagar o notebook.');
    }
  };

  const clearNotebookHistory = async () => {
    if (!activeNotebook) return;
    if (!window.confirm('Limpar o histórico de conversas deste notebook?')) return;
    try {
      await axios.delete(`${API_BASE_URL}/notebooks/${activeNotebook.id}/history`);
      setMessages([]);
      setNotebooks(prev => prev.map(n => n.id === activeNotebook.id ? { ...n, history: [] } : n));
      fetchOverview(activeNotebook.id);
    } catch (error) {
      console.error('Failed to clear history:', error);
      setNotice('Não foi possível limpar o histórico.');
    }
  };

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!activeNotebook) return;
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setNotice(null);
    const formData = new FormData();
    formData.append('file', file);

    try {
      await axios.post(`${API_BASE_URL}/notebooks/${activeNotebook.id}/upload`, formData);
      await fetchOverview(activeNotebook.id);
    } catch (error) {
      console.error('Upload failed:', error);
      setNotice(errorDetail(error, 'O envio falhou. Confira se o arquivo é PDF ou Markdown e tente de novo.'));
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const deleteFile = async (filename: string) => {
    if (!activeNotebook) return;
    if (!window.confirm(`Apagar referência "${filename}"?`)) return;
    try {
      await axios.delete(`${API_BASE_URL}/notebooks/${activeNotebook.id}/files/${encodeURIComponent(filename)}`);
      await fetchOverview(activeNotebook.id);
    } catch (error) {
      console.error('Delete file failed:', error);
      setNotice(`Não foi possível excluir "${filename}".`);
    }
  };

  // Guarda a troca de mensagens no estado local do notebook
  const appendToHistory = (notebookId: string, userMsg: Message, assistantMsg: Message) => {
    setNotebooks(prev => prev.map(n =>
      n.id === notebookId ? { ...n, history: [...(n.history || []), userMsg, assistantMsg] } : n
    ));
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

  const handleQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || busy || !activeNotebook || nenhumaFonte) return;

    const notebookId = activeNotebook.id;
    const userMsg: Message = { role: 'user', content: input };
    let msg: Message = { role: 'assistant', content: '', streaming: true, status: 'Buscando nas fontes...', model: selectedModel };
    setMessages(prev => [...prev, userMsg, msg]);
    setInput('');
    setIsQuerying(true);
    setNotice(null);

    const controller = new AbortController();
    abortRef.current = controller;
    // A mensagem em andamento é sempre a última; ignora se o usuário trocou de notebook
    const publicar = () => {
      if (activeIdRef.current === notebookId) setMessages(prev => [...prev.slice(0, -1), { ...msg }]);
    };

    try {
      const response = await fetch(`${API_BASE_URL}/query/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notebook_id: notebookId, question: userMsg.content, model: selectedModel, arquivos: arquivosParaEnvio }),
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
    if (!msg.isError && msg.content) appendToHistory(notebookId, userMsg, msg);
    fetchOverview(notebookId);
  };

  const runStudyMode = async (mode: StudyMode) => {
    if (!activeNotebook || busy) return;
    const tema = input.trim();
    if (mode === 'explicar' && !tema) {
      setNotice('Digite o tema no campo de pergunta e clique em Explicar.');
      return;
    }
    setNotice(null);
    setLoadingMode(mode);
    const label = mode === 'explicar' ? `${MODE_LABELS[mode]}: ${tema}` : MODE_LABELS[mode];
    const userMsg: Message = { role: 'user', content: label };
    setMessages(prev => [...prev, userMsg]);
    if (mode === 'explicar') setInput('');

    try {
      const res = await axios.post<StudyResponse>(`${API_BASE_URL}/notebooks/${activeNotebook.id}/study`, {
        modo: mode,
        modelo: selectedModel || undefined,
        tema: mode === 'explicar' ? tema : undefined,
        arquivos: arquivosParaEnvio,
      });
      const assistantMsg: Message = {
        role: 'assistant',
        content: res.data.resposta,
        sources: res.data.fontes,
        trechos: res.data.trechos ?? [],
        encontrado: res.data.encontrado,
        model: selectedModel,
        cartoes: res.data.cartoes,
        warning: res.data.aviso,
      };
      setMessages(prev => [...prev, assistantMsg]);
      appendToHistory(activeNotebook.id, userMsg, assistantMsg);
      fetchOverview(activeNotebook.id);
    } catch (error) {
      console.error('Study mode failed:', error);
      setMessages(prev => [...prev, {
        role: 'assistant',
        isError: true,
        content: errorDetail(error, 'Não consegui gerar este material. Verifique se o Ollama está rodando e tente de novo.'),
      }]);
    } finally {
      setLoadingMode(null);
    }
  };

  return (
    <div className="flex h-screen w-full transition-colors duration-200 bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">

      {/* Sidebar: Notebooks */}
      <aside className="w-72 flex-shrink-0 border-r flex flex-col bg-slate-50 border-slate-200 dark:bg-slate-800/50 dark:border-slate-700">
        <div className="p-5 flex items-center justify-between border-b bg-white border-slate-200 dark:bg-slate-800 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <BookOpen className="text-blue-700 dark:text-blue-300" size={20} aria-hidden="true" />
            <h1 className="text-lg font-bold tracking-tight">Estudo</h1>
          </div>
          <button
            type="button"
            onClick={() => setIsDarkMode(!isDarkMode)}
            aria-label={isDarkMode ? 'Usar tema claro' : 'Usar tema escuro'}
            className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-slate-200 text-slate-700 dark:hover:bg-slate-700 dark:text-yellow-300"
          >
            {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          <div className="flex items-center justify-between mb-3 px-1">
            <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300">Notebooks</h2>
            <button
              type="button"
              onClick={() => setShowNewNotebookModal(true)}
              aria-label="Novo notebook"
              title="Novo notebook"
              className="flex h-9 w-9 items-center justify-center hover:bg-blue-100 dark:hover:bg-slate-700 text-blue-700 dark:text-blue-300 rounded-md transition-colors"
            >
              <Plus size={18} />
            </button>
          </div>

          {notebooks.map((nb) => {
            const active = activeNotebook?.id === nb.id;
            return (
              <div
                key={nb.id}
                className={`group flex items-center justify-between rounded-xl border transition-colors ${
                  active
                    ? 'bg-blue-700 border-blue-700 text-white'
                    : 'border-transparent hover:bg-slate-200/70 dark:hover:bg-slate-700/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveNotebook(nb)}
                  aria-current={active ? 'true' : undefined}
                  className="flex-1 min-w-0 flex items-center gap-3 p-3 text-left rounded-xl"
                >
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${active ? 'bg-white' : 'bg-blue-600 dark:bg-blue-300'}`} aria-hidden="true" />
                  <span className="text-sm font-semibold truncate">{nb.name}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => deleteNotebook(nb.id, e)}
                  aria-label={`Apagar notebook ${nb.name}`}
                  className={`flex h-9 w-9 flex-shrink-0 items-center justify-center mr-1 rounded opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity ${
                    active ? 'hover:bg-blue-800 text-white' : 'hover:bg-red-100 dark:hover:bg-red-950 text-red-700 dark:text-red-400'
                  }`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Area */}
      <main className="flex-1 flex min-w-0">

        {/* Chat Section */}
        <section className="flex-1 flex flex-col min-w-0 relative">
          <header className="flex items-center justify-between gap-4 px-8 py-3 border-b sticky top-0 z-20 bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-800">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-bold tracking-tight truncate">{activeNotebook?.name || 'Selecione um notebook'}</h2>
                {activeNotebook && selectedModel && (
                  <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <BrainCircuit size={12} aria-hidden="true" />
                    {selectedModel}
                  </div>
                )}
              </div>
              {overview && <TotalsLine totais={overview.totais} />}
            </div>

            <div className="flex items-center gap-3 flex-shrink-0">
              {activeNotebook && messages.length > 0 && (
                <button
                  type="button"
                  onClick={clearNotebookHistory}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950 transition-colors"
                  title="Limpar histórico"
                  aria-label="Limpar histórico"
                >
                  <MessageSquareX size={20} />
                </button>
              )}
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                aria-label="Modelo"
                className="min-h-9 text-sm font-semibold bg-white dark:bg-slate-900 border rounded-lg px-3 py-1.5 border-slate-400 hover:border-blue-600 dark:border-slate-600 dark:hover:border-blue-400"
              >
                {availableModels.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
          </header>

          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 md:px-8 py-10">
            <div className="max-w-3xl mx-auto space-y-8">
              {!activeNotebook ? (
                <div className="text-center py-32 space-y-4">
                  <h2 className="text-2xl font-bold">Crie um notebook para começar</h2>
                  <p className="text-slate-600 dark:text-slate-400 max-w-sm mx-auto">Separe seus estudos em notebooks, cada um com suas próprias referências.</p>
                  <button
                    type="button"
                    onClick={() => setShowNewNotebookModal(true)}
                    className="inline-flex min-h-9 items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800"
                  >
                    <Plus size={16} aria-hidden="true" /> Novo notebook
                  </button>
                </div>
              ) : messages.length === 0 && !busy && (
                <div className="max-w-xl mx-auto py-12 space-y-8">
                  <div className="space-y-2">
                    <h2 className="text-2xl font-bold">Pergunte sobre suas referências</h2>
                    <p className="text-slate-700 dark:text-slate-300">
                      As respostas citam arquivo e página; passe o mouse sobre uma citação para ver o trecho usado.
                    </p>
                  </div>
                  <section aria-labelledby="sugestoes-vazio" className="space-y-2">
                    <h3 id="sugestoes-vazio" className="text-base font-bold">Sugestões</h3>
                    <SuggestionList overview={overview} busy={busy || !canStudy} onRun={runStudyMode} variant="empty" />
                  </section>
                  <section aria-labelledby="modos-vazio" className="space-y-2">
                    <h3 id="modos-vazio" className="text-base font-bold">Modos de estudo</h3>
                    <StudyModes variant="list" disabled={!canStudy} disabledReason={nenhumaFonte ? motivoSemFonte : undefined} loadingMode={loadingMode} onRun={runStudyMode} />
                  </section>
                </div>
              )}

              {messages.map((msg, idx) => <ErrorBoundary key={idx} inline><MessageBubble msg={msg} /></ErrorBoundary>)}

              {loadingMode && (
                <div className="flex justify-start">
                  <div className="rounded-2xl px-6 py-4 flex items-center gap-3 border bg-slate-50 border-slate-300 dark:bg-slate-800 dark:border-slate-700" role="status">
                    <Loader2 className="animate-spin text-blue-700 dark:text-blue-300" size={18} aria-hidden="true" />
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                      {`${MODE_LABELS[loadingMode]}...`}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Study modes + input */}
          <div className="px-8 pb-8 pt-2">
            <div className="max-w-3xl mx-auto">
              {selectedModel && modelWarning(selectedModel) && (
                <p role="note" className="flex items-start gap-2 mb-3 px-3 py-2 rounded-lg text-sm bg-amber-50 text-amber-900 border border-amber-400 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-600">
                  <AlertCircle size={16} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
                  {modelWarning(selectedModel)}
                </p>
              )}
              {notice && (
                <p role="alert" className="flex items-start gap-2 mb-3 px-3 py-2 rounded-lg text-sm bg-red-50 text-red-900 border border-red-300 dark:bg-red-950 dark:text-red-200 dark:border-red-800">
                  <AlertCircle size={16} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
                  {notice}
                </p>
              )}
              {messages.length > 0 && (
                <StudyModes disabled={!canStudy} disabledReason={nenhumaFonte ? motivoSemFonte : undefined} loadingMode={loadingMode} onRun={runStudyMode} />
              )}
              {nenhumaFonte && (
                <p id="motivo-envio" className="flex items-start gap-2 mb-3 text-sm text-slate-800 dark:text-slate-200">
                  <AlertCircle size={16} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
                  {motivoSemFonte}
                </p>
              )}
              <form onSubmit={handleQuery} className="relative">
                <input
                  type="text"
                  disabled={!activeNotebook || busy || nenhumaFonte}
                  aria-label="Sua pergunta ou tema"
                  aria-describedby={nenhumaFonte ? 'motivo-envio' : undefined}
                  className="w-full border-2 rounded-2xl py-4 pl-6 pr-28 text-lg transition-colors bg-white border-slate-300 focus:border-blue-600 placeholder-slate-500 dark:bg-slate-800 dark:border-slate-600 dark:focus:border-blue-400 dark:placeholder-slate-400 disabled:opacity-60"
                  placeholder={!activeNotebook ? 'Crie um notebook para começar' : nenhumaFonte ? 'Selecione ao menos uma fonte para perguntar' : 'Pergunte algo ou digite um tema para explicar...'}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                />
                {isQuerying ? (
                  <button
                    type="button"
                    onClick={stopQuery}
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex h-10 items-center gap-2 px-3 bg-slate-800 text-white rounded-xl font-semibold text-sm hover:bg-slate-900 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-white transition-colors"
                  >
                    <Square size={14} fill="currentColor" aria-hidden="true" />
                    Parar
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={busy || !input.trim() || !activeNotebook || nenhumaFonte}
                    aria-label="Enviar pergunta"
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center bg-blue-700 text-white rounded-xl hover:bg-blue-800 disabled:opacity-40 disabled:hover:bg-blue-700 transition-colors"
                  >
                    <Send size={20} />
                  </button>
                )}
              </form>
            </div>
          </div>
        </section>

        {/* References panel */}
        <aside className="w-80 flex-shrink-0 border-l flex flex-col bg-slate-50 border-slate-200 dark:bg-slate-900 dark:border-slate-800">
          <div className="flex-1 overflow-y-auto p-4 space-y-6">
            {activeNotebook && (
              <OverviewPanel overview={overview} busy={busy || !canStudy} onRun={runStudyMode} />
            )}

            <section aria-labelledby="referencias" className="space-y-3">
              <h3 id="referencias" className="text-base font-bold">Referências</h3>
              <input type="file" ref={fileInputRef} onChange={handleUpload} className="hidden" accept=".pdf,.md" />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading || !activeNotebook}
                className="w-full min-h-9 py-3 border-2 border-dashed rounded-xl flex items-center justify-center gap-2 text-sm font-semibold transition-colors border-slate-400 hover:border-blue-600 hover:bg-white dark:border-slate-600 dark:hover:border-blue-400 dark:hover:bg-slate-800 disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:border-slate-400"
              >
                {isUploading ? <Loader2 className="animate-spin" size={16} aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}
                {isUploading ? 'Enviando...' : 'Enviar arquivo (PDF ou Markdown)'}
              </button>
              <FileList files={overview?.arquivos ?? []} hasNotebook={!!activeNotebook && !!overview} onDelete={deleteFile} desmarcados={desmarcados} onToggle={toggleFonte} />
            </section>
          </div>
        </aside>
      </main>

      {/* New Notebook Modal */}
      {showNewNotebookModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
          onKeyDown={(e) => e.key === 'Escape' && setShowNewNotebookModal(false)}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="novo-notebook" className="w-full max-w-md p-8 rounded-2xl shadow-2xl bg-white text-slate-900 dark:bg-slate-800 dark:text-white">
            <div className="flex items-center justify-between mb-6">
              <h2 id="novo-notebook" className="text-2xl font-bold">Novo notebook</h2>
              <button type="button" onClick={() => setShowNewNotebookModal(false)} aria-label="Fechar" className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
                <X size={20} />
              </button>
            </div>
            <div className="space-y-5">
              <div>
                <label htmlFor="nome-notebook" className="text-sm font-semibold block mb-2">Nome do notebook</label>
                <input
                  id="nome-notebook"
                  autoFocus
                  type="text"
                  value={newNotebookName}
                  onChange={(e) => setNewNotebookName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && createNotebook()}
                  placeholder="Ex: Física Quântica, Concurso BB..."
                  className="w-full px-4 py-3 rounded-xl border-2 transition-colors bg-slate-50 border-slate-300 focus:border-blue-600 placeholder-slate-500 dark:bg-slate-900 dark:border-slate-600 dark:focus:border-blue-400 dark:placeholder-slate-400"
                />
              </div>
              <button
                type="button"
                onClick={createNotebook}
                disabled={!newNotebookName.trim()}
                className="w-full py-3 bg-blue-700 text-white rounded-xl font-semibold hover:bg-blue-800 disabled:opacity-40 disabled:hover:bg-blue-700 transition-colors"
              >
                Criar notebook
              </button>
            </div>
          </div>
        </div>
      )}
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
