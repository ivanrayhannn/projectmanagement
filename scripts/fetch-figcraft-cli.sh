#!/usr/bin/env bash
# Download figcraft-cli (FigCraft without a window, which includes its MCP server) from the
# official GitHub release into .figcraft/bin/ (gitignored).
#
#   scripts/fetch-figcraft-cli.sh [version]      default: $FIGCRAFT_CLI_VERSION or 0.10.0
#
# Linux only (x86_64, aarch64): the release ships figcraft-cli inside
# figcraft-<version>-linux-<arch>.tar.gz. The tarball must be listed in the release's
# SHA256SUMS.txt with the same hash, or the script stops. It never tries a mirror.
set -euo pipefail

UPSTREAM=storytold/figcraft
VERSION=${1:-${FIGCRAFT_CLI_VERSION:-0.10.0}}
VERSION=${VERSION#v}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
DEST=$ROOT/.figcraft/bin

die() { echo "fetch-figcraft-cli: $*" >&2; exit 1; }

[ "$(uname -s)" = Linux ] || die "only Linux is supported here (this is $(uname -s)); see docs/figcraft-mcp.md"
case $(uname -m) in
  x86_64|amd64) ARCH=x86_64 ;;
  aarch64|arm64) ARCH=aarch64 ;;
  *) die "no figcraft-cli release for $(uname -m)" ;;
esac

TAR=figcraft-$VERSION-linux-$ARCH.tar.gz
BASE=https://github.com/$UPSTREAM/releases/download/v$VERSION
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

echo "fetch-figcraft-cli: downloading $TAR" >&2
curl -fsSL --retry 3 -o "$TMP/$TAR" "$BASE/$TAR" || die "download failed: $BASE/$TAR"
curl -fsSL --retry 3 -o "$TMP/SHA256SUMS.txt" "$BASE/SHA256SUMS.txt" || die "no SHA256SUMS.txt on the v$VERSION release"
SHA=$(sha256sum "$TMP/$TAR" | cut -d' ' -f1)
grep -Eq "^$SHA [ *]$TAR\$" "$TMP/SHA256SUMS.txt" || die "$TAR ($SHA) is not in the release's SHA256SUMS.txt"
echo "fetch-figcraft-cli: sha256 $SHA matches SHA256SUMS.txt" >&2

tar xzf "$TMP/$TAR" -C "$TMP" "figcraft-$VERSION-linux-$ARCH/bin/figcraft-cli"
mkdir -p "$DEST"
install -m 0755 "$TMP/figcraft-$VERSION-linux-$ARCH/bin/figcraft-cli" "$DEST/figcraft-cli"
echo "$VERSION" > "$DEST/VERSION"
"$DEST/figcraft-cli" --version >&2
