#!/usr/bin/env bash
set -Eeuo pipefail

BOT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
ENGINE_DIR="$BOT_ROOT/data/nexora/engine"
ENGINE_REPO="https://github.com/razzaqinspires/nexora-instagram-cli.git"
ENGINE_BRANCH="feature/watermark-space-grotesk-circle"
ENGINE_COMMIT="42a1f0751a79f9d760496ead4bde5432d1eb7642"
LEGACY_SESSION="$BOT_ROOT/data/nexora/auth_ig/instagrapi-settings.json"
ENGINE_SESSION="$ENGINE_DIR/auth_ig/instagrapi-settings.json"
PYTHON_CMD="${NEXORA_SETUP_PYTHON:-python3}"

printf '\n[NEXORA SETUP] Bot root: %s\n' "$BOT_ROOT"
printf '[NEXORA SETUP] Engine destination: %s\n' "$ENGINE_DIR"
mkdir -p "$(dirname "$ENGINE_DIR")"

if [[ -e "$ENGINE_DIR" ]]; then
  if [[ ! -e "$ENGINE_DIR/.git" ]]; then
    printf '[ERROR] %s sudah ada tetapi bukan repository Git. Folder tidak disentuh. Periksa/cadangkan manual sebelum melanjutkan.\n' "$ENGINE_DIR" >&2
    exit 1
  fi
  if [[ -n "$(git -C "$ENGINE_DIR" status --porcelain --untracked-files=no)" ]]; then
    printf '[ERROR] Engine memiliki perubahan tracked lokal. Setup dihentikan tanpa mengubahnya. Periksa: git -C "%s" status -sb\n' "$ENGINE_DIR" >&2
    exit 1
  fi
  printf '[GIT] Memeriksa repository engine yang sudah ada...\n'
else
  printf '[GIT] Meng-clone repository NEXORA...\n'
  git clone --no-checkout --single-branch --branch "$ENGINE_BRANCH" "$ENGINE_REPO" "$ENGINE_DIR"
fi

git -C "$ENGINE_DIR" fetch --depth 1 origin "$ENGINE_COMMIT"
git -C "$ENGINE_DIR" checkout --detach "$ENGINE_COMMIT"
ACTUAL_COMMIT="$(git -C "$ENGINE_DIR" rev-parse HEAD)"
if [[ "$ACTUAL_COMMIT" != "$ENGINE_COMMIT" ]]; then
  printf '[ERROR] Commit engine tidak cocok. Expected %s, got %s\n' "$ENGINE_COMMIT" "$ACTUAL_COMMIT" >&2
  exit 1
fi
printf '[GIT] Engine pinned: %s\n' "$ACTUAL_COMMIT"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  printf '[ERROR] Node.js dan npm wajib tersedia di Termux.\n' >&2
  exit 1
fi
printf '[NODE] '; node --version
printf '[NPM] '; npm --version
(
  cd "$ENGINE_DIR"
  npm ci --omit=dev --no-audit --no-fund
)

if ! command -v "$PYTHON_CMD" >/dev/null 2>&1; then
  printf '[ERROR] Python tidak ditemukan: %s. Atur NEXORA_SETUP_PYTHON ke Python 3.11+.\n' "$PYTHON_CMD" >&2
  exit 1
fi
PYTHON_VERSION="$("$PYTHON_CMD" -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
"$PYTHON_CMD" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)' || {
  printf '[ERROR] Python 3.11 atau lebih baru diperlukan; ditemukan %s.\n' "$PYTHON_VERSION" >&2
  exit 1
}
printf '[PYTHON] %s\n' "$PYTHON_VERSION"

if [[ ! -x "$ENGINE_DIR/.venv-nexora/bin/python" ]]; then
  "$PYTHON_CMD" -m venv "$ENGINE_DIR/.venv-nexora"
fi
"$ENGINE_DIR/.venv-nexora/bin/python" -m pip install --upgrade pip
"$ENGINE_DIR/.venv-nexora/bin/python" -m pip install -r "$ENGINE_DIR/python/requirements.txt"

mkdir -p "$ENGINE_DIR/auth_ig"
chmod 700 "$ENGINE_DIR/auth_ig" 2>/dev/null || true
if [[ -f "$LEGACY_SESSION" && ! -e "$ENGINE_SESSION" ]]; then
  cp -p "$LEGACY_SESSION" "$ENGINE_SESSION"
  printf '[SESSION] Session lama disalin ke engine; file sumber tetap dipertahankan.\n'
elif [[ -f "$ENGINE_SESSION" ]]; then
  printf '[SESSION] Session engine sudah ada; tidak ditimpa.\n'
else
  printf '[SESSION] Belum ada session. Salin secara manual ke: %s\n' "$ENGINE_SESSION"
fi
if [[ -f "$ENGINE_SESSION" ]]; then chmod 600 "$ENGINE_SESSION" 2>/dev/null || true; fi

printf '[CONFIG] Memastikan mode pencarian WhatsApp tidak mengunduh hasil...\n'
(
  cd "$ENGINE_DIR"
  NEXORA_PYTHON="$ENGINE_DIR/.venv-nexora/bin/python" node src/cli.js config set target.downloadSelectedResults false
)

printf '\n[OK] Engine NEXORA siap pada commit %s\n' "$ACTUAL_COMMIT"
printf '[SESSION PATH] %s\n' "$ENGINE_SESSION"
printf '[NEXT] Restart OCarliz, lalu uji .nexoraig doctor dan .nexoraig status.\n'
printf '[SAFETY] Bot memakai Autopilot DRY-RUN dan download --no-upload; publikasi live tidak dijalankan oleh setup.\n'
