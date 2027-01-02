#!/usr/bin/env bash
# Puts the built files into the release "karten": publish.sh <folder> <area>
#
# `gh release upload --clobber` deletes the old file before it sends the new
# one: when GitHub answered with an error in between, the release had no maps.
# So everything is uploaded under another name first, and only then swapped.
set -euo pipefail

out=$1
area=$2
here=$(dirname "$0")
repo=$GITHUB_REPOSITORY

# GitHub's API fails now and then for a moment; every step can be repeated
retry() {
  local try
  for try in 1 2 3 4 5; do
    "$@" && return
    echo "Try $try failed: $*" >&2
    [ "$try" = 5 ] || sleep $((try * ${RETRY_DELAY:-15}))
  done
  return 1
}

# Not "latest", and no version tag: this is no release of OpenAthlete
prepare() {
  gh release view karten > /dev/null 2>&1 || gh release create karten \
    --target "$GITHUB_SHA" --latest=false --prerelease --title 'Karten für die Watch-App' \
    --notes-file "$here/release.md" || return
  gh release edit karten --notes-file "$here/release.md"
}

asset_id() {
  jq -r --arg name "$2" '.assets[] | select(.name == $name) | .id' <<< "$1"
}

# No `set -e` inside a function that `retry` calls, hence the returns
swap() {
  local release new old
  release=$(gh api "repos/$repo/releases/tags/karten") || return
  new=$(asset_id "$release" "new-$1")
  old=$(asset_id "$release" "$1")
  if [ -z "$new" ]; then
    # Renamed by an earlier try whose answer got lost
    [ -n "$old" ]
    return
  fi
  if [ -n "$old" ]; then
    gh api -X DELETE "repos/$repo/releases/assets/$old" || return
  fi
  gh api -X PATCH "repos/$repo/releases/assets/$new" -f name="$1" --silent
}

retry prepare

# The list last: it names the size and checksum of the files
files=("$out"/*.pmtiles "$out/$area.json")
for file in "${files[@]}"; do
  new="$(dirname "$file")/new-$(basename "$file")"
  ln -f "$file" "$new"
  retry gh release upload karten --clobber "$new"
  rm "$new"
done
for file in "${files[@]}"; do
  retry swap "$(basename "$file")"
done
