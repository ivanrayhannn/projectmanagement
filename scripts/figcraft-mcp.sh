#!/usr/bin/env bash
# Starts FigCraft's MCP server (figcraft-cli mcp) headless, for .mcp.json.
#
# The agent gets its own FigCraft session with one untitled document and no window. Every file it
# opens, saves or exports must be inside design/figcraft/; anything else is refused by figcraft-cli.
# Downloads figcraft-cli on first use (scripts/fetch-figcraft-cli.sh), or when
# FIGCRAFT_CLI_VERSION names another version than the one in .figcraft/bin/.
#
# stdout is the MCP channel: everything else goes to stderr.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
CLI=$ROOT/.figcraft/bin/figcraft-cli
WANT=${FIGCRAFT_CLI_VERSION:-0.10.0}
WORK=$ROOT/design/figcraft

if [ ! -x "$CLI" ] || [ "$(cat "$ROOT/.figcraft/bin/VERSION" 2>/dev/null)" != "${WANT#v}" ]; then
  "$ROOT/scripts/fetch-figcraft-cli.sh" "$WANT" >&2
fi
mkdir -p "$WORK"

# Text uses only FigCraft's built-in fonts unless FIGCRAFT_NO_SYSTEM_FONTS=0, so renders look the
# same in every container and on every machine.
export FIGCRAFT_NO_SYSTEM_FONTS=${FIGCRAFT_NO_SYSTEM_FONTS:-1}

exec "$CLI" mcp --automation-read-root "$WORK" --automation-write-root "$WORK"
