#!/usr/bin/env bash
# npm run archive [-- --verify] [-- --out <dir>]
#
# A last-resort backup: a zip of everything needed to rebuild and deploy the
# app from scratch if GitHub and every other copy were gone. It holds the
# source (src/, including the processed Click-Kit WAVs the app ships), public/,
# the build and tool config, the lockfile, scripts/, and the docs' text
# (CLAUDE.md, README, BACKLOG, docs/*.md and the HTML/JSX prototypes).
#
# Left out on purpose: the raw DAW exports in samples-src/ (only
# `npm run samples` needs them, and its output is already in src/audio/samples)
# and the docs' images (screenshots, mockups, wireframes, font comparisons).
# node_modules, dist and anything else .gitignore'd are never included.
#
# Files come from git's view of the working tree -- tracked files plus new
# untracked ones that aren't ignored -- so uncommitted edits are included, and
# the zip's name says so ("-dirty"). No git history: the zip is a snapshot.
#
# --verify unzips the archive into a temp folder and runs `npm ci` and
# `npm run build` there, proving the zip alone builds (needs the network for
# npm). Archives go in archives/ (ignored by git) unless --out says otherwise.
set -euo pipefail

cd "$(dirname "$0")/.."
root=$(pwd)

verify=false
out_dir="$root/archives"
while [ $# -gt 0 ]; do
  case "$1" in
    --verify) verify=true ;;
    --out) out_dir="$2"; shift ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
  shift
done

# Paths (git pathspec globs) that are not needed to rebuild.
excludes=(
  ':(exclude)samples-src/**'
  ':(exclude,glob)docs/**/*.png'
  ':(exclude,glob)docs/**/*.jpg'
  ':(exclude,glob)docs/**/*.jpeg'
  ':(exclude,glob)docs/**/*.gif'
  ':(exclude,glob)docs/**/*.webp'
  ':(exclude,glob)docs/**/*.mov'
  ':(exclude,glob)docs/**/*.mp4'
)

commit=$(git rev-parse --short HEAD)
dirty=''
[ -n "$(git status --porcelain)" ] && dirty='-dirty'
stamp=$(date +%Y%m%d-%H%M)
name="easytiger-metronome-src-$stamp-$commit$dirty"

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/$name"

# -z: file names with spaces survive. A tracked file deleted in the working
# tree is skipped (it wouldn't be in a fresh checkout of these edits either).
count=0
while IFS= read -r -d '' f; do
  [ -f "$f" ] || continue
  mkdir -p "$stage/$name/$(dirname "$f")"
  cp -p "$f" "$stage/$name/$f"
  count=$((count + 1))
done < <(git ls-files -z --cached --others --exclude-standard -- . "${excludes[@]}")

cat > "$stage/$name/RESTORE.txt" <<EOF
EasyTiger Metronome (easytiger-metronome) -- source archive

Created:  $(date '+%Y-%m-%d %H:%M:%S %Z')
Commit:   $(git rev-parse HEAD)$( [ -n "$dirty" ] && echo ' + uncommitted changes' )
Branch:   $(git rev-parse --abbrev-ref HEAD)
Node:     $(node --version 2>/dev/null || echo unknown), npm $(npm --version 2>/dev/null || echo unknown)
Files:    $count

To rebuild:
  npm ci            # installs the exact versions in package-lock.json
  npm run build     # type-checks and builds into dist/
  npm run dev       # local dev server

To deploy: push this folder to a new git repo and import it in Vercel
(framework preset Vite, build command "npm run build", output "dist").

Not included: git history, node_modules, the raw sample exports in
samples-src/ (the processed WAVs the app plays are in src/audio/samples/),
and the images in docs/. CLAUDE.md and docs/ explain the architecture.
EOF

mkdir -p "$out_dir"
zip_path="$out_dir/$name.zip"
(cd "$stage" && zip -qr -X "$zip_path" "$name")
echo "Wrote $zip_path ($count files, $(du -h "$zip_path" | cut -f1 | tr -d ' '))"

if $verify; then
  check=$(mktemp -d)
  trap 'rm -rf "$stage" "$check"' EXIT
  echo "Verifying: npm ci && npm run build in a clean copy..."
  unzip -q "$zip_path" -d "$check"
  (cd "$check/$name" && npm ci --no-audit --no-fund --loglevel=error && npm run build > build.log 2>&1) \
    || { echo "VERIFY FAILED -- see $check/$name/build.log" >&2; trap - EXIT; exit 1; }
  echo "Verified: the archive builds on its own."
fi
