import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RotateCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  /** Fallback compacto (ex.: dentro de uma mensagem). Sem ele, mostra a tela de erro com botão de recarregar. */
  inline?: boolean;
}

export default class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erro de renderização:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.inline) {
      return (
        <p role="alert" className="text-sm text-red-800 dark:text-red-300">
          Não foi possível exibir esta mensagem.
        </p>
      );
    }
    return (
      <div role="alert" className="flex h-screen w-full flex-col items-center justify-center gap-4 bg-white p-8 text-center text-slate-900 dark:bg-slate-900 dark:text-slate-100">
        <AlertCircle size={32} className="text-red-700 dark:text-red-400" aria-hidden="true" />
        <h1 className="text-xl font-bold">Algo deu errado ao exibir a tela</h1>
        <p className="max-w-md text-sm text-slate-600 dark:text-slate-400">{this.state.error.message}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800"
        >
          <RotateCw size={16} aria-hidden="true" /> Recarregar
        </button>
      </div>
    );
  }
}
