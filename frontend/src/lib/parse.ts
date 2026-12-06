import type { Flashcard } from '../types';

export interface QAPair {
  pergunta: string;
  resposta: string;
}

/** Separa "Pergunta N: ... Resposta: ..." em pares. Devolve null se o formato não for reconhecido. */
export function parseQuestions(text: string): QAPair[] | null {
  if (!/pergunta/i.test(text)) return null;
  // Sequências enormes de quebras de linha (saída degenerada do modelo) deixariam a regex quadrática
  text = text.replace(/\n{3,}/g, '\n\n').replace(/[ \t]{20,}/g, ' ');
  const blocks = text.split(/(?:^|\n)[\s>*#-]*\**Pergunta\s*\d*\**\s*[:.)-]\s*\**/i).slice(1);
  const pairs: QAPair[] = [];
  for (const block of blocks) {
    const [pergunta, ...rest] = block.split(/\n[\s>*#-]*\**Resposta\**\s*:\s*\**/i);
    const resposta = rest.join('\n').trim();
    if (pergunta.trim() && resposta) pairs.push({ pergunta: pergunta.trim(), resposta });
  }
  return pairs.length > 0 ? pairs : null;
}

/** Mesmo formato do parser do servidor; usado ao reabrir mensagens do histórico. */
export function parseFlashcards(text: string): Flashcard[] {
  const cards: Flashcard[] = [];
  let current: Partial<Flashcard> = {};
  let field: 'frente' | 'verso' | null = null;
  const close = () => {
    if (current.frente?.trim() && current.verso?.trim()) {
      cards.push({ frente: current.frente.trim(), verso: current.verso.trim() });
    }
  };
  for (const line of text.split('\n')) {
    const m = line.match(/^[\s>*_#\-\d.)]*(frente|verso)\s*\**\s*:\s*\**\s*(.*)$/i);
    if (m) {
      const name = m[1].toLowerCase() as 'frente' | 'verso';
      const value = m[2].trim().replace(/^\*+|\*+$/g, '').trim();
      if (name === 'frente') {
        close();
        current = { frente: value };
      } else if (current.frente !== undefined) {
        current.verso = value;
      } else {
        continue;
      }
      field = name;
    } else if (field && line.trim()) {
      current[field] = `${current[field] ?? ''}\n${line.trim()}`.trim();
    }
  }
  close();
  return cards;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
}

export function plural(n: number, singular: string, pluralForm: string): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

export function dataCurta(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR');
}
