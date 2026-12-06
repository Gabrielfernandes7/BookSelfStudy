// Mesma heurística do backend (rag.model_warning): modelos de código/embedding ignoram as fontes.
const INADEQUADOS = ['code', 'coder', 'starcoder', 'embed', 'bge-', 'nomic'];

export function modelWarning(model: string): string | null {
  const nome = model.toLowerCase();
  if (!INADEQUADOS.some(h => nome.includes(h))) return null;
  return `"${model}" é um modelo de código ou embeddings e costuma ignorar as fontes. Para estudar seus documentos, escolha um modelo de texto (ex.: gemma3:4b).`;
}
