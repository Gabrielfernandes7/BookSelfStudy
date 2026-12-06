#!/usr/bin/env bash
# Remove o que foi instalado para rodar o BookSelfStudy localmente.
#
#   ./desinstalar.sh           remove ambientes e arquivos gerados (venv, node_modules, dist, caches)
#   ./desinstalar.sh --dados   também apaga seus notebooks, PDFs enviados e índices (IRREVERSÍVEL)
#
# Não remove programas do sistema (Ollama, Tesseract, Node, Python). Os comandos para isso
# são impressos no final.

set -euo pipefail
cd "$(dirname "$0")"

APAGAR_DADOS=false
[[ "${1:-}" == "--dados" ]] && APAGAR_DADOS=true

remover() {
  for alvo in "$@"; do
    if [[ -e "$alvo" ]]; then
      rm -rf "$alvo"
      echo "removido: $alvo"
    fi
  done
}

echo "== Ambientes e arquivos gerados =="
remover backend/venv frontend/node_modules frontend/dist
find backend -name "__pycache__" -type d -prune -exec rm -rf {} + 2>/dev/null || true
remover backend/.pytest_cache

if $APAGAR_DADOS; then
  echo "== Dados dos notebooks (--dados) =="
  remover backend/uploads backend/chroma_db backend/app/notebooks_metadata.json backend/chat_history.json
else
  echo "(dados preservados: uploads/, chroma_db/ e notebooks_metadata.json. Use --dados para apagá-los)"
fi

cat <<'EOF'

== Programas do sistema (não removidos automaticamente) ==
Se quiser remover também, rode:
  brew uninstall tesseract                      # OCR
  ollama rm gemma3:4b                           # um comando por modelo baixado (ver: ollama list)
  brew uninstall ollama                         # ou apague o app Ollama, se instalado pelo instalador
  # Node/nvm e Python do Homebrew: só remova se você não usa para mais nada.
EOF
