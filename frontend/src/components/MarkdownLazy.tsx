import { Component, lazy, Suspense, type ReactNode } from 'react';
import type { Trecho } from '../types';
import type { CitacaoNumerada } from '../lib/citations';

const CHAVE_RECARGA = 'bss-chunk-recarregado';

/**
 * Carrega o Markdown sob demanda. Se o chunk não existir mais (aba aberta antes de uma atualização
 * do app), recarrega a página uma única vez para pegar a versão nova.
 */
function importarMarkdown() {
  return import('./Markdown').then(
    (modulo) => {
      sessionStorage.removeItem(CHAVE_RECARGA);
      return modulo;
    },
    (erro: unknown) => {
      if (!sessionStorage.getItem(CHAVE_RECARGA)) {
        sessionStorage.setItem(CHAVE_RECARGA, '1');
        window.location.reload();
      }
      throw erro;
    },
  );
}

// KaTeX, remark/rehype e o realce de código ficam fora do chunk inicial.
const Markdown = lazy(importarMarkdown);

interface Props {
  texto: string;
  fontes: string[];
  trechos?: Trecho[];
  numeros?: CitacaoNumerada[];
}

/** Se a formatação falhar, mostra o texto puro da resposta (em vez de esconder a mensagem). */
class TextoSeFalhar extends Component<{ texto: string; children: ReactNode }, { falhou: boolean }> {
  state = { falhou: false };

  static getDerivedStateFromError() {
    return { falhou: true };
  }

  componentDidCatch(erro: Error) {
    console.error('Falha ao exibir a formatação da resposta:', erro);
  }

  render() {
    if (this.state.falhou) {
      return <p className="whitespace-pre-wrap break-words text-[15px] leading-7">{this.props.texto}</p>;
    }
    return this.props.children;
  }
}

export default function MarkdownLazy(props: Props) {
  return (
    <TextoSeFalhar texto={props.texto}>
      <Suspense fallback={<p className="whitespace-pre-wrap break-words text-[15px] leading-7">{props.texto}</p>}>
        <Markdown {...props} />
      </Suspense>
    </TextoSeFalhar>
  );
}
