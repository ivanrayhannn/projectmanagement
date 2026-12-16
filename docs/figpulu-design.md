# Figpulu inventory: design direction

The page `scripts/figpulu-inventory.html` renders (served at `/figpulu/`). Direction chosen by the
owner: **look like FigCraft's own editor, always in its dark theme**. The people who use it maintain
designs in FigCraft, so the inventory reads as a read-only FigCraft inspector: same panels, same
colours, same vocabulary (Pages, Layers, Assets, Variables, Design). Nothing new to learn.

Always dark: there is no light mode and no toggle. The page sets `color-scheme: dark` (CSS and
`<meta name="color-scheme">`) so scrollbars and the search input follow. Frame screenshots keep
their own colours (no filter or invert); the selection box carries a dark halo so it stays visible
on both the light content and the navy sidebar of the designs.

Design Read: read-only design inspector for FigCraft users, editor language.
**Dial: ENERGY 1 / RHYTHM 1 / MOTION 0.** The one bold element is the canvas: the frame
screenshot, where a click on any object selects it, as in the editor.

## Layout

```
+-- tab bar: Figpulu | file tabs ----------------------------------------------+
| rail | left panel          | canvas (#1E1E1E)               | Design panel    |
| File | file name + path    |  frame name   1440 x 900       | object name     |
| Asse.| search              |  +---------------------------+ | Komponen        |
| Vari.| Pages               |  |  screenshot, click an     | | Position        |
|      | Layers tree         |  |  object to select it      | | Layout W / H    |
|      |  frame > group > obj|  +---------------------------+ | Typography, Fill|
|      |                     |   [Pas layar | 100% | Buka PNG]| footer          |
+------+---------------------+--------------------------------+-----------------+
```

The rail switches the left panel: **File** (pages and layers), **Assets** (component sets with their
variants and where they are used), **Variables** (the central field labels and every layer that uses
each one). The whole state lives in the URL hash, so every view can be linked.

## Tokens (FigCraft web 0.10.0, dark theme)

Source: **M** = measured by sampling pixels from FigCraft's dark theme. **P** = proposed, because
FigCraft has no matching colour or its own colour fails WCAG for that use. Text needs 4.5:1,
control borders and outlines 3:1.

| Token | Value | Src | Use | Contrast |
|---|---|---|---|---|
| `--ink` | `#FFFFFF` | M | Text | 13.97:1 panel, 16.67:1 canvas, 11.73:1 raised, 11.25:1 green-soft, 12.00:1 purple-soft |
| `--muted` | `#B3B3B3` | M | Secondary text | 6.66:1 panel, 7.95:1 canvas, 5.59:1 raised, 4.65:1 `--line` (value hover), 5.37:1 green-soft, 5.73:1 purple-soft |
| `--chrome` | `#1E1E1E` | M | Tab bar (hover `#262626`, P) | |
| `--canvas` | `#1E1E1E` | M | Canvas, pressed value field | |
| `--panel` | `#2C2C2C` | M | Rail, left and right panels, toolbar, empty state, active tab | |
| `--raised` | `#383838` | M | Value fields, search input, hover on rows, links, rail and toolbar | |
| `--line` | `#444444` | M | Dividers, hovered value field | Decorative divider, 1.43:1 (light was 1.25:1) |
| `--edge` | `#8A8A8A` | P | Search input and ghost button border | 4.05:1 panel, 3.40:1 raised |
| `--green` | `#02DA96` with `--green-ink` `#07352A` text | M | Active toggle; selection outline on the canvas; focus ring | 7.39:1 text; outline 9.11:1 canvas, focus 7.63:1 panel, 6.15:1 green-soft |
| `--green-badge` | `#00875F` with white text | M | W x H badge of a selected object | 4.53:1 |
| `--green-text` | `#52E9B7` | M | Brand icon, current rail icon, "copied" text | 9.11:1 panel, 7.34:1 green-soft |
| `--green-soft` | `#164236` | M | Selected row, current rail item | |
| `--purple` | `#B67EFF` | P | Component names and icons on the panel (FigCraft's `#9747FF` is 3.10:1 there) | 4.93:1 panel, 5.89:1 canvas |
| `--purple-text` | `#CBA3FF` | P | Component names on raised, hovered, selected and tinted rows and in value fields | 5.71:1 raised, 4.74:1 `--line`, 5.84:1 purple-soft, 5.48:1 green-soft |
| `--purple-line` | `#9747FF` | M | Component outline and handles on the canvas (not text) | 3.70:1 canvas |
| `--purple-badge` | `#7B2FF2` with white text | P | W x H badge of a selected component (FigCraft uses `#9747FF`, 4.51:1) | 5.95:1 |
| `--purple-soft` | `#3E3052` | M | Selected component row | |

Each green and purple role has its own token because one colour cannot do both jobs in dark:
`#00875F` and `#9747FF` are too dark for text on the panel, and the lighter text colours are too
light to carry white text. A pressed value field goes darker (`--canvas`), not lighter, because
muted text drops under 4.5:1 on anything lighter than `#444444`.

Font: Inter (variable, latin and latin-ext), shipped with the page from `@fontsource-variable/inter`
(OFL, licence copied next to it). Sentence case everywhere, no all-caps labels, no monospace except
the regenerate command in the footer.

## Decisions and why

| Decision | Why |
|---|---|
| Copy FigCraft's editor chrome | Owner's request; users already know where things are |
| Canvas is the only bold element | It is what people come to look at; the panels stay quiet and dense |
| Click on the screenshot selects the object | Same gesture as the editor; smallest object wins when boxes overlap |
| Always dark, following FigCraft's dark theme | Owner's request; matches the editor people keep open next to it |
| Selection box with corner handles and a W x H badge | Same as FigCraft; a dark halo keeps the green or purple outline visible on light design content, and the colour itself stands out on the navy sidebar |
| Values are buttons that copy themselves | The panel is read-only, so a value is only useful when copied |
| Labels link to Variables, components link to Assets | Answers "where else is this used" in one click |
| No motion | MOTION 0: nothing on the page needs animation |
| Touch: 44 px targets, wider left panel | Phones and any `pointer: coarse` screen, tablets included |
| Under 1200 px the Design panel moves below the canvas, under 760 px everything stacks | The screenshot keeps its width; the toolbar stays inside the canvas |
