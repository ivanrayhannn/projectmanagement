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

## Inventory: pages, sub pages and their objects

`scripts/figpulu-inventory.mjs` lists every `.figcraft` under `design/figcraft/` as
**file → page → sub page** (each top-level frame on a page) and, inside each sub page, its objects
grouped by type:

- **Components:** instances grouped by their component set (e.g. **Button**, **Input**, **Chip**) with
  the variant and the text property (`Label`/`Value`)
- **Text**, with font and colour
- **Rectangle**, with fill, stroke and radius
- **Shape** (ellipse, vector, line…)
- **Container** (nested frames/groups)

Each sub page gets a PNG; hovering a row outlines that object on the PNG, and the search box
filters by text, layer name or colour.

### Button IDs

Every Button instance is named by a fixed ID, `BTN-<PAGE>-<ACTION>` (e.g. `BTN-ORDER-CARI`,
`BTN-SJ-TERBITKAN`). The same button on several sub pages keeps the same ID; a button repeated on
table rows adds the row, `BTN-ORDER-BUATSJ (R1)` to `(R5)`. `dashboard-mobil` has 16 IDs on 38
instances.

The **Tombol** item in the page's left rail lists every ID per page (Order, Buat Surat Jalan) with
its text and how many times it is used; the search box filters by ID, text or sub page. Selecting an
ID shows its text, its variant, its central label (the `Tombol/<ID>` variable, linked to the
Variables view) or *Tidak terpusat* for buttons whose text is typed on each instance (the
pagination `BTN-ORDER-PG-*`), and **Dipakai di**: each sub page, row and layer id it is on. Each
entry opens that sub page with the button selected. Selecting a Button on the canvas shows the same
ID, row, layer id and label in the Design panel, with links to the Tombol and Variables views. The
link keeps the ID in the URL (`#v=buttons&b=BTN-ORDER-CARI`), so it can be shared.

`inventory.json` has the same list per file under `buttons`: `id`, `page`, `texts`, `variants`,
`labels` (variable name, collection, value) and `uses` (sub page, `subpageId`, `layer`, `layerId`,
`row`, text, variable). Each Button object also carries `btnId` and `row`.

```bash
node scripts/figpulu-inventory.mjs
```

The output goes to `design/figcraft/inventory/` (`index.html`, `inventory.json`, `thumbs/`;
gitignored). Open `index.html` in a browser. The deploy workflow builds the same page from the committed
`.figcraft` files on every push and serves it at **`/figpulu/`** on GitHub Pages, so it always
matches what's in the repo. Asking Claude *"figpulu, buat inventory"* runs the same script. It reads
copies of the files through `figcraft-cli mcp` and never changes them.

For the components to show up as Button/Input/Chip, build them as FigCraft components (a component
set whose variants are named `Type=Primary` and so on) and place instances. A rectangle with a
text on top is listed as a Rectangle plus a Text. `design/figcraft/dashboard-mobil/` does this: its
**Components** page holds the Button (Primary/Secondary/Dark/Disabled), Input
(Text/Dropdown/Readonly) and Chip (Warning/Success/Neutral) sets, and every screen uses instances.

## Labels: change a field name or button label in one place

Field names (e.g. **No. Order**, **Dealer** in *Kriteria Pencarian*) are kept once, as text
variables in the **Label field** collection, and every label on every page is bound to them
(`characters` of the text layer). Button labels work the same way in the **Label tombol**
collection: one variable per button ID, `Tombol/<ID>` (e.g. `Tombol/BTN-ORDER-CARI`), bound to the
`Label` property of the Button instances (`componentProperties/Label`). The loading state of the
search button has its own, `Tombol/BTN-ORDER-CARI (loading)` ("Mencari…"). The pagination buttons
are not bound. Change the variable and every place changes: in `dashboard-mobil`, "No. Order" is used 9 times on 7 screens
(the filter label on the 5 Order screens, the table header, which shows it in capitals, and the
Surat Jalan form).

```bash
node scripts/figpulu-label.mjs
```

lists every label, its value and how many layers/sub pages use it.

```bash
node scripts/figpulu-label.mjs "No. Order"
```

shows exactly where one label is used (page › sub page: layer).

```bash
node scripts/figpulu-label.mjs "No. Order" "Nomor Pesanan"
```

changes it everywhere, checks that every bound layer shows the new text, and only then saves the
`.figcraft`. A button label is changed by its ID:

```bash
node scripts/figpulu-label.mjs "BTN-ORDER-CARI" "Cari Order"
```

changes the text of that button on all 4 sub pages that use `Tombol/BTN-ORDER-CARI` (the loading
state keeps "Mencari…"). Add `--dry-run` to see the list without saving. A label can be named by its value, its
short name or its full name (`Field/No. Order`). Or ask Claude: *"figpulu, ganti label No. Order jadi
Nomor Pesanan"*.

The inventory page's **Variables** view shows every label: chips on the left grouped as **Label
field** and **Label tombol** (per page of the button; the pagination buttons are not bound, so they
have no chip), and in place of the canvas a table **Nama | Teks label | Dipakai | Status** with a
search box. The chevron on a row opens where it is used, per page and sub page: the object/layer
name, the table row (`R1`…`R5`) for repeated buttons, the layer id and **Buka di kanvas**, which
opens the File view with that sub page and object selected. The Design panel shows the selected
label (text, variable name, collection, status) and a thumbnail of the highlighted sub page with the
object outlined. A text layer bound to a label shows a `label` tag in Layers. After a change, run
the inventory again (CI does it on every deploy) so the screenshots show the new text. The PNGs in
`design/figcraft/dashboard-mobil/` are snapshots and are not regenerated by this command.

### Edit labels in Figpulu, apply them with Claude

