export type StudyMode = 'resumo' | 'perguntas' | 'flashcards' | 'conceitos' | 'plano' | 'explicar';

export interface Flashcard {
  frente: string;
  verso: string;
}

export interface Trecho {
  id: string;
  arquivo: string;
  pagina: number;
  texto: string;
}

export interface Message {
  role: 'user' | 'assistant';
  content: string;
  sources?: string[];
  /** Trechos recuperados para esta resposta; ausente em mensagens antigas do histórico */
  trechos?: Trecho[];
  /** false quando nada nas fontes sustentou a resposta */
  encontrado?: boolean;
  /** Resposta em andamento (streaming) */
  streaming?: boolean;
  status?: string;
  interrompido?: boolean;
  model?: string;
  cartoes?: Flashcard[];
  isError?: boolean;
  warning?: string | null;
}

export interface Notebook {
  id: string;
  name: string;
  created_at: string;
  last_model: string;
  history?: Message[];
}

export interface FileInfo {
  nome: string;
  status: 'processing' | 'ready' | 'error' | null;
  tamanho_bytes: number;
  paginas: number;
  trechos: number;
  modificado_em: string;
}

export interface Totals {
  arquivos: number;
  arquivos_prontos: number;
  trechos_indexados: number;
  paginas: number;
  perguntas_feitas: number;
}

export interface Suggestion {
  texto: string;
  modo: StudyMode | null;
}

export interface Overview {
  notebook: { id: string; name: string; created_at: string; last_model: string };
  totais: Totals;
  arquivos: FileInfo[];
  sugestoes: Suggestion[];
}

export interface StudyResponse {
  modo: StudyMode;
  resposta: string;
  fontes: string[];
  trechos?: Trecho[];
  encontrado?: boolean;
  cartoes?: Flashcard[];
  aviso?: string | null;
}

export type EventoStream =
  | { tipo: 'status'; texto: string }
  | { tipo: 'fontes'; fontes: string[]; trechos: Trecho[]; encontrado: boolean; texto?: string; aviso?: string | null }
  | { tipo: 'token'; texto: string }
  | { tipo: 'fim'; encontrado: boolean }
  | { tipo: 'erro'; texto: string };
