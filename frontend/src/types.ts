export type StudyMode = 'resumo' | 'perguntas' | 'flashcards' | 'conceitos' | 'plano' | 'explicar' | 'quiz';

export interface Flashcard {
  frente: string;
  verso: string;
  facilidade?: number;
  intervalo_dias?: number;
  repeticoes?: number;
  proxima_revisao?: string;
}

export interface Questao {
  enunciado: string;
  alternativas: Record<string, string>;
  gabarito: string;
  explicacao: string;
}

export interface Saida {
  id: string;
  modo: StudyMode;
  titulo: string;
  conteudo: string;
  fontes: string[];
  cartoes: Flashcard[];
  criado_em: string;
}

export interface RevisaoPendente {
  saida_id: string;
  indice: number;
  frente: string;
  verso: string;
  titulo_da_saida: string;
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
  questoes?: Questao[];
  /** Modo de estudo que gerou a resposta; permite salvar no estúdio */
  modo?: StudyMode;
  tema?: string;
  isError?: boolean;
  warning?: string | null;
}

export interface Notebook {
  id: string;
  name: string;
  created_at: string;
  last_model: string;
  nome_provisorio?: boolean;
  conversas?: ConversaResumo[];
  saidas?: number | unknown[];
}

export interface ConversaResumo {
  id: string;
  titulo: string;
  total_mensagens: number;
  atualizada_em: string;
  criada_em?: string;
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
  questoes?: Questao[];
  aviso?: string | null;
  conversa_id?: string;
}

export type EventoStream =
  | { tipo: 'status'; texto: string }
  | { tipo: 'fontes'; fontes: string[]; trechos: Trecho[]; encontrado: boolean; texto?: string; aviso?: string | null }
  | { tipo: 'token'; texto: string }
  | { tipo: 'fim'; encontrado: boolean; conversa_id?: string }
  | { tipo: 'erro'; texto: string };
