#!/usr/bin/env bash
# Push repository plugin AniWaves ke GitHub.
#
# Usage:
#   export GITHUB_TOKEN="ghp_xxx..."   # opsional, kalau belum login/git credential
#   ./push-to-github.sh https://github.com/USERNAME/REPO.git
#
# Kalau sudah login (gh auth / git credential), token tidak perlu di-set.

set -euo pipefail

REPO_URL="${1:?Usage: ./push-to-github.sh https://github.com/USERNAME/REPO.git}"

# Ambil USERNAME/REPO dari URL HTTPS atau SSH.
SLUG="$(printf '%s' "$REPO_URL" | sed -E 's#^(git@github.com:|https://github.com/)##; s#\.git$##; s#/$##')"
USER_NAME="${SLUG%%/*}"
REPO_NAME="${SLUG##*/}"

if [[ -z "$USER_NAME" || -z "$REPO_NAME" || "$USER_NAME" == "$SLUG" ]]; then
  echo "Gagal membaca USERNAME/REPO dari URL: $REPO_URL" >&2
  exit 1
fi

# Ganti placeholder di manifests dengan URL raw GitHub yang benar.
RAW_BASE="https://raw.githubusercontent.com/$USER_NAME/$REPO_NAME/main"
for f in repo.json package.json dist/plugins.json README.md; do
  [[ -f "$f" ]] || continue
  sed -i "s#USER_NAME/REPO_NAME#$USER_NAME/$REPO_NAME#g" "$f"
done

# Siapkan git & commit.
git init -q
git config user.name "${GIT_AUTHOR_NAME:-OpenCode}"
git config user.email "${GIT_AUTHOR_EMAIL:-opencode@localhost}"
git add -A
if ! git diff --cached --quiet; then
  git commit -q -m "Add AniWaves SkyStream plugin"
fi
git branch -M main

# Pakai token hanya untuk push, tidak disimpan di remote.
PUSH_URL="$REPO_URL"
if [[ -n "${GITHUB_TOKEN:-}" && "$REPO_URL" == https://github.com/* ]]; then
  PUSH_URL="https://x-access-token:${GITHUB_TOKEN}@github.com/${USER_NAME}/${REPO_NAME}.git"
fi
git remote remove origin 2>/dev/null || true
git remote add origin "$PUSH_URL"

echo "Push ke: https://github.com/$USER_NAME/$REPO_NAME (branch main)"
git push -u origin main

git remote set-url origin "$REPO_URL"

echo
echo "Selesai. URL repo.json untuk SkyStream:"
echo "$RAW_BASE/repo.json"
