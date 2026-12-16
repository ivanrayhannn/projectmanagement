# Figpulu inventory: design direction

The page `scripts/figpulu-inventory.html` renders (served at `/figpulu/`). Direction chosen by the
owner: **look like FigCraft's own editor**. The people who use it maintain designs in FigCraft, so
the inventory reads as a read-only FigCraft inspector: same panels, same colours, same vocabulary
(Pages, Layers, Assets, Variables, Design). Nothing new to learn.

Design Read: read-only design inspector for FigCraft users, editor language.
**Dial: ENERGY 1 / RHYTHM 1 / MOTION 0.** The one bold element is the canvas: the frame
screenshot, where a click on any object selects it, as in the editor.

## Layout

```
+-- tab bar: Figpulu | file tabs ----------------------------------------------+
| rail | left panel          | canvas (#F5F5F5)               | Design panel    |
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

## Tokens (measured from FigCraft web 0.10.0)

| Token | Value | Use | Contrast |
|---|---|---|---|
| Ink | `#1E1E1E` | Text | 16.7:1 on white |
| Muted | `#707070` | Secondary text, on white and `#F5F5F5` only | 4.95:1 white, 4.54:1 `#F5F5F5` |
| Tab bar | `#E8E8E8` | Top bar (ink text only: muted is 4.04:1 here) | |
| Canvas | `#F5F5F5` | Canvas, value fields | |
| Panels | `#FFFFFF` | Left and right panels | |
| Divider | `#E6E6E6` | Separators only | |
| Green | `#02DA96` with `#07352A` text | Active toggle, current rail item | 7.39:1 |
| Selection | `#00875F` with white text | Selection box, size badge, focus ring | 4.53:1 |
| Selected row | `#E0FBF1` | Current page and layer | |
| Component purple | `#9747FF` | Component names and icons, on white only | 4.51:1 white |
| Dark purple | `#7B2FF2` | Size badge on a selected component (white text), component names on grey or tinted surfaces | 5.95:1 white text, 5.14:1 on `#F3EBFF` |

Font: Inter (variable, latin and latin-ext), shipped with the page from `@fontsource-variable/inter`
(OFL, licence copied next to it). Sentence case everywhere, no all-caps labels, no monospace except
the regenerate command in the footer.

## Decisions and why

| Decision | Why |
|---|---|
| Copy FigCraft's editor chrome | Owner's request; users already know where things are |
| Canvas is the only bold element | It is what people come to look at; the panels stay quiet and dense |
| Click on the screenshot selects the object | Same gesture as the editor; smallest object wins when boxes overlap |
| Selection box with corner handles and a W x H badge | Same as FigCraft; white halo keeps it visible on the navy sidebar of the designs |
| Values are buttons that copy themselves | The panel is read-only, so a value is only useful when copied |
| Labels link to Variables, components link to Assets | Answers "where else is this used" in one click |
| No motion | MOTION 0: nothing on the page needs animation |
| Touch: 44 px targets, wider left panel | Phones and any `pointer: coarse` screen, tablets included |
| Under 1200 px the Design panel moves below the canvas, under 760 px everything stacks | The screenshot keeps its width; the toolbar stays inside the canvas |
