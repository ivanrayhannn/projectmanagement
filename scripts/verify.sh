#!/usr/bin/env bash
# Check a deployed (or locally served) FigCraft web site with curl.
#
#   scripts/verify.sh <base-url> [--profile strict|github-pages]
#   scripts/verify.sh https://example.github.io/projectmanagement/figcraft/ --profile github-pages
#
# The hashed file names are read from the served index.html, not typed in. Exits 1 when any check
# FAILs. The github-pages profile reports the rules GitHub Pages cannot meet (Cache-Control is
# fixed by GitHub, a missing file gets GitHub's HTML 404 page, compression is GitHub's choice) as
# WARN instead of FAIL. MIME types, status codes, file integrity and the trailing slash are FAIL
# in both profiles.
set -uo pipefail

usage() { echo "usage: $0 <base-url> [--profile strict|github-pages]" >&2; exit 2; }
[ $# -ge 1 ] || usage
BASE=$1; shift
PROFILE=strict
while [ $# -gt 0 ]; do
  case $1 in
    --profile) PROFILE=${2:-}; shift 2 ;;
    *) usage ;;
  esac
done
case $PROFILE in strict|github-pages) ;; *) usage ;; esac
case $BASE in */) ;; *) BASE=$BASE/ ;; esac

LIMIT=26214400
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
PASS=0; FAILS=0; WARNS=0
pass() { echo "PASS  $*"; PASS=$((PASS + 1)); }
fail() { echo "FAIL  $*"; FAILS=$((FAILS + 1)); }
warn() { echo "WARN  $*"; WARNS=$((WARNS + 1)); }
# A rule GitHub Pages can't honour: FAIL under strict, WARN under github-pages.
soft() { if [ "$PROFILE" = github-pages ]; then warn "$* (not configurable on GitHub Pages)"; else fail "$*"; fi; }

# fetch <name> <url> [curl args...]: headers in $TMP/<name>.h, body in $TMP/<name>.b
fetch() {
  local name=$1 url=$2; shift 2
  curl -sS -D "$TMP/$name.h" -o "$TMP/$name.b" --max-time 120 "$@" "$url" || echo "curl error for $url" >&2
}
status() { awk 'toupper($1) ~ /^HTTP\// {s=$2} END {print s}' "$TMP/$1.h"; }
header() { awk -v k="$(echo "$2" | tr 'A-Z' 'a-z')" '{ line=$0; sub(/\r$/,"",line); i=index(line,":"); if (i && tolower(substr(line,1,i-1))==k) v=substr(line,i+1) } END { sub(/^[ \t]+/,"",v); print v }' "$TMP/$1.h"; }
mime() { header "$1" content-type | cut -d';' -f1 | tr -d ' ' | tr 'A-Z' 'a-z'; }
sri_of() { echo "sha384-$(openssl dgst -sha384 -binary "$1" | base64 -w0)"; }

echo "Verifying $BASE (profile: $PROFILE)"
echo

# --- index.html -------------------------------------------------------------------------
check_html() { # name label
  local s m cc
  s=$(status "$1"); m=$(mime "$1"); cc=$(header "$1" cache-control)
  [ "$s" = 200 ] && pass "$2: status 200" || fail "$2: status $s (want 200)"
  [ "$m" = text/html ] && pass "$2: Content-Type $m" || fail "$2: Content-Type '$m' (want text/html)"
  if echo "$cc" | grep -qi 'no-store'; then fail "$2: Cache-Control '$cc' has no-store (want no-cache)"
  elif echo "$cc" | grep -Eqi '(^|,| )no-cache'; then pass "$2: Cache-Control '$cc'"
  else soft "$2: Cache-Control '$cc' (want no-cache)"; fi
}
fetch dir "$BASE"
check_html dir "directory $BASE"
fetch index "${BASE}index.html"
check_html index "index.html"

JS=$(grep -oE 'figcraft-web-[0-9a-f]{16}\.js' "$TMP/index.b" | sort -u)
WASM=$(grep -oE 'figcraft-web-[0-9a-f]{16}_bg\.wasm' "$TMP/index.b" | sort -u)
if [ "$(echo "$JS" | grep -c .)" != 1 ] || [ "$(echo "$WASM" | grep -c .)" != 1 ]; then
  fail "index.html: expected one hashed .js and one _bg.wasm (js='$JS' wasm='$WASM')"
  echo; echo "Result: $PASS passed, $WARNS warnings, $FAILS failed"; exit 1
fi
pass "index.html loads $JS and $WASM"

