#!/bin/bash
set -euo pipefail

if [[ "$(uname -s)" != Darwin ]]; then
  echo 'This installer requires macOS.' >&2
  exit 1
fi

repository='https://github.com/ujvamsi23-create/market-sentanalyst.git'
destination="${PARALLAX_INSTALL_DIR:-$HOME/Applications/ParallaxMarketDesk}"
if [[ $# -gt 1 || ( $# -eq 1 && "$1" != --data-only && "$1" != --local-model ) ]]; then
  echo 'Usage: /bin/bash install-mac.sh [--data-only]' >&2
  exit 1
fi
case "$(uname -m)" in
  arm64) brew=/opt/homebrew/bin/brew ;;
  x86_64)
    if [[ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" == 1 ]]; then
      exec arch -arm64 /bin/bash "$0" "$@"
    fi
    brew=/usr/local/bin/brew ;;
  *) echo 'This Mac architecture is unsupported.' >&2; exit 1 ;;
esac

if [[ ! -x "$brew" ]]; then
  echo 'Installing Homebrew. macOS may request approval for Homebrew or Xcode Command Line Tools.'
  brew_installer="$(mktemp -t parallax-homebrew)"
  trap 'rm -f "$brew_installer"' EXIT
  curl -fsSLo "$brew_installer" https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh
  /bin/bash "$brew_installer"
fi
eval "$("$brew" shellenv)"
for formula in git node@22 python@3.13; do
  if ! "$brew" list --versions "$formula" >/dev/null; then "$brew" install "$formula"; fi
done
export PATH="$("$brew" --prefix node@22)/bin:$("$brew" --prefix python@3.13)/bin:$PATH"
export DESK_PYTHON="$("$brew" --prefix python@3.13)/bin/python3.13"
export GIT_TERMINAL_PROMPT=0

if [[ -d "$destination/.git" ]]; then
  if [[ "$(git -C "$destination" remote get-url origin)" != "$repository" ]]; then
    echo 'The destination contains a checkout with an unexpected origin.' >&2
    exit 1
  fi
  if [[ -z "$(git -C "$destination" status --porcelain)" && "$(git -C "$destination" branch --show-current)" == main ]]; then
    if ! git -C "$destination" pull --ff-only origin main; then
      echo 'Using the existing checkout. The remote could not be updated.' >&2
    fi
  else
    echo 'Using the existing checkout with its local branch and edits.'
  fi
elif [[ -e "$destination" ]]; then
  echo 'Choose an unused PARALLAX_INSTALL_DIR. The destination already exists.' >&2
  exit 1
else
  mkdir -p "$(dirname "$destination")"
  git clone --branch main "$repository" "$destination"
fi

cd "$destination"
node tools/startup.cjs install
node tools/startup.cjs start
opening_url="$(node tools/startup.cjs url)"
printf 'Open %s once the gateway starts.\n' "$opening_url"
printf 'Check progress with: node tools/startup.cjs status\n'
if [[ "${1:-}" != --data-only ]]; then
  model_disk="${OLLAMA_MODELS:-$HOME}"
  while [[ ! -d "$model_disk" && "$model_disk" != . ]]; do model_disk="$(dirname "$model_disk")"; done
  free_kib="$(df -Pk "$model_disk" | awk 'NR==2 {print $4}')"
  if [[ "$free_kib" =~ ^[0-9]+$ ]] && [[ "$free_kib" -ge 8388608 ]]; then
    if ! /bin/bash tools/setup-model-mac.sh; then
      echo 'Data tools remain available. Rerun /bin/bash tools/setup-model-mac.sh to finish the optional model setup.' >&2
    fi
  else
    echo 'Data tools are ready. The local model needs at least 8 GiB of free disk space for setup.' >&2
  fi
fi
