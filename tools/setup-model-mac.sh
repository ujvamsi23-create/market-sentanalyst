#!/bin/bash
set -euo pipefail

if [[ "$(uname -s)" != Darwin ]]; then
  echo 'This setup script requires macOS.' >&2
  exit 1
fi
export OLLAMA_NO_CLOUD=1
export OLLAMA_HOST=127.0.0.1:11434
model="${1:-qwen3.5:4b}"
case "$model" in qwen3.5:0.8b|qwen3.5:2b|qwen3.5:4b) ;; *) echo 'Choose a supported local Qwen model.' >&2; exit 1 ;; esac
script_dir="$(cd "$(dirname "$0")" && pwd)"

if ! command -v brew >/dev/null; then
  for brew_path in /opt/homebrew/bin/brew /usr/local/bin/brew; do
    if [[ -x "$brew_path" ]]; then eval "$("$brew_path" shellenv)"; break; fi
  done
fi
if ! command -v brew >/dev/null; then
  echo 'Install Homebrew or run the main Parallax installer first.' >&2
  exit 1
fi

ollama_healthy() { curl --noproxy '*' -fsS --max-time 2 http://127.0.0.1:11434/api/version >/dev/null 2>&1; }
existing_server=0
if ollama_healthy; then existing_server=1; fi
python="$(brew --prefix python@3.13)/bin/python3.13"
if [[ ! -x "$python" ]]; then brew install python@3.13; fi

config_changed="$("$python" - <<'PY'
import json
import os
import tempfile
from pathlib import Path

file = Path.home() / '.ollama' / 'server.json'
config = json.loads(file.read_text(encoding='utf-8-sig')) if file.exists() else {}
if not isinstance(config, dict):
    raise SystemExit('The existing Ollama server.json must be a JSON object.')
if config.get('disable_ollama_cloud') is True:
    print(0)
else:
    config['disable_ollama_cloud'] = True
    file.parent.mkdir(mode=0o700, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=file.parent, mode='w', encoding='utf-8', delete=False) as handle:
        temporary = Path(handle.name)
        json.dump(config, handle, indent=2)
    try:
        os.replace(temporary, file)
    finally:
        temporary.unlink(missing_ok=True)
    print(1)
PY
)"
launchctl setenv OLLAMA_NO_CLOUD 1

if ! command -v ollama >/dev/null; then brew install ollama; fi
if ! ollama_healthy; then
  if brew list --versions ollama >/dev/null; then
    brew services start ollama
  elif [[ -d /Applications/Ollama.app ]]; then
    open -a Ollama
  else
    echo 'Start the installed Ollama application and rerun this script.' >&2
    exit 1
  fi
fi
for ((attempt=0; attempt<30; attempt++)); do
  if ollama_healthy; then break; fi
  sleep 1
done
if ! ollama_healthy; then
  echo 'Ollama did not start on 127.0.0.1:11434.' >&2
  exit 1
fi
if [[ "$existing_server" == 1 && "$config_changed" == 1 ]]; then
  echo 'Restart the running Ollama application or Homebrew service to apply its new local-only setting.' >&2
fi

ollama pull "$model"
ollama show "$model"
if [[ "$model" == qwen3.5:4b ]]; then
  ollama create parallax-research -f "$script_dir/Parallax.Modelfile"
  ollama show parallax-research
fi
target="$model"
if [[ "$model" == qwen3.5:4b ]]; then target=parallax-research; fi
if ! command -v node >/dev/null; then export PATH="$(brew --prefix node@22)/bin:$PATH"; fi
if ! command -v node >/dev/null; then
  echo 'Node.js 22 or newer is required to verify the native Ollama runner.' >&2
  exit 1
fi
node "$script_dir/model-smoke.cjs" "$target"
