#!/bin/bash
# company-industry-version-v1: scripts/prove-release-notes.js against made-up repositories (a main and an
# industry/manufacturing, cloned as origin). An industry branch takes <main version>-<trade>.<n>: the right trade,
# n from 1, moving forward, the main part not newer than main's; main never takes a suffix. Prints
# RELEASE_RULES_PROVE_OK=1.
set -u
JS="$(cd "$(dirname "$0")" && pwd)/prove-release-notes.js"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
cd "$T"
export GIT_AUTHOR_NAME=proof GIT_AUTHOR_EMAIL=proof@example.invalid GIT_COMMITTER_NAME=proof GIT_COMMITTER_EMAIL=proof@example.invalid
setv() {
  mkdir -p docs scripts; echo "$1" > VERSION; printf '# Changelog\n\n## %s\n\n- x\n' "$1" > CHANGELOG.md
  printf '**当前版本 / Version: %s**\n' "$1" > README.md; printf '**Version: %s**\n' "$1" > README.en.md
  printf '**当前版本：%s**（x）\n' "$1" > docs/BRIEF.zh.md; git add -A; git commit -qm "$1"
}
bad=0
run() {
  exp="$1"; shift
  out=$(env -u BASE_REF -u TDH_TARGET_BRANCH "$@" node scripts/prove-release-notes.js 2>&1 | tail -1)
  case "$out" in *RELEASE_NOTES_OK*) got=ok;; *) got=fail;; esac
  if [ "$got" != "$exp" ]; then echo "RELEASE_RULES_PROVE_FAIL expected $exp [$*] $out"; bad=1; fi
}
mkdir R && cd R && git init -q -b main && mkdir scripts && cp "$JS" scripts/ && setv 2026.12.02.3 \
  && git branch industry/manufacturing && setv 2026.12.02.6 && cd .. && git clone -q R W && cd W || exit 1
git checkout -q -b f1 origin/industry/manufacturing && git merge -q -X theirs --no-edit origin/main
setv 2026.12.02.6-manufacturing.1; run ok BASE_REF=industry/manufacturing          # main merged in: n from 1
setv 2026.12.02.6-wedding.1;       run fail BASE_REF=industry/manufacturing        # another branch's trade
setv 2026.12.02.6;                 run fail BASE_REF=industry/manufacturing        # no suffix
setv 2026.12.03-manufacturing.1;   run fail BASE_REF=industry/manufacturing        # a main version main never had
setv 2026.12.02.6-manufacturing.0; run fail BASE_REF=industry/manufacturing        # n from 1
setv 2026.12.02.6-manufacturing.2; git push -q origin HEAD:industry/manufacturing; git fetch -q origin
git checkout -q -b f2 origin/industry/manufacturing
setv 2026.12.02.6-manufacturing.1; run fail BASE_REF=industry/manufacturing        # backwards
setv 2026.12.02.6-manufacturing.3; run ok BASE_REF=industry/manufacturing          # the next one
git checkout -q -B industry/manufacturing origin/industry/manufacturing
run ok                                                                              # the industry branch itself
run fail TDH_TARGET_BRANCH=main
git checkout -q -b f3 origin/main
setv 2026.12.02.7-manufacturing.1; run fail BASE_REF=main                          # main: never a suffix
setv 2026.12.02.7;                 run ok BASE_REF=main
setv 2026.12.02.5;                 run fail BASE_REF=main
[ "$bad" = 0 ] || exit 1
echo "RELEASE_RULES_PROVE_OK=1"
