#!/bin/bash
# Gives the watch app the bundle identifier and team of the iPhone app that
# embeds it. iOS only takes a watch app whose identifier is the iPhone app's
# plus one more part, and everyone signs the iPhone app with their own.
# Changes only the watch project, and nothing when both already fit.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
iphone="$root/apps/web/ios/App/App.xcodeproj/project.pbxproj"
watch="$root/apps/watch/OpenAthleteWatch.xcodeproj/project.pbxproj"

if grep -qE '^(<<<<<<<|>>>>>>>)' "$iphone" "$watch"; then
  echo "Eine Xcode-Projektdatei enthält Git-Konflikte. Erst lösen, dann noch einmal starten." >&2
  exit 1
fi

# The build settings to read from a project. In the iPhone project only those of
# the app itself: its test target has an identifier of its own, and no team.
settings() {
  if [ "$1" != "$iphone" ]; then cat "$1"; return; fi
  awk '
    /isa = XCBuildConfiguration;/ { block = ""; app = 0 }
    { block = block $0 "\n" }
    /INFOPLIST_FILE = "?App\/Info\.plist"?;/ { app = 1 }
    /^[[:space:]]*name = / { if (app) printf "%s", block; block = ""; app = 0 }
  ' "$1"
}

# The distinct values of a build setting, one per line
values() {
  settings "$1" | sed -nE "s/^[[:space:]]*$2 = \"?([^\";]*)\"?;\$/\1/p" | sort -u
}

one() {
  local found
  found="$(values "$1" "$2")"
  if [ -z "$found" ] || [ "$(printf '%s\n' "$found" | wc -l)" -ne 1 ]; then
    echo "$2 ist nicht eindeutig in $1: Debug und Release brauchen denselben Wert." >&2
    exit 1
  fi
  printf '%s' "$found"
}

set_value() {
  # No sed -i: its flags differ between macOS and Linux
  sed -E "s/^([[:space:]]*$1 = ).*;\$/\1$2;/" "$watch" > "$watch.new"
  cat "$watch.new" > "$watch"
  rm "$watch.new"
}

app="$(one "$iphone" PRODUCT_BUNDLE_IDENTIFIER)"
team="$(one "$iphone" DEVELOPMENT_TEAM)"
before="$(one "$watch" PRODUCT_BUNDLE_IDENTIFIER)"

if [ "${before%.*}" != "$app" ]; then
  set_value PRODUCT_BUNDLE_IDENTIFIER "$app.watch"
  echo "Watch-App: Kennung geändert von $before auf $app.watch."
  echo "Für die Uhr ist das eine neue App: neu anmelden, Freigaben erteilen, Offline-Karten laden."
  echo "Die alte App erst löschen, wenn keine Aufzeichnung mehr auf ihren Abgleich wartet."
else
  echo "Watch-App: Kennung $before passt zur iPhone-App und bleibt, die App auf der Uhr wird aktualisiert."
fi

if [ "$(values "$watch" DEVELOPMENT_TEAM)" != "$team" ]; then
  set_value DEVELOPMENT_TEAM "$team"
  echo "Watch-App: Team der iPhone-App übernommen."
fi
