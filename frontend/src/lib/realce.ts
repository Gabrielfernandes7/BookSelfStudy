import { createLowlight } from 'lowlight';
import python from 'highlight.js/lib/languages/python';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import sql from 'highlight.js/lib/languages/sql';
import plaintext from 'highlight.js/lib/languages/plaintext';

// Só as linguagens usadas nas respostas: o conjunto "common" completo pesa centenas de kB.
const lowlight = createLowlight({ python, javascript, typescript, bash, json, sql, plaintext });
lowlight.registerAlias({ python: ['py'], javascript: ['js', 'jsx'], typescript: ['ts', 'tsx'], bash: ['sh', 'shell', 'zsh'], plaintext: ['text', 'txt'] });

interface NoDoc {
  type: string;
  tagName?: string;
  value?: string;
  properties?: { className?: unknown[] };
  children?: NoDoc[];
}

function texto(no: NoDoc): string {
  if (no.type === 'text') return no.value ?? '';
  return (no.children ?? []).map(texto).join('');
}

function realcar(no: NoDoc) {
  for (const filho of no.children ?? []) {
    if (filho.type === 'element' && filho.tagName === 'pre') {
      const code = filho.children?.find(c => c.type === 'element' && c.tagName === 'code');
      if (code) {
        const classes = (code.properties?.className ?? []).map(String);
        const lang = classes.find(c => c.startsWith('language-'))?.slice(9);
        code.properties = { ...code.properties, className: [...classes, 'hljs'] };
        if (lang && lowlight.registered(lang)) {
          try {
            code.children = lowlight.highlight(lang, texto(code)).children as unknown as NoDoc[];
          } catch {
            // Mantém o texto sem realce.
          }
        }
      }
    } else {
      realcar(filho);
    }
  }
}

/** Plugin rehype mínimo: realça blocos de código com as linguagens registradas acima. */
export function rehypeRealce() {
  return (arvore: NoDoc) => realcar(arvore);
}
