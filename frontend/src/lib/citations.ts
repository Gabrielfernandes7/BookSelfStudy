import type { Trecho } from '../types';

// Citação no formato [nome do arquivo, pág. N], com o nome que o modelo escreveu.
export const CITACAO = /\[([^[\]\n]{1,160}?),\s*p[áa]g\.?\s*(\d+)\]/gi;

export interface ParFonte {
  arquivo: string;
  pagina: number;
}

/** Pares arquivo+página realmente recuperados: dos trechos, ou das strings "arquivo (pág. N)" (histórico antigo). */
export function paresDeFontes(fontes: string[], trechos?: Trecho[]): ParFonte[] {
  if (trechos && trechos.length > 0) return trechos.map(t => ({ arquivo: t.arquivo, pagina: t.pagina }));
  return fontes
    .map(f => f.match(/^(.*) \(pág\. (\d+)\)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map(m => ({ arquivo: m[1], pagina: Number(m[2]) }));
}

/**
 * Corrige o nome citado: se o modelo escreveu um nome genérico (ex.: "arquivo") ou um nome que
 * não existe nas fontes, usa o arquivo real que tem aquela página.
 */
export function corrigirArquivo(nomeEscrito: string, pagina: number, pares: ParFonte[]): string {
  const nome = nomeEscrito.trim();
  const arquivos = [...new Set(pares.map(p => p.arquivo))];
  if (arquivos.includes(nome)) return nome;
  const porPagina = pares.find(p => p.pagina === pagina);
  if (porPagina) return porPagina.arquivo;
  if (arquivos.length === 1) return arquivos[0];
  return nome;
}

export const chaveCitacao = (arquivo: string, pagina: number) => `${arquivo}|${pagina}`;

export interface CitacaoNumerada extends ParFonte {
  numero: number;
}

/**
 * Numera as citações pela ordem em que aparecem no texto (estilo Perplexity: 1, 2, 3...).
 * A mesma página citada duas vezes recebe o mesmo número. O chip no texto e o rodapé
 * "Fontes (n)" usam esta lista, então os números sempre batem.
 */
export function numerarCitacoes(texto: string, pares: ParFonte[]): CitacaoNumerada[] {
  const vistas = new Map<string, CitacaoNumerada>();
  for (const m of texto.matchAll(new RegExp(CITACAO.source, 'gi'))) {
    const pagina = Number(m[2]);
    const arquivo = corrigirArquivo(m[1], pagina, pares);
    const chave = chaveCitacao(arquivo, pagina);
    if (!vistas.has(chave)) vistas.set(chave, { arquivo, pagina, numero: vistas.size + 1 });
  }
  return [...vistas.values()];
}

export function trechosDaCitacao(trechos: Trecho[], arquivo: string, pagina: number): Trecho[] {
  return trechos.filter(t => t.arquivo === arquivo && t.pagina === pagina);
}

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: unknown;
}

const IGNORAR = new Set(['code', 'inlineCode', 'link', 'linkReference']);

function citacaoNode(arquivo: string, pagina: number): MdNode {
  return {
    type: 'citacao',
    data: { hName: 'citacao', hProperties: { arquivo, pagina: String(pagina) } },
  };
}

/** Plugin remark: troca cada [arquivo, pág. N] por um nó <citacao> (renderizado como chip). */
export function remarkCitacoes(pares: ParFonte[]) {
  const visitar = (node: MdNode) => {
    if (!node.children || IGNORAR.has(node.type)) return;
    const saida: MdNode[] = [];
    for (const filho of node.children) {
      if (filho.type !== 'text' || !filho.value) {
        visitar(filho);
        saida.push(filho);
        continue;
      }
      const valor = filho.value;
      let cursor = 0;
      for (const m of valor.matchAll(new RegExp(CITACAO.source, 'gi'))) {
        const inicio = m.index ?? 0;
        if (inicio > cursor) saida.push({ type: 'text', value: valor.slice(cursor, inicio) });
        const pagina = Number(m[2]);
        saida.push(citacaoNode(corrigirArquivo(m[1], pagina, pares), pagina));
        cursor = inicio + m[0].length;
      }
      if (cursor === 0) saida.push(filho);
      else if (cursor < valor.length) saida.push({ type: 'text', value: valor.slice(cursor) });
    }
    node.children = saida;
  };
  return () => (tree: MdNode) => visitar(tree);
}
