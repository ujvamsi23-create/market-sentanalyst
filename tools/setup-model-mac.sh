#!/bin/bash
set -euo pipefail

if [[ "$(uname -s)" != Darwin ]]; then
  echo 'This setup script requires macOS.' >&2
  exit 1
fi
export OLLAMA_NO_CLOUD=1
export OLLAMA_HOST=127.0.0.1:11434
script_dir="$(cd "$(dirname "$0")" && pwd -P)"
label=com.parallax.market-desk-model-setup
domain="gui/$(id -u)"
plist="$HOME/Library/LaunchAgents/$label.plist"
status_dir="$HOME/Library/Application Support/ParallaxMarketDesk/model-setup"
ready_file="$status_dir/qwen3.5-4b-ready"
log_dir="$HOME/Library/Logs/ParallaxMarketDesk"

if [[ "${1:-}" == --disable-retry ]]; then
  if [[ -f "$plist" ]]; then
    if launchctl print "$domain/$label" >/dev/null 2>&1; then launchctl bootout "$domain/$label"; fi
    rm -f "$plist"
  fi
  exit 0
fi
if [[ "${1:-}" == --enable-retry ]]; then
  mkdir -p "$(dirname "$plist")" "$log_dir"
  "${DESK_PYTHON:-python3}" - "$plist" "$label" "$script_dir/setup-model-mac.sh" "$log_dir/model-setup.log" <<'PY'
import os
import plistlib
import sys
import tempfile
from pathlib import Path

file, label, script, log = sys.argv[1:]
settings = dict(Label=label, ProgramArguments=['/bin/bash', script, '--retry'],
                WorkingDirectory=str(Path(script).parent), RunAtLoad=True,
                KeepAlive={'SuccessfulExit': False}, ThrottleInterval=900,
                StandardOutPath=log, StandardErrorPath=log)
if os.environ.get('OLLAMA_MODELS'):
    settings['EnvironmentVariables'] = {'OLLAMA_MODELS': os.path.abspath(os.environ['OLLAMA_MODELS'])}
temp = None
try:
    with tempfile.NamedTemporaryFile(dir=Path(file).parent, delete=False) as stream:
        temp = Path(stream.name)
        plistlib.dump(settings, stream)
    os.replace(temp, file)
finally:
    if temp is not None:
        temp.unlink(missing_ok=True)
PY
  /usr/bin/plutil -lint "$plist"
  if ! launchctl print "$domain/$label" >/dev/null 2>&1; then launchctl bootstrap "$domain" "$plist"; fi
  exit 0
fi

retry=false
if [[ "${1:-}" == --retry ]]; then
  retry=true
  export NONINTERACTIVE=1 HOMEBREW_NO_AUTO_UPDATE=1
  shift
fi
model="${1:-qwen3.5:4b}"
case "$model" in qwen3.5:0.8b|qwen3.5:2b|qwen3.5:4b|qwen3.5:9b) ;; *) echo 'Choose a supported local Qwen model.' >&2; exit 1 ;; esac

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
# A successful previous inference survives login. If Ollama has started, also
# check that the preset remains installed before accepting the saved result.
if $retry && [[ -f "$ready_file" ]] && command -v ollama >/dev/null; then
  if ollama_healthy && ollama show parallax-research >/dev/null 2>&1; then exit 0; fi
fi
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

if $retry && [[ -f "$ready_file" ]] && ollama show parallax-research >/dev/null 2>&1; then exit 0; fi
if ! $retry || ! ollama show "$model" >/dev/null 2>&1; then
  if $retry; then
    model_disk="${OLLAMA_MODELS:-$HOME}"
    while [[ ! -d "$model_disk" && "$model_disk" != . ]]; do model_disk="$(dirname "$model_disk")"; done
    free_kib="$(df -Pk "$model_disk" | awk 'NR==2 {print $4}')"
    if [[ ! "$free_kib" =~ ^[0-9]+$ || "$free_kib" -lt 8388608 ]]; then
      echo 'Local model setup needs 8 GiB of free disk space. The Desk data tools remain available.' >&2
      exit 1
    fi
  fi
  ollama pull "$model"
fi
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
if [[ "$target" == parallax-research ]]; then
  mkdir -p "$status_dir"
  touch "$ready_file"
fi
