# Belib' Forecast — Visual identity

How the app looks, where that look came from, the rules behind it, and the brand work in progress (new name and logo). Last update: 31 Dec 2026.

This document describes the identity **as it is in the code today** (`frontend/src/styles.css`, `frontend/index.html`, `frontend/public/favicon.svg`) and records the decisions taken for the next steps. Values are copied from the stylesheet; when the two disagree, the stylesheet wins and this file should be corrected.

---

## Contents

1. [The identity in one paragraph](#1-the-identity-in-one-paragraph)
2. [How the look evolved](#2-how-the-look-evolved)
3. [Inspiration and intent](#3-inspiration-and-intent)
4. [Colour](#4-colour)
5. [Typography](#5-typography)
6. [Layout and components](#6-layout-and-components)
7. [The map](#7-the-map)
8. [Dark and light themes](#8-dark-and-light-themes)
9. [Motion](#9-motion)
10. [Words and tone](#10-words-and-tone)
11. [The monitoring page](#11-the-monitoring-page)
12. [Name and logo (in progress)](#12-name-and-logo-in-progress)
13. [Not applied yet](#13-not-applied-yet)

---

## 1. The identity in one paragraph

A dark, map-first interface in **midnight violet**. The map is the main element, quietly tinted violet; panels float over it with hairline borders. **Violet is the brand**: it marks selection, primary actions and forecasts. **Green, amber and rose belong to availability only**, so a colour on the map always answers the driver's question and never decorates. A light theme ("lavender daylight") mirrors the dark one. Type is a single family, Geist. The tone is plain and honest: the app says when a forecast ignores a filter or when the model is old. The product name is under review: **LIBRE** is the working name, with a hand-drawn cursive L as its symbol (section 12).

---

## 2. How the look evolved

| Period | Look | What changed and why |
|---|---|---|
| 26 Nov – 18 Dec | Default Vite page, light OpenStreetMap, coloured circles | Function first: one circle per station, green / red / grey |
| 19 – 23 Dec | Frontend v3: map-first layout | Sidebar on desktop, bottom sheet on phones, pins sized by zoom with a figure inside |
| 31 Dec (day) | First dark redesign | Brief: a premium, dark, "mobility control centre" feel. Charcoal surfaces with a single lime accent and cyan for selection |
| 31 Dec (day) | Purple identity | Brief: "purple is the signature colour". Surfaces moved to midnight violet, the map got a violet wash, gradients and rings turned violet; a light theme was added |
| 31 Dec (evening) | Monitoring page redesigned | Brief: look designed by a product designer, not like an AI-generated dashboard. Rebuilt as a quiet report (section 11) |
| 31 Dec (evening) | Name and logo exploration | "Belib'" is the City of Paris network's brand; new name and symbol explored (section 12), not yet applied |

---

## 3. Inspiration and intent

The directions given in the design briefs, kept here because they explain the choices:

- **Premium mobility technology.** Dark, calm interfaces of modern electric-vehicle and mobility apps, where the map is the hero and information sits in floating panels. The redesign brief asked for a dark, premium, Tesla-like feel: credible and futuristic, not science fiction.
- **Purple as the signature.** Elegant, slightly mysterious, futuristic, and different from the greens and blues most energy and charging brands use, and from the City's own Belib' identity.
- **Soft, not loud.** The LIBRE brief: "elegant without being overly luxurious, futuristic without being aggressive, and feminine in its softness without becoming stereotypically feminine". No neon everywhere, no racing or industrial typography, no lightning bolts.
- **Calligraphy for the symbol.** Three pointed-pen script capital L's were shared as references: high thick-and-thin contrast, hairline upstrokes, a sweep over the top and a long baseline. The final symbol is an original drawing in that spirit, not a trace of any reference.
- **Data that speaks for itself (monitoring).** Typography, spacing and one meaningful chart define the page; decoration is removed (section 11).

---

## 4. Colour

### 4.1 Brand palette

Defined in the identity briefs; the dark theme of the app is built from it.

| Name | HEX | Role |
|---|---|---|
| Midnight | `#100B1D` | Main dark background |
| Deep Violet | `#19122B` | Secondary backgrounds, panels |
| Aubergine | `#211936` | Cards and raised surfaces |
| Electric Violet | `#8B5CF6` | Main brand colour |
| Ultraviolet | `#A855F7` | Gradient accents |
| Lavender | `#C4B5FD` | Light highlights, violet text on dark |
| Soft Lilac | `#DDD6FE` | Secondary accents |
| White | `#F5F3FF` | Text on dark, light backgrounds |

Logo gradient (brief): `linear-gradient(135deg, #8B5CF6, #A855F7, #C4B5FD)`.

### 4.2 Interface tokens (dark theme, default)

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#100b1d` | Page background |
| `--color-surface` | `#19122b` | Panels, sidebar |
| `--color-surface-2` / `-3` | `#211936` / `#2a2040` | Raised elements |
| `--color-border` / `-strong` | lavender at 12% / 22% | Hairlines |
| `--color-text` / `-2` / `--color-muted` | `#f5f3ff` / `#d4cbe6` / `#a99dbf` | Text, secondary text, labels |
| `--color-accent` | `#8b5cf6` | Selection, active controls, model line |
| `--color-accent-text` | `#c4b5fd` | Violet used as text (contrast) |
| `--gradient-violet` | `#a855f7 → #7c3aed → #5b21b6` (135°) | Primary buttons, forecast rings, favicon |
| `--color-cyan` | `#67e8f9` | Used sparingly: the searched place, the thin line under the top bar |

### 4.3 Status colours

Availability keeps its own colours in both themes; they are never used for decoration.

| Meaning | Dark | Light |
|---|---|---|
| Free / forecast 80% or more | `#34d399` | `#059669` |
| Forecast 50–80% | `#fbbf24` | `#b7791f` |
| Full / forecast under 50% / alerts | `#fb7185` | `#e11d48` |
| No working point / no forecast | `#6e6585` | `#a79fba` |
| Occupied points (counts) | `#c4b5fd` | `#8b5cf6` |

### 4.4 Rules

- Violet means "the brand, the selection or the model", never "available".
- A status colour always carries meaning; if it is not about availability or an alert, it is not used.
- Violet as text on dark is lavender (`#c4b5fd`), so it stays readable; on light it is deep violet (`#6d28d9`).
- Text contrast targets 4.5:1, including small grey labels.
- Gradients are reserved for a few brand elements (primary action, forecast rings, logo); never on headings or backgrounds of text.

---

## 5. Typography

| Role | Typeface | Notes |
|---|---|---|
| Interface | **Geist** 400, 500, 600, 700 | One family for everything, loaded from Google Fonts |
| Figures in the map interface | Geist Mono | Counts and percentages in pins and panels |
| Figures on the monitoring page | Geist with tabular figures | Columns line up without a monospace face |

Scale (tokens): 10.5, 11.5, 12.5, 14, 17 and 20 px for the interface; headings use weight 600 and slightly negative letter-spacing. Sentence case everywhere.

Brand typefaces explored for the logo (section 12): Sora (geometric wordmark), Cormorant Garamond, Alegreya Sans and a customised Cormorant Garamond Italic (cursive-L wordmark). These are for the logo only; the interface stays in Geist.

---

## 6. Layout and components

- **Structure:** top bar 60 px; sidebar 372 px on the left; station panel 400 px floating over the map. Under 60 rem (phones and small tablets), the sidebar and the station panel become bottom sheets.
- **Top bar:** semi-transparent violet glass with a blur, and a one-pixel neon line along its bottom edge.
- **Shape:** radii of 6, 10 and 14 px, and pills for chips and toggles. Larger radius for larger, floating elements.
- **Depth:** a soft violet-black shadow for floating panels; a violet glow only on the active primary control.
- **Pins:** small dots zoomed out; from street level, a pin shows the number of free points, or the forecast percentage, inside a dark ring.
- **Forecast rings:** three rings (15, 30, 60 min) in the station panel, filled with the violet gradient; the word under each ring takes the status colour.
- **Controls:** segmented control for the arrival time (Now, 15, 30, 60 min); multi-select chips for connectors; a fast-charger chip.
- **Icons:** thin stroke icons, drawn inline; the brand mark in the top bar is a violet-gradient tile with a white pin and bolt (the current favicon).

---

## 7. The map

- **Tiles:** OpenStreetMap raster tiles, free and without a key.
- **Dark theme:** the tiles are inverted, rotated in hue, desaturated and darkened with a CSS filter (`invert(1) hue-rotate(180deg) saturate(0.2) brightness(0.72) contrast(0.95)`), which turns the standard map into a night map.
- **Light theme:** the tiles are mostly greyscale (`grayscale(0.9) contrast(0.9) brightness(1.05)`).
- **Violet wash:** a layer with `mix-blend-mode: color` sits **between the tiles and the markers** (z-index 250). It tints the streets violet while the pins above keep their true status colours.
- **Why this way:** a branded map without a paid tile provider, and markers whose colours are never altered by the tint.

---

## 8. Dark and light themes

- **Default:** dark. On a first visit the app follows the device setting (`prefers-color-scheme`); after that, the visitor's choice is saved in the browser (`localStorage`, key `belib-theme`).
- **No flash:** a small script in `index.html` sets the theme before the page draws, so a light-mode visitor never sees a dark flash.
- **Light theme, "lavender daylight":** background `#f7f5fc`, white surfaces, text `#1c1530`, a deeper violet (`#7c3aed`) for contrast, and darker status colours (section 4.3).
- **Browser bar colour:** `theme-color` is midnight (`#100b1d`).

---

## 9. Motion

- One easing curve, `cubic-bezier(0.22, 1, 0.36, 1)`, and three durations: 140 ms (small state changes), 240 ms (panels), 700 ms (long transitions).
- Motion answers the visitor: a panel opening, a selection, the map flying to a station. Nothing moves on its own except the loading state.
- **Reduce Motion** is respected: animations are switched off when the device asks for it.

---

## 10. Words and tone

- **French and English,** chosen with a switch and saved in the browser (`belib-lang`). Numbers follow the language: `0,024` and `34 %` in French, `0.024` and `34%` in English.
- **Plain, driver-centred words:** "If you arrive in 30 min: 84%, very likely", "Fast only (43 kW+)", "Often out of service".
- **Honest limits, said in the interface:** forecasts ignore the connector filters, and the panel says so; the monitoring page names the job to check when something is late.
- **Errors give direction:** what happened and what to do, never a vague apology.

---

## 11. The monitoring page

The page at `/monitoring` (section 21 of the project guide) follows its own, quieter rules, because it is read by the person running the system, not by drivers.

**Principles**
- It reads like a short report: a one-sentence verdict first ("Everything is running…" or "2 checks need attention: the model and the data."), then the evidence.
- The quality chart is the main element. Its title is the finding, written from the data ("…the model's error was 1% lower than the best simple rule").
- **The one bold element** is the band between the model line and the better simple rule: violet where the model is better, rose where it is worse. The band is literally what the model adds.
- The three checks (model, data, live feed) sit in a narrow ruled column; the training log is a plain table. Clicking a night in the chart or the table selects it in both.

**Deliberately absent:** cards for everything, an icon in every block, gradient headings, glows, glassmorphism, entrance animations, all-caps labels, big-number stat tiles. Hierarchy comes from type size and weight and from hairline rules.

**Colour on this page:** neutral surfaces; violet only for the model line and its band; green and rose only for the small status marks.

---

## 12. Name and logo (in progress)

Nothing in this section is applied in the app yet. The repository, the Render services, the web addresses and the Python package keep their current names; only the visible brand would change.

### 12.1 Why rename

"Belib'" is the brand of the City of Paris charging network. An independent app using it in its name could look official and raises a trademark question. The README already states that the project is not affiliated with Belib' or the Ville de Paris.

### 12.2 Names considered

| Name | Outcome | Reason |
|---|---|---|
| Belib' Forecast | Current name | Clear, but borrows the network's brand |
| EVIO | Dropped | An electric-charging company and app called EVIO already exists in Europe (EVIO – Electrical Mobility, Portugal), with real-time charger availability: same field, same feature |
| **LIBRE** | Working name | From the driver's everyday question « Est-ce que cette borne est libre ? »; no charging app found under this exact name (the closest, LIBREO Fleet, is a different name for a business product). "Libre" is an ordinary French word, so it would be hard to protect as a trademark; acceptable for a portfolio project |

Taglines: **Know before you charge.** · secondary: *Move freely. Charge intelligently.*

### 12.3 Symbol: from a geometric L to a cursive L

| Exploration | Idea | Outcome |
|---|---|---|
| B-pin with a pulse (for Belib' Forecast) | A B inside a location pin, with a signal | Dropped: the signal glyph felt busy; the wish was a simple, electric letter |
| Geometric L (three directions) | The Electric L (L with a plug), the Moving L (one leaning stroke), the Connected L (an L framing a dot, like a free charging bay) | The Connected L was the strongest geometric option; kept for reference |
| **Cursive L** (three directions) | The Signature (open bowl over the top), the Moving Line (one even line), the **Electric Flow** | Chosen direction |

**The chosen symbol: a pointed-pen cursive L.**
- One continuous stroke: hairlines going up, a full stroke coming down, leaning forward.
- It starts from a **small round terminal** at the top, which is the charging point, part of the letter rather than an added icon.
- At the foot the stroke loops, like a car changing direction, then runs out along a long baseline that lifts at the end, like the road ahead.
- It must work in plain black on white first; in colour, the stroke takes the violet gradient and the terminal takes lavender.

### 12.4 Wordmark: three typographic options

The first wordmark (geometric Sora) contrasted too much with the handwritten L. Three options were drawn, all checked in black on white first:

| Option | Typeface | Character |
|---|---|---|
| Elegant serif | Cormorant Garamond Medium | Editorial; same thick-and-thin contrast as the L, but upright |
| Soft humanist sans | Alegreya Sans Regular | Most readable and modern; the quietest companion for the L |
| **Custom hybrid** (recommended) | Cormorant Garamond Italic Medium, customised | Same slant and contrast as the L; the L's rising baseline runs into the first letter; the dot of the i is the L's round terminal; the e ends on a hairline that echoes the road |

**Decision pending:** the final choice between the three, and a visual check that the hybrid lockup does not read as "Llibre" (a slightly larger gap fixes it if needed).

### 12.5 Draft logo rules

- Clear space around the logo at least the height of the wordmark's x.
- Below 24 px, use the favicon version, drawn with heavier hairlines.
- Never set the wordmark in a script font, stretch the L or recolour the terminal in a status colour (green, amber and rose stay for availability).
- In colour, only the terminal and the dot of the i take the accent; the word stays one colour.

### 12.6 Where the work lives

The SVG files (symbol, horizontal and stacked logos, app icon, favicon, one-colour versions) and the design boards are kept outside the repository until the choice is made.

---

## 13. Not applied yet

- [ ] Choose the wordmark, then apply the name and logo in the app: page title and description, top bar, favicon, social preview.
- [ ] Unify the two violet gradients: the interface uses `#a855f7 → #7c3aed → #5b21b6`, the logo brief `#8B5CF6 → #A855F7 → #C4B5FD`.
- [ ] Update the comment at the top of `styles.css`, which still describes the earlier charcoal-and-lime direction.
- [ ] Screenshots of both themes, desktop and phone, and of the monitoring page, for the README and the case study.
