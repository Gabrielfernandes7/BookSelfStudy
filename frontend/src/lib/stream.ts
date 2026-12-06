import type { EventoStream } from '../types';

/** Lê uma resposta NDJSON e chama onEvento para cada linha. Termina quando o servidor fecha ou o sinal aborta. */
export async function lerStreamNdjson(
  response: Response,
  onEvento: (e: EventoStream) => void,
): Promise<void> {
  if (!response.body) throw new Error('Resposta sem corpo.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const emitir = (linha: string) => {
    if (!linha.trim()) return;
    try {
      onEvento(JSON.parse(linha) as EventoStream);
    } catch {
      // Linha incompleta ou inválida: ignora em vez de derrubar a resposta
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const linhas = buffer.split('\n');
    buffer = linhas.pop() ?? '';
    linhas.forEach(emitir);
  }
  emitir(buffer + decoder.decode());
}
