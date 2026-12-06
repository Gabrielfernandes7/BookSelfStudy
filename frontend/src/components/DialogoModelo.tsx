import Dialog from './Dialog';
import Button from './ui/Button';
import Select from './ui/Select';
import { modelWarning } from '../lib/models';

interface Props {
  modelos: string[];
  atual: string;
  onEscolher: (modelo: string) => void;
  onClose: () => void;
}

/** Escolha do modelo do Ollama. Fica fora do cabeçalho porque se muda raramente. */
export default function DialogoModelo({ modelos, atual, onEscolher, onClose }: Props) {
  const aviso = modelWarning(atual);
  return (
    <Dialog titulo="Modelo de IA" onClose={onClose}>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="modelo-campo" className="text-sm font-semibold">Modelo usado nas respostas deste notebook</label>
          <Select id="modelo-campo" value={atual} onChange={(e) => onEscolher(e.target.value)}>
            {modelos.map(m => <option key={m} value={m}>{m}</option>)}
          </Select>
          <p className="text-sm text-slate-700 dark:text-slate-300">
            {aviso ?? 'Modelos maiores costumam responder melhor, porém mais devagar.'}
          </p>
        </div>
        <div className="flex justify-end">
          <Button onClick={onClose}>Pronto</Button>
        </div>
      </div>
    </Dialog>
  );
}
