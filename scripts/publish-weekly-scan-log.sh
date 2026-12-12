#!/usr/bin/env bash
# Commit only the generated receipt. Never publish the refreshed catalogue.
set -euo pipefail

receipt=${1:?Usage: publish-weekly-scan-log.sh /absolute/receipt.json}
if [[ ! -f "$receipt" ]]; then
  echo 'No preindex receipt; the scan did not produce a report.'
  exit 0
fi
if [[ "$receipt" != /* || ! ${GITHUB_RUN_ID:-} =~ ^[0-9]+$ || ! ${GITHUB_RUN_ATTEMPT:-} =~ ^[0-9]+$ ]]; then
  echo 'An absolute receipt path and GitHub run/attempt IDs are required.' >&2
  exit 2
fi

path="logs/weekly-scan-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}.json"
tmp=$(mktemp -d)
checkout="$tmp/develop"
cleanup() {
  if [[ -d "$checkout" ]]; then
    git worktree remove --force "$checkout"
  fi
  rmdir "$tmp"
}
trap cleanup EXIT

for attempt in 1 2 3; do
  git fetch --quiet --no-tags origin refs/heads/develop
  base=$(git rev-parse FETCH_HEAD)
  git worktree add --quiet --detach "$checkout" "$base"
  if [[ -e "$checkout/$path" ]]; then
    if cmp -s "$receipt" "$checkout/$path"; then
      echo "Confirmed existing $path on develop."
      exit 0
    fi
    echo "Different receipt already exists at $path; refusing to overwrite." >&2
    exit 1
  fi
  mkdir -p "$checkout/logs"
  cp -- "$receipt" "$checkout/$path"
  # The repository ignores logs/ by default; stage only this validated receipt.
  git -C "$checkout" add -f -- "$path"
  git -C "$checkout" -c user.name='github-actions[bot]' \
    -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit -m 'chore(logs): record weekly ASM scan'
  if git -C "$checkout" push origin HEAD:refs/heads/develop; then
    echo "Recorded $path on develop."
    exit 0
  fi
  git worktree remove --force "$checkout"
  latest=$(git ls-remote --exit-code origin refs/heads/develop)
  if [[ "${latest%%$'\t'*}" == "$base" ]]; then
    echo 'Log push was rejected without a concurrent branch update.' >&2
    exit 1
  fi
done
echo 'Develop kept moving; the scan receipt could not be written.' >&2
exit 1
