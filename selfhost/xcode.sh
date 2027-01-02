#!/bin/bash
# Brings the iPhone app and the watch app inside it up to date for Xcode and
# opens the workspace. After a `git pull`, on the Mac:
#
#   selfhost/xcode.sh
#
# Needs nothing installed but Xcode and CocoaPods: a terminal without the
# right Node.js gets its own copy in ~/.cache/openathlete, outside the system.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
tools="$HOME/.cache/openathlete"
log="${TMPDIR:-/tmp}/openathlete-xcode.log"

step() { printf '\n==> %s\n' "$1"; }
stop() { printf '\nFEHLER: %s\n' "$1"; exit 1; }

use_node() {
  local version name os arch
  version="$(tr -d '[:space:]' < "$root/.nvmrc")"
  if [ "$(node --version 2>/dev/null | cut -d. -f1)" = "${version%%.*}" ]; then return; fi

  os="$(uname -s | tr '[:upper:]' '[:lower:]')"
  arch="$(uname -m)"
  if [ "$arch" = x86_64 ]; then arch=x64; fi
  name="node-$version-$os-$arch"
  if [ ! -x "$tools/$name/bin/node" ]; then
    step "Node.js $version laden (einmalig)"
    local tmp expected actual
    mkdir -p "$tools"
    tmp="$(mktemp -d "$tools/download.XXXXXX")"
    curl -fsSL "https://nodejs.org/dist/$version/$name.tar.gz" -o "$tmp/node.tar.gz"
    expected="$(curl -fsSL "https://nodejs.org/dist/$version/SHASUMS256.txt" | awk -v f="$name.tar.gz" '$2 == f { print $1 }')"
    actual="$(shasum -a 256 "$tmp/node.tar.gz" | cut -d' ' -f1)"
    if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
      stop "Node.js wurde nicht richtig geladen. Bitte noch einmal starten."
    fi
    tar -xzf "$tmp/node.tar.gz" -C "$tmp"
    mv "$tmp/$name" "$tools/$name"
    rm -r "$tmp"
  fi
  export PATH="$tools/$name/bin:$PATH"
}

use_pnpm() {
  local version
  version="$(node -p "require('$root/package.json').packageManager.split('@')[1].split('+')[0]")"
  if [ "$(pnpm --version 2>/dev/null)" = "$version" ]; then return; fi
  if [ ! -x "$tools/pnpm-$version/bin/pnpm" ]; then
    step "pnpm $version laden (einmalig)"
    npm install --global --silent --prefix "$tools/pnpm-$version" "pnpm@$version"
  fi
  export PATH="$tools/pnpm-$version/bin:$PATH"
}

main() {
  # Where Homebrew puts its programs, missing in some terminals
  export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
  # CocoaPods fails on the umlauts of the watch project without it
  export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
  cd "$root"

  step "Watch-App auf die iPhone-App abstimmen"
  apps/watch/match-iphone-app.sh

  # Without its address the app would talk to the hosted OpenAthlete
  local address
  address="$(cat apps/web/.env apps/web/.env.local apps/web/.env.production \
    apps/web/.env.production.local 2>/dev/null | grep '^VITE_API_BASE_URL=.' | grep -v localhost || true)"
  if [ -z "$address" ]; then
    stop "In apps/web/.env fehlt die Adresse deines Servers (VITE_API_BASE_URL)."
  fi

  use_node
  use_pnpm

  step "Pakete installieren"
  # CI: replace outdated packages without asking
  CI=true pnpm install --frozen-lockfile
  pnpm database run db:generate
  pnpm shared build

  step "Oberfläche bauen (dauert ein paar Minuten)"
  cd apps/web
  VITE_SATELLITE_MAP=true VITE_OUTDOOR_MAPS=true CAPACITOR=true NODE_OPTIONS=--max-old-space-size=6144 pnpm build

  # The project names this file, but it is never in the repository. The stand-in
  # has no Firebase project: the app runs with it, without push notifications.
  local firebase=ios/App/App/GoogleService-Info.plist
  if [ ! -e "$firebase" ]; then
    cp fastlane/ci/GoogleService-Info.placeholder.plist "$firebase"
    echo "GoogleService-Info.plist fehlte, die Vorlage ohne Push-Nachrichten liegt jetzt dort."
  fi

  step "In die iPhone-App übernehmen"
  # The Gemfile is for publishing releases. Capacitor would follow it and
  # install Bundler into the Ruby of macOS, which only root may change. Naming
  # the pod to use makes it leave the Gemfile alone.
  local pod
  pod=$(command -v pod || true)
  if [ -n "$pod" ] && "$pod" --version >/dev/null; then
    CAPACITOR_COCOAPODS_PATH=$pod pnpm exec cap sync ios
  elif cmp -s ios/App/Podfile.lock ios/App/Pods/Manifest.lock; then
    # Same native plugins as last time: only the web app has to go in
    pnpm exec cap copy ios
  else
    stop "CocoaPods fehlt. Installieren mit: brew install cocoapods"
  fi

  step "FERTIG. In Xcode Schema „App“ und dein iPhone wählen, dann ▶︎"
  if command -v open >/dev/null; then open ios/App/App.xcworkspace; fi
}

# Not as an `if`: bash would then go on after a failed step in main
set +e
(set -e; main) 2>&1 | tee "$log"
if [ "${PIPESTATUS[0]}" -eq 0 ]; then exit 0; fi
if command -v pbcopy >/dev/null; then
  (grep '^Watch-App:' "$log" || true; tail -40 "$log") | pbcopy
  printf '\nNicht fertig geworden. Die letzten Zeilen sind kopiert: im Chat mit Cmd+V einfügen.\n'
fi
exit 1