The page is static and cannot write the `.figcraft`, so an edit there is a request that Claude
applies with `figpulu-label.mjs`:

1. Open **Variables** and change a text in one of three ways: click the **Teks label** cell in the
   table (Enter saves, Esc cancels), double-click a chip (or press Enter on the selected chip) for a
   small editor, or press **Edit** in the Design panel. The **Tombol** view's Design panel has the
   same **Edit** for a button's label.
2. Each edit is listed under **Perubahan** (old → new, with × to undo it) and marked *Belum
   diterapkan* on its chip, table row and Design panel. An edit back to the file's text is no
   change; an empty text is refused. A button that is fixed width and clips its content (taken from
   the data: `fixedW`, `padX` and `labelW` on the instance) gets a warning such as *lebarnya tetap
   88 px* when the new text is longer and no longer fits.
3. Press **Salin untuk Claude** in the bar under the table and paste it into Claude. The text lists
   the edits, any width warning, and one command per edit, e.g.
   `node scripts/figpulu-label.mjs "BTN-ORDER-CARI" "Cari Order"` (the shortest name the script
   finds only that label with; `--file` is added when another `.figcraft` has the same name),
   followed by `node scripts/figpulu-inventory.mjs`. Claude runs them, so the file changes, its
   check runs and the page is rebuilt.
4. Edits are kept in the browser's `localStorage` per design file until they are undone
   (**Batalkan semua** undoes all of them). Each keeps the text it replaced: after the page is
   rebuilt, an edit whose new text is now in the file is removed as applied, and one whose old text
   no longer matches the file is dropped with a notice, so an outdated edit is never copied.

On a phone (760 px wide or less) the table becomes one card per label; on touch screens every
control is at least 44 px.

To make a new text use a label, bind its `characters` to the variable (FigCraft command
`variable.bind {ids, field: "characters", variable}`); a new label is `variable.create {collection:
"Label field", name: "Field/…", type: "string", value}`. For a new button: name the instance by its ID
(`node.set {ids, name: "BTN-…"}`), create `variable.create {collection: "Label tombol", name:
"Tombol/BTN-…", type: "string", value}` and bind it with `variable.bind {ids, field:
"componentProperties/Label", variable}`. Binding the text layer inside the instance also works but
leaves the instance's `Label` property on the old value, so bind the property.

## Prototype: connect sub pages and play them

The **Prototype** item in the page's left rail (`#v=proto`) shows a flow map: every
sub page as a card with its PNG, grouped by page (Order, Buat Surat Jalan). Drag the background or
scroll to move it; **−**, **+**, **Pas layar** in the bar under it (or Ctrl and scroll, or two
fingers on a touch screen) zoom.

Every Button instance has a connection dot at the right edge of its real position on the card, and
every card has one at its bottom edge for a frame connection (*setelah jeda*). To connect:

- **Drag** a dot onto another card (mouse or touch). A green dashed line follows the pointer, the
  card under it is highlighted with *Lepas untuk menyambung ke …*, and releasing connects them.
  Releasing outside a card, or pressing Esc, cancels; a frame cannot lead to itself. Each source has
  one connection, so dragging it again only changes the target.
- **Without dragging:** click a dot, or press Enter on it, or pick the button under **Sumber** in the
  Design panel, then choose the sub page in **Tujuan**.

Each connection is drawn as an arrow from the button to the target card, labelled with the button's
text, or *Setelah N detik* for a frame connection. Clicking the arrow, its label or its row in
**Sambungan** selects it; the Design panel then shows the source (ID, row, text, frame), the
trigger (**Klik** or **Setelah jeda** with the number of seconds), the target with a preview, and
**Hapus sambungan**. The left panel sets the **Titik awal** (start sub page), lists every
connection with × to delete it, and has **Hapus semua** (with *Urungkan*) and **Pakai contoh alur**,
which adds the example flow of `dashboard-mobil`: Cari (1 → 2), frame 2 → 4 after 1 second, Buat SJ
row R1 (4 → SJ 1), Terbitkan (SJ 1 → SJ 2), Kembali ke Order (SJ 2 → 4) and Ubah kriteria (3 → 1).
Selecting a connected Button in the **File** view shows *Prototype: menuju …* in the Design panel,
linking back here.

**Play** (in the left panel or the bar) opens the start sub page full screen (`#v=play&s=<id>`, so a
frame can be linked). Only the connected buttons respond: hovering or focusing one outlines it with
its target, clicking it (or Tab and Enter) goes there, and a frame connection runs by itself after
its delay. Clicking elsewhere briefly shows every clickable area (a steady outline when the system
asks for reduced motion). The top bar has the sub page name, a hint, **Kembali** (previous sub page),
**Mulai ulang** and **Tutup** (Esc).

Limits: connections live in this browser's `localStorage` per design file, like the label edits, so
another browser or person does not see them and they are **not written to the `.figcraft` file**
(nor exported with it). After the inventory is rebuilt, a connection whose button or sub page is no
longer in the file is dropped with a notice. Hotspots are the buttons' rectangles on the PNG, so
there are no overlays, scrolling or animated transitions.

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
| `scripts/figpulu-inventory.mjs` + `.html` | Builds the inventory page (above) |
| `docs/figpulu-design.md` | Design direction of the inventory page, with the reason for each choice |
| `scripts/figpulu-label.mjs` | Lists labels and where they are used; changes one everywhere |
| `scripts/lib/figcraft-client.mjs` | Small `figcraft-cli mcp` client the two scripts share |
| `design/figcraft/` | The agent's only folder |

Linux only: the release has no `figcraft-cli` for Windows, and on macOS it is a separate zip that
these scripts don't install. Cloud sessions are Linux. Tested on x86_64; the aarch64 path uses the
release's `linux-aarch64` tarball and has not been run.