# --- trailing slash ---------------------------------------------------------------------
path=$(echo "$BASE" | sed -E 's#^[a-z]+://[^/]+##')
if [ "$path" != / ]; then
  noslash=${BASE%/}
  fetch slash "$noslash?webgl"
  s=$(status slash); loc=$(header slash location)
  case $s in
    301|302|307|308)
      case $loc in
        */?webgl|*/\?webgl) pass "no trailing slash: $s → $loc (query kept)" ;;
        */) warn "no trailing slash: $s → $loc (query ?webgl dropped)" ;;
        *) fail "no trailing slash: $s → '$loc' (want a redirect to …/)" ;;
      esac ;;
    *) fail "no trailing slash: status $s (want a redirect to $BASE; relative asset URLs break without the slash)" ;;
  esac
fi

# --- hashed assets ----------------------------------------------------------------------
check_asset() { # file want-mime
  local f=$1 want=$2 s m cc integrity have size coep corp
  fetch "$f" "$BASE$f"                     # plain: no Accept-Encoding, raw bytes
  s=$(status "$f"); m=$(mime "$f"); cc=$(header "$f" cache-control)
  [ "$s" = 200 ] && pass "$f: status 200" || { fail "$f: status $s (want 200)"; return; }
  if [ "$m" = "$want" ]; then pass "$f: Content-Type $m"
  elif [ "$want" = text/javascript ] && [ "$m" = application/javascript ]; then soft "$f: Content-Type $m (want text/javascript)"
  else fail "$f: Content-Type '$m' (want $want)"; fi
  if echo "$cc" | grep -qi immutable && echo "$cc" | grep -q 'max-age=31536000'; then pass "$f: Cache-Control '$cc'"
  else soft "$f: Cache-Control '$cc' (want public, max-age=31536000, immutable)"; fi

  size=$(stat -c %s "$TMP/$f.b")
  integrity=$(grep -oE "href=\"\./$f\"[^>]*integrity=\"sha384-[^\"]+\"" "$TMP/index.b" | sed -E 's/.*integrity="([^"]+)"/\1/')
  have=$(sri_of "$TMP/$f.b")
  if [ -z "$integrity" ]; then warn "$f: index.html has no integrity attribute to compare"
  elif [ "$integrity" = "$have" ]; then pass "$f: $size bytes, matches index.html integrity"
  else fail "$f: body does not match index.html integrity ($have)"; fi
  if [ "${f##*.}" = wasm ]; then
    [ "$size" -le "$LIMIT" ] && pass "$f: $size bytes ≤ $LIMIT" || fail "$f: $size bytes > $LIMIT"
  fi

  coep=$(header dir cross-origin-embedder-policy); corp=$(header "$f" cross-origin-resource-policy)
  if echo "$coep" | grep -qi require-corp; then
    [ -n "$corp" ] && pass "$f: COEP require-corp with CORP '$corp'" || fail "$f: page sends COEP require-corp but the file has no Cross-Origin-Resource-Policy"
  fi

  # Compressed transfer.
  fetch "$f.z" "$BASE$f" --compressed -H 'Accept-Encoding: br, gzip'
  local ce vary zbytes
  ce=$(header "$f.z" content-encoding); vary=$(header "$f.z" vary)
  zbytes=$(header "$f.z" content-length)
  case $ce in
    br|gzip) pass "$f: Content-Encoding $ce (${zbytes:-?} bytes on the wire)" ;;
    *) soft "$f: no Content-Encoding with Accept-Encoding: br, gzip" ;;
  esac
  if [ -n "$ce" ]; then
    echo "$vary" | grep -qi accept-encoding && pass "$f: Vary '$vary'" || fail "$f: Content-Encoding $ce without Vary: Accept-Encoding"
  fi
  [ "$(sri_of "$TMP/$f.z.b")" = "$have" ] && pass "$f: decompressed body identical" || fail "$f: decompressed body differs from the plain one"
}
check_asset "$JS" text/javascript
check_asset "$WASM" application/wasm

fetch index.z "${BASE}index.html" --compressed -H 'Accept-Encoding: br, gzip'
ce=$(header index.z content-encoding)
case $ce in br|gzip) pass "index.html: Content-Encoding $ce" ;; *) soft "index.html: no Content-Encoding" ;; esac

# --- missing files ----------------------------------------------------------------------
for missing in figcraft-web-0000000000000000_bg.wasm figcraft-web-0000000000000000.js no-such-dir/; do
  fetch miss "$BASE$missing"
  s=$(status miss); m=$(mime miss)
  [ "$s" = 404 ] && pass "missing $missing: status 404" || fail "missing $missing: status $s (want 404, never a fallback page)"
  if grep -q 'figcraft-web-[0-9a-f]\{16\}' "$TMP/miss.b"; then fail "missing $missing: body is the app's index.html"
  elif [ "$m" = text/html ]; then soft "missing $missing: 404 body is HTML"
  else pass "missing $missing: body is $m, not HTML"; fi
done

echo
echo "Result: $PASS passed, $WARNS warnings, $FAILS failed"
[ "$FAILS" -eq 0 ]
