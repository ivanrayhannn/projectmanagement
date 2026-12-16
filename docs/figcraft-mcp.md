# Figpulu: FigCraft MCP server

`.mcp.json` registers **`figpulu`**: FigCraft's own MCP server (`figcraft-cli mcp`, from the
[storytold/figcraft](https://github.com/storytold/figcraft) release), running **headless**. An agent
in this repo (Claude Code locally or in a cloud session) gets its own FigCraft session with one
untitled document and no window, and can create and edit layers, run any FigCraft command, inspect
the document as JSON, look at it as a PNG, and save or export the result.

It does not connect to the FigCraft web app at `/figcraft/` on GitHub Pages, or to anyone's
browser tab: the web build has no control channel, and its file dialogs aren't wired up yet
(`site/HOSTING.md`). To keep working on a saved `.figcraft` by hand, open it in the FigCraft desktop
app, or look at the exported PNG/SVG.

## Use it

1. Open Claude Code in this repo. The first time, it asks whether to use the project's MCP server
   `figpulu`: approve it (or run `claude` and approve, `claude mcp list` shows the state).
2. Ask for a design, e.g. *"Use figpulu to make a 1440×900 dashboard frame with a sidebar, export
   it to design/figcraft/dashboard.png and save design/figcraft/dashboard.figcraft"*.

On first use `scripts/figcraft-mcp.sh` downloads `figcraft-cli` (about 89 MB from the release,
about 78 MB unpacked) into `.figcraft/bin/` (gitignored); that took about 6 s in a cloud session.

## Where it may read and write

Only **`design/figcraft/`**. figcraft-cli refuses to open, save or export anything else
(`automation path rejected: … is outside the folders that may be written`), so the agent can't read
`.env` files or overwrite code through FigCraft. Commit what is worth keeping from that folder.

## Tools (v0.10.0)

`list_commands`, `run_command`, `batch`, `create_node`, `set_properties`, `inspect_document`,
`get_node`, `select`, `export` (png, jpg, svg, webp, pdf, fig), `screenshot`, `open_file`,
`save_file`, `undo`, `redo`, `pointer`, `key`, `type_text`, `inspect_ui`.

## Settings

| Variable | Default | Effect |
|---|---|---|
| `FIGCRAFT_CLI_VERSION` | `0.10.0` | Release to use; a different value downloads it on the next start |
| `FIGCRAFT_NO_SYSTEM_FONTS` | `1` | Text uses only FigCraft's built-in fonts, so renders match in every container. `0` also indexes installed fonts |

## Files

| Path | What |
|---|---|
| `.mcp.json` | Registers the `figpulu` server (project scope) |
| `scripts/figcraft-mcp.sh` | Starts `figcraft-cli mcp` confined to `design/figcraft/`; downloads the CLI when missing |
| `scripts/fetch-figcraft-cli.sh [version]` | Downloads the Linux tarball (x86_64/aarch64), checks it against the release's `SHA256SUMS.txt`, installs `figcraft-cli` |
| `design/figcraft/` | The agent's only folder |

Linux only: the release has no `figcraft-cli` for Windows, and on macOS it is a separate zip that
these scripts don't install. Cloud sessions are Linux. Tested on x86_64; the aarch64 path uses the
release's `linux-aarch64` tarball and has not been run.
