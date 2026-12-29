# Paper Send · Mint — WorkoutTracker design system

Visual rules for every screen of WorkoutTracker (Federico's climbing training app, React Native/Expo). Apply them to any new screen, mockup or component unless told otherwise.

**Source of truth since 2026-12-10:** the canvas "Athlete Plan Screen" (https://claude.ai/artifact/RwyQ5w9cPUZRnrCeeiEfrs), its Home boards (Home1–Home8) and its type scale board ("Sizes on one screen"), plus the melt recipe ("MELT · la receta"). The athlete Home is built from it (`components/home/day/`). Screens not redesigned yet keep the older look described further down (condensed posters, frosted cards); move them to these rules when they're redesigned.

The look: a poster on paper. One big name per screen, in purplish black, with a liquid melt pouring into it from an edge; everything else small and quiet on the paper. Grain over everything.

---

## 1. Core principles (never break)

1. **Hierarchy first.** Each screen has ONE level-1 thing: the most important thing on it (the workout or class name on Today, the next thing on Coming up, the number or the project on the coach's climbing card). Right under it, one level-2 line says when / where. Everything else is level 3 or 4.
2. **The melt points at level 1** (Federico, 2026-12-10: "the melt directs attention to the most important thing"). One melt per screen, only on level 1, running into the letters from an edge.
3. **Content sits straight on the paper** on the redesigned screens: no frosted cards on Home. Older screens keep their cards until redesigned.
4. **Ink is the main colour** (`#1D1430`, a purplish black): text, the Start bar. **Mint** means progress and play (the play circle, a "better than last time" chip, a halo). **Violet** (`#3A1572`) marks now / next. **Blue only lives inside the melt.**
5. **Links are ink mono capitals, underlined.** No blue links.
6. **Pink = homework**, nothing else. **No red or yellow** anywhere.
7. **Film grain covers the entire screen.**
8. **Each step in the type scale is a real step:** at least 1.25× the size, or a change of weight or case (§3).

---

## 2. Colour tokens

`theme/paper/tokens.ts` (`usePaper()`).

| Token | Light | Dark | Use |
|---|---|---|---|
| `paper` | `#F2F1F0` | `#0E0C12` (+ radial glow `#1A1622` at top) | screen background |
| `ink` | `#1D1430` | `#F1ECE4` | text, outlines, the Start bar |
| `heroInk` | `#1C1430` | `#F1ECE4` | the level-1 name's letters |
| `violet` | `#3A1572` | `#C3A8FF` | now / next: "In 2 days", the next day's dot and line |
| `muted` | `#5E5866` | `#B9B0C6` | level 3 "rest", mono lines, later days |
| `mint` | `#8AD6A2` | `#8AD6A2` | the play circle, progress, the next day's halo, "▲" chips |
| `meltRim` | `#9CD9B2` | `#9CD9B2` | the melt's rim and the level-1 outline |
| `rail` | `rgba(29,20,48,.14)` | `rgba(255,255,255,.14)` | the week rail, quiet bars |
| `railDot` | `rgba(29,20,48,.25)` | `rgba(255,255,255,.28)` | a day with nothing planned |
| `outline` | `rgba(29,20,48,.25)` | `rgba(255,255,255,.28)` | secondary outlined buttons |
| `dim` | `rgba(29,20,48,.4)` | `rgba(0,0,0,.55)` | behind a sheet |
| `mintDeep` | `#2F9E63` (as text on paper: `#2A7A4E`) | `#8AD6A2` | focus rings, older screens' status text |
| `onMint` | `#1D1430` | `#1D1430` | text/icons on mint |
| `pink` | `#C93D72` | `#FF7AA8` | homework only |
| `textMuted` / `label` | `#3D3644` / `#4A3F55` | `#CFC7DA` / `#B9B0C6` | older screens' secondary text and labels |
| `hairline` | `rgba(29,20,48,.12)` | `rgba(255,255,255,.10)` | dividers |
| `card` | `rgba(250,250,252,.84)`, border `rgba(255,255,255,.75)` | `rgba(20,17,26,.72)`, border `rgba(255,255,255,.09)` | older screens' frosted cards |

**Melt colours** (inside the melt only): violet `#7B35D5` → electric blue `#313BFB` → ink `#1C1530`; lilac halo `#8C72EA`; mint rim `#9CD9B2`; mint threads `#A9E2BE` → `#8ED4A8`.

**Bar tones** (time column): the block type's colour (`utils/adaptations.ts`) toned to a tinted grey, HSL(its hue, S .22, L .38) for the part that comes now, HSL(hue, S .18, L .72) for the later ones (dark mode flips: now light, later dark). `utils/timeColumn.ts` `barTone`.

---

## 3. Typography: the type scale

**Archivo** (static cuts in `assets/fonts`, `scripts/design-system/make-fonts.py`) and **JetBrains Mono** SemiBold.

| Level | Spec | What |
|---|---|---|
| **L1** | Archivo Black (900), capitals, as big as fits the width (max 345pt) in at most 2 lines; 56–96pt (when 2 lines can't reach 56, a name of 3+ words takes a third line, anything else shrinks just enough to fit); line height .9 | the one name on a screen; the only text with the melt; one per screen. Today up to 96, Coming up and the coach's climbing card up to 66, the day card up to 76 (the canvas sizes) |
| **L2** | Archivo Light (300), capitals, 16pt, +4 tracking | when / where, right under L1 ("8:00 AM · TREPA"); centred under a centred L1 |
| **L3** | Archivo ExtraBold (800): 21pt ink for what comes now, 17pt muted for the rest | block names in the column, day names on the rail, project names |
| **L4** | JetBrains Mono capitals, 10–11pt, +1.2–1.4 tracking, `muted` | minutes, descriptions, labels, dates, links (ink, underlined) |
| **Action** | Archivo ExtraBold 18 on the ink Start bar, a mono line under it | Start workout / Start class |
| **Secondary** | Archivo Bold 15, outlined pill (1.5px `outline`) | Start on an "Also today" row, "I can't today" |

- **The step rule:** two levels next to each other differ by ≥ 1.25× in size, or in weight or case. No near-misses (17 next to 18).
- L1 widths come from the font's advance widths (`utils/heroFit.ts` `fitHero`), so the size is known before layout and the melt is drawn to it.
- **L1 letters** (`components/home/day/HeroName.tsx`): ink with a thin mint outline outside the letters (canvas: stroke ~2.6px `#9CD9B2`), a mint halo (0 0 3px mint @70%) and a blue glow under them (0 3px ~9px `rgba(70,56,240,.6)`).

**Older screens** (until redesigned): poster headline 82px Archivo ExtraCondensed Black with the chromatic shadow (light `-3px 1px #2F9E63 @90%`, `3px -1px #2B3CFF @85%`), headline input 58px, card titles 22–44 Condensed Black, mono eyebrows 10–11px.

---

## 4. Texture & the melt

- **Grain:** greyscale fractal-noise tile (~220px). Light: multiply @ 4.5%. Dark: overlay @ 3%. On top of everything, never intercepts touches.
- **The melt** (canvas "MELT · la receta"): a soft fluid mass coming from an edge of the screen and running into the level-1 name, like wax off a candle.
  - The mass: a vertical gradient violet `#7B35D5` → electric blue `#313BFB` → ink `#1C1530`, darkest where it touches the letters; edges softened (blur 1.6).
  - A lilac haze `#8C72EA` around it (blur ~10).
  - A soft mint rim `#9CD9B2` on its lower edges: a wide glow inside the mass (16px, blur 5, 80%) and the line itself (6px, blur 1.5).
  - Mint threads falling like smoke into the letters (a wide glow 12px blur 6 @40% and a thin core 3.6px blur 2.4 @80%), fading to transparent blue where they meet the name.
  - A dark blur (`#1C1430` @80%, blur 6) where it soaks into the letters.
- **Shapes** (`utils/meltShape.ts`, fitted to the name's box):
  - **Today:** a curtain from the top of the screen into the centred name, touching it twice with an arch between (`curtainMelt`).
  - **Coming up:** a band along the top edge that sweeps right and falls into the end of the first line; when the second line is much longer, into the gap beside the first line (`sideMelt`).
  - **The day card:** a shallow lip along the card's top edge dipping into the title (`lipMelt`).
- **Drawing it** (`components/home/day/HeroMelt.tsx`): react-native-svg (its Gaussian blur works on iOS and Android), so it ships in an EAS update, no native module. It is drawn at half size and scaled up on both platforms: react-native-svg renders each of its seven blurred layers into a bitmap the size of the whole drawing (iOS too), and with a melt on almost every screen that made screens slow to show (2026-12-16). Every layer is blurred, so half size looks the same. Only 36 pt of the drawing goes above the top; on iOS a plain view in the gradient's first colour carries the mass 400 pt up, so a pull-to-refresh shows more of it. Keep new melts to one per screen. It scrolls with its page. The status bar text is light while the melt is under it.
- Below level 1 the page is plain paper.
- **Older screens** keep the blurred mint/blue pills melt behind the poster headline until redesigned.

---

## 5. Components

### Home (2026-12-10, `components/home/day/`)

**Start bar** (`StartBar`): 64pt pill filled in ink, the label (Action) with a mono line under it ("8:00 AM · TREPA", "3 BLOCKS · TREPA"), a 48pt mint circle with the play icon on the right. Pinned above the page dots. While a workout is minimised it reads "Back to your workout".

**Time column** (`TimeColumn`, Federico's favourite): the session as one column split by time. One 14pt-wide bar per part (radius 7, 6pt apart), its height by minutes (a part never shorter than its name's line, `utils/timeColumn.ts`); the part's name at the FOOT of its bar (L3 now / rest); what's in it on the right edge (L4, right-aligned, max 150pt). The first part (now) gets its description, the rest their minutes. The column takes the room between L2 and Start (180–380pt).

**Week rail** (Coming up): a 2pt `rail` line, one 58pt stop per day from today to Sunday. Today: 12pt ink dot, muted name, "TODAY · TREPA". The next thing: 16pt violet dot with a 4pt mint halo, ink name, violet mono line ("IN 2 DAYS · 8:00 AM"), chevron. Later: 12pt dot outlined 2pt in ink, muted name. A day with nothing: a 6pt `railDot`. Tap a day: its card.

**Day card** (sheet): slides up over the dimmed page (`dim`), top corners 30, a handle, the day's name as L1 (up to 76) with the lip melt, L2 "IN 4 DAYS · HOME", the column, then that day's actions. Swipe down, tap above it or go back to close.

**Next row** (Rest / Done): a mono "NEXT", a date block (32pt Black violet day number over the mono weekday), the name (20/800) and a 14/600 muted line ("Tomorrow · From your coach · Trepa"), then the link "SEE WHAT'S COMING UP".

**Toggle** (the coach's climbing card on a phone): a pill of two 36pt segments, 1.5px border at 15%, the picked one filled with ink.

**The initial** (top right of every Home page): a 36pt paper circle with the athlete's initial in Archivo Black 16. Opens Settings. Athletes have **no tab bar**: Classes (My week), New sequence and the rest live in Settings.

**Links:** L4 ink, underlined ("SEE COLOURS AND WALLS", "ADD A TASK").

### Forms and coach cards (Federico, 2026-12-10: "no se entiende desde el celular")

Three rules for every form, sheet and coach card on a phone. First used on the plan form (`components/TrainingPlanModal.tsx`) and the Next workout card (`components/coach/PlanCard.tsx`).

**1. Hierarchy: one thing per level.**
- One title per screen: the nav bar's (on a card, its headline).
- Sections with `SectionHeader` (mono label + ink rule): THE PLAN, SESSIONS, WARM-UP, S&C.
- Each setting reads top to bottom: its **name**, then **one line of help** that says what the current choice does (it changes with the choice: "Right after the session's first block."), then its **control**.
- What's missing to save is one line under the nav bar ("To save: pick at least 1 Push exercise."); Save stays off until then. Delete goes last, at the bottom of the page.

**2. Alignment: one left edge.**
- Everything starts on the 16pt gutter; on iPad and web the content column is at most 640 wide, centred.
- The options of one choice have **equal widths**: one row (2–3 options) or a grid of 2 columns (4 or more), with the `Options` component (`components/paper/Options.tsx`: picked = ink fill, the rest outlined, 44pt tall, an optional mono line and colour dot). Never chips that wrap wherever their text ends.
- Switches and Swap buttons sit on the right edge of their row.
- Things in an order are numbered rows (mono 01, 02…): the names start on one edge after the numbers; a remove or Swap button sits on the right edge.
- On a phone a card's actions stack: the main one at full width, the others in equal halves under it.

**3. Typography: three sizes for the text around the controls.**
- **Mono capitals 10.5** (L4): section headers, labels, numbers, a preset's cycle.
- **13**: help, details and notes (Archivo SemiBold, `textMuted`); option labels and Swap (ExtraBold).
- **17 ExtraBold ink** (L3's size for "the rest"): a setting's name, a step's name.
- Components keep their own sizes (text inputs 15, buttons 14/800, the nav bar title 16, a card's condensed headline 30); nothing else in between.

**Spacing:** 22 between settings, 4 from a name to its help, 12 from the help to its control.

**A form on a phone is a full-screen page**, not a floating card: `presentationStyle="fullScreen"`, its own `SafeAreaProvider` (a Modal is its own native window), the insets on the page, the nav bar (Cancel · title + mono status · Save) at the top.

### The block form (Federico, 2026-12-29: intuitive, aesthetic, well organised, no UX errors)

`components/blockForm/` writes a block of any type: a new one, or "Edit block" in the library (S&C has no form: its exercises are picked in the workout). What can be tested lives in `utils/blockForm.ts` (canvas "New block form redesign"). The three rules above, plus:

**Order.** The name first: big, and the only thing required (mono `REQUIRED`; a text that can stay empty says `OPTIONAL`). Then how it runs, what the athlete sees, and what's for the coach. A type only shows settings its own screen reads.

**The help line says what happens now**, also when a setting is off or empty: "No limit. The clock counts up until Sam taps Done.", "None. Sam gets an empty note box." With the athlete's name; "you" when they change their own workout; "the athlete" when it's nobody's.

**One control per kind of answer**, 44 tall, on the row's right edge or under it:

| Answer | Control |
|---|---|
| A number | `NumberPill`: − value + with its unit. Held down it keeps going; the value can be typed ("45", "1:30", "2 min") |
| On or off | `PaperSwitch`. What it needs (how long, which days) appears under it only while it's on |
| One of a few | `Options` under the name |
| One of many, on a phone | `ChoicePill` with the current one: it opens the same `Options` under the row |
| Something made elsewhere (a sequence, a question) | `PillButton`: Choose / Change, Write one / Remove |
| A text | `GrowBox`: grows with what's written, the page scrolls and never the box |

**Add / Save.** Outlined until there's a name, mint from then on, and never dead: without a name it goes to the name and says "Give it a name first." with an ink "!" (no red). While it saves: a spinner in the button. If it can't be saved: a line under the bar with what happened, that nothing was lost, and what to press. A name that's already in the library is said under it, with "Use that one".

**Leaving** asks only when something was written, and the safe answer is the filled one ("Keep editing"). The question is drawn on the page, not in a Modal of its own (two Modals closing at once strand a blank screen on iOS).

**After Add** the block is ringed in mint for 3 s where it landed (`NewBlockRing`), scrolled to if it's out of sight; its settings don't open again.

**On a phone** (and any window under 900): one page, one column; Back and Add always at the top.

**On the Mac: the whole window** (`WidePage`, Federico: "make use of the big screen"). Left, the workout with the new block dashed in its place and the minutes with it (300 wide). Middle, the name across and the settings in two columns (three from about 2120). Right, the athlete's phone, live (`AthletePhone`): the workout's own screens with what's written so far, on the moment being changed (Before Start, While it runs, At the end). Under 1480 the workout goes, under 1160 the phone. "Add to workout" never sits where "Send" does, and for half a second after the form closes presses do nothing: a double click can't send or close the workout.

What a block says before Start is written once, in `utils/blockIntro.ts`, for the workout and for that phone: change it there.

### Older screens (until redesigned)

**Primary CTA** (Start workout): height 60, radius 30, mint fill, 2px ink border, onMint text 18/800, leading 30px ink circle with a mint play triangle.
- Light shadow: hard offset `0 6px 0 ink`.
- Dark: mint border, shadow `0 6px 0 #2F9E63` + `0 0 40px` mint @45%.

**Small mint button** (Start, Save): height 42 (in nav bars ~34), radius 21, mint fill, 1.5px border (light ink / dark mint), onMint text 14/800. Dark adds a soft mint glow.

**Ghost button** (Pick a day, Add): transparent, 1.5px border ink @35% (dark white @30%), radius 16–21. In dark mode "Add" uses a mint border and mint text.

**Icon buttons** (settings, menu, more): 40px circle, 1.5px ink border.

**Card:** radius 26, padding 18, 16px side margin, 12px between cards, frosted (see tokens).
- Homework card: pink border @35–40% plus a pink eyebrow with a graduation-cap icon.

**Section header:** mono label followed by a 1.5px ink rule filling the row, e.g. `YOUR TRAINING PLAN ————`.

**Specs row:** two columns of 10px mono uppercase under the headline (left: week/dates, right: days left/status), key values in italic.

**List rows:** 34px iconCircle with a mint icon, label 16/700, hairline dividers, mono index (01, 02).

**Settings rows:** icon circle, bold title + muted one-line description, trailing control (select with chevron, or Add ghost button).

**Text input:** height 48, radius 16, fill ink @6% (dark black @35%), 1.5px border ink @18% (dark white @12%), focus border mintDeep.
- Headline inputs: borderless huge type with a 2px ink underline; the placeholder uses the chromatic shadow.

**Stepper:** pill 52 high, 1.5px ink border; "−" left, value centred (28px condensed 900), "+" right on mint fill.

**Switch:** 54×32, 1.5px ink border, white knob with ink border; on = mint (dark adds glow).

**Collapsible block card:** drag handle (2×3 dots @45%), 10px category dot, mono category eyebrow, condensed uppercase title, 34px chevron circle (open = mint filled, closed = outline). Body separated by a hairline.

**Sticky add bar** ("+ Add block"): dashed 2px border (light `#2A7A4E`, dark mint), radius 22, height 58, mint tint fill, mint "+" chip. Sits on a fade from transparent to paper.

**Timeline / calendar grid:** 30px circles.

| State | Look |
|---|---|
| To come | 1.5px ring, ink @30% |
| Trained | mint fill + ink border (dark: mint border + glow) |
| Today | 2.5px mintDeep ring |
| Homework | 2px pink ring |

- Progress line: 6px track, mintDeep fill (dark: mint + glow).
- "Week 1 of 6" pill: ink background + mint text (dark: `#1D3527` + mint).

**Tab bar** (coaches only since 2026-12-10): 88 tall, frosted, hairline top. Tabs: Home, Plan, Classes, Design. Active tab has an ink label and its icon sits on a mint rounded square.

**Scroll rail (scroll hint on long screens):** fixed to the right edge, inside the 16px gutter, from just below the headline to just above the tab bar.
- Parts, top to bottom: the vertical mono label "SCROLL" (9px, tracked .32em), a 1.5px track (ink @28%, dark white @25%), and a small down chevron.
- Hint state (before the user's first scroll): a mint "drip" thumb (6×24, radius 3, 1.5px ink border; in dark a mint border + glow) falls down the track and fades, looping every 2.4s. The chevron bobs in time with it.
- After the first scroll: the label and chevron fade out, the drip stops, and the thumb becomes a live position indicator. Never show the hint again once the user has scrolled (store a flag).
- Section ticks: 8px ink marks on the track at each main section (Homework, Sequence, Training plan). Tapping one scrolls smoothly there; each needs an accessibility label ("Jump to homework").
- Reduced motion: no drip or bob, just a static thumb.
- Only on screens taller than the viewport, one rail per screen.

**Nav bar (editor screens):** "Cancel" text button · centred title with a mono status line in mintDeep (e.g. "CREATING · UNSAVED") · "Save" small mint button. 1.5px ink rule beneath (dark white @18%).

---

## 6. Layout

- Base frame 393×852 pt (the canvas phone), side margins 24 on Home (16 for cards), status bar 54. Every screen, modal and sheet respects the safe-area insets (project rule).

### The athlete Home (canvas Home1–Home6)

Two pages swiped sideways, page dots at the bottom (Today · Coming up). The initial top right. No tab bar. (The third page, Stats, moved to the coach's athlete page on 2026-12-12; see the coach section.)

- **Today** (Home1 class day, Home2 workout day): L1 the class's workout name or the workout's name, centred, the curtain melt on it; L2 "8:00 AM · TREPA" (a class) or "TODAY · TREPA" (their own time); the time column; "Also today" rows (the split-off S&C, other workouts that day) with an outlined Start; the "New in this workout" row; the day's actions ("I can't today" / "Short on time"); the Start bar.
- **Today, nothing planned** (Home3): L1 REST, L2 "NOTHING PLANNED TODAY", the Next row, "SEE WHAT'S COMING UP". All done today: L1 DONE, L2 "{NAME} · DONE". A class without a workout yet: L1 CLASS, L2 the time, "Your coach will add the workout for this class." Plan paused: L1 PAUSED, L2 "BACK ON {DATE}".
- **Coming up** (Home4b/Home5b/Home6): mono "THIS WEEK · 1 OF 3 DONE", "In 2 days" (28/800 violet), L1 the next thing's name with the side melt, L2 its time or place and minutes, mono "REST OF THE WEEK", the week rail; then the next-session tasks, homework, the training plan (week, days left, pause, S&C patterns, the day grid), cardio, Conditioning basics.

### Reference: New workout screen
Nav bar → headline name input → settings card (Based on dropdown, Homework) → "Blocks · N" section → block cards (first open, rest collapsed) → sticky "+ Add block".

---

## 7. Dark mode

Same layout, tokens swapped per the table. Mint never changes, and text on mint is always `#1D1430`. On Home the bar tones flip (now light, later dark) and violet lightens to `#C3A8FF`. Hard offset shadows become mint glows, pink lightens to `#FF7AA8`, and icon circles become `#1D3527`.

---

## 8. Accessibility

- Body text ≥ 4.5:1 contrast; the label colours above pass. Never put light text on mint.
- States differ by fill AND outline weight, not hue alone (trained = filled, today = thick ring, homework = pink ring + legend label).
- Real buttons/inputs with labels; icon-only buttons get accessibility labels; visible focus ring in mintDeep.
- The level-1 name is fitted to the width, so it ignores the phone's text size setting (`allowFontScaling={false}`) and is read as a header; the melt is decoration, hidden from screen readers.

---

## 9. React Native / Expo implementation

- **Tokens:** `theme/paper/tokens.ts` (`usePaper()`, `usePaperStyles()`); fonts in `fontFiles`, loaded in `app/_layout.tsx`. `font.black` (Archivo Black) for L1 and big numbers, `font.light` (Archivo Light) for L2, `font.bold` (ExtraBold) for L3 and actions, `font.mono` for L4.
- **L1:** `HeroName` + `fitHero` (`utils/heroFit.ts`). React Native has no text stroke: the outline is eight mint copies a hair off in each direction under the ink, the halo and glow are text shadows on copies beneath.
- **Melt:** `HeroMelt` + `utils/meltShape.ts` (react-native-svg filters: Gaussian blur, clip path, gradients). No pre-rendered images, no Skia.
- **Time column:** `TimeColumn` + `utils/timeColumn.ts`; parts from `summarizeColumn` (`utils/workoutSummary.ts`) and `columnParts` (`utils/dayHome.ts`).
- **Grain:** small tiled noise in an absolute overlay with `pointerEvents="none"` (`PaperBackground`).
- **Older screens:** the chromatic headline is the text three times stacked (mint copy offset (−3, 1), blue copy offset (3, −1), ink on top); cards use a frosted colour; glows are iOS `shadowColor` mint.

---

## 10. Don'ts

- No second level 1 or second melt on a screen; no melt on anything but level 1.
- No blue outside the melt: no blue links, no blue buttons.
- No filled buttons in other colours: the main action is the ink Start bar with its mint circle, secondary actions are outlined.
- No frosted cards on the redesigned screens; no pure `#000` background.
- No red or yellow; pink only for homework.
- Don't limit the grain to the background; it covers everything.
- No size steps under 1.25× between neighbouring levels.

---

## 11. Rolling out to the old screens (`theme/paper/legacy.tsx`)

The old screens are written against the dark palette `C` (utils/theme.ts) and static `StyleSheet`s. To move an area to Paper Mint without rewriting every style:

- Swap `import { C } from "@/utils/theme"` for `useC()`, and `const styles = StyleSheet.create({…})` for `const sheet = paperSheet((C, P) => StyleSheet.create({…}))` + `const styles = useSheet(sheet)` in each component.
- Wrap the area in `<PaperScope>`. Inside it the old keys map to Paper tokens for the current light/dark mode (bg → paper, textPrimary → ink, green → mint…), green fills become mint, full-width green buttons become outlined pills, and system text becomes Archivo (big numbers condensed black, small uppercase labels JetBrains Mono). Outside the scope the same components keep the old look, so shared pieces don't change on screens that weren't redesigned.
- `P` (the Paper theme, null outside the scope) is for Paper-only tweaks: `...(P && { borderRadius: 26 })`. `CustomButton` becomes the Primary CTA, and `TopBar` the nav bar (`poster` = the block's name as the poster headline).
- Text/icons on a filled colour use `C.onAccent` (never `C.bg`); homework uses `C.homework`.

First area done this way: the athlete workout flow (workout overlay, every block, rest timers, the summary, the jump rope cardio session).

Since 2026-11-13 the whole app runs inside one `<PaperScope>` (app/_layout.tsx), so every screen follows the Paper light/dark theme:

- Screens opened from Settings or the coach tools use `SubScreenHeader`: a 40px outlined back button, the mono subtitle as eyebrow and the screen title as the poster headline with the melt behind it. Screen roots use `ScreenGradient`, which is `PaperBackground` (paper, dark glow, grain) inside the scope.
- Home (every athlete, since 2026-12-10) is the day-based Home of §6, with or without a plan.
- Coach tab: outlined icon tools, "Your athletes · N" + COACH poster. The athlete detail, its timeline and the block review follow the theme (no more forced dark).
- Always dark (`PaperDark`): the media screens only: video player, coach feedback recorder, feedback viewer, camera. Since the restyle (2026-12-12) the class calendar (calTheme = the paper palette) and the spray wall route editor with its level step are on the paper.
- The tab bar (coaches) and the minimised workout bar follow the theme on every screen.
- **No red or yellow anywhere** (2026-11-22, Federico): inside the scope the old `C.red` reads as ink and `C.yellow` as the muted label colour (big yellow numbers as ink). Old red/yellow fills (time's up, fell, stop) become the neutral alert chip `C.alertFill` (#CFC7DA, ink outline, dark text). Homework counts are pink: filled = overdue, outline = pending. Only exceptions: the spray wall's own hold colours (start / finish) and route colour chips (the gym's boulder colours on a running screen's notes, e.g. Blue · Green · Yellow · Red).
- The melt sits behind the headline only; on list screens it is clipped to the header so lists sit on plain paper.


### Coach athlete page and workout builder (design chat, 2026-11-22)

Built from the design chat's "Coach desk · Athlete page" and "Workout builder" mock-ups, adapted to what the app has.

- **Athlete page** (`components/coach/AthleteDetail.tsx`): the melt and a poster of the athlete's first name (full name under it when it has a space), mono eyebrow "{plan} · week N of 6", chips (plan dates, days left, flash colour), then Role, Active and a mint New workout. Sticky pill tabs Overview / Stats / Templates / Videos (selected = ink fill). A tab mounts the first time it's opened, so Templates and Videos only read Appwrite when the coach looks.
- **Stats tab, climbing card** (`components/coach/ClimbingStatsCard.tsx`; was the athlete Home's Stats page, canvas Home7/Home8, moved 2026-12-12, mockup https://claude.ai/artifact/XetA4qkEAWx23j2evWtdEF): first on the tab, above the Stats card. Route exploration: L1 "14 POINTS" with L2 "LAST SESSION · 7 DEC", the "▲ 3 PTS VS LAST TIME" mint chip, "Last climbed 2 days ago, on Monday. …", points per session (ink = latest), tops / hardest top / walls, "SEE COLOURS AND WALLS", then "WHAT THEY NOTICED · LAST 5 SESSIONS" (canvas https://claude.ai/artifact/BBjnWtB6Wmj2qyjmmD76aN): the chips of the two questions after part 1, "Went wrong" with ink bars and "Went well" with mint bars, one row per chip picked (name 15, a 10pt bar for the sessions it came up in, the count in Black), their latest note under each list; side by side when the card is wide enough. Project bouldering: L1 the project's name, L2 "Next time, …", its keys, the notes, the other projects. Then "5 classes left in their package of 8". L1 keeps the mint outline and glow but no melt (the page has its own). Words talk about the athlete. Phone: the toggle, opening on the last session's block. Wide: both as two cards side by side, the package line under them on the paper.
- **Overview**: wide (≥1200) = left column training plan, next workout, timeline, recent activity; right column (360) athlete, homework, jump rope cardio. One column (iPad portrait, phone): homework first.
- **Training plan** is an inverted card (ink on light paper, light on dark: the opposite scope inside; its sheets go back to the app theme with `PaperAppTheme`): mint mono title, week + dates, S&C / mobility chips, big "Workouts done / built / this week" numbers with bars. **Next workout** is its own card outlined 2px in ink: mono category, the block on its own line, the exercises under it, a ⇄ Swap pill per row, the note "Swap only changes this workout…", Edit details + Create workout N.
- **Wide layout** (≥900): no COACH poster; the roster has its own "Athletes · N active" head and is grouped "Pending homework first" / "Everyone else"; the coach tools sit in the athlete header's top row. Phone keeps the COACH poster on the roster screen.
- Cards: frosted, radius 28, mono ink title; buttons are pills (mint = the action, ink outline = the rest).
- **Builder** (`components/AthleteWorkoutBuilder.tsx`): a full page on paper. Top row "‹ Back to {athlete}", Copy to athletes and Save to library (ghost, wide; under ⋯ on a phone), and a mint "Send to {athlete}" ("Save" when editing or in the library). The name is the headline input with the melt, mono eyebrow and chips (plan slot, blocks, flash, homework due). Each block card gets a footer: a pink "Move to homework" / "In homework · undo"; a homework block is outlined in pink. Under the blocks: the homework deadline stepper and "Move the whole workout to homework".
- Not built from the mock-ups (no data or would cost reads): the 14-day readiness chart (the athlete card keeps today's check-in), the left nav rail (the app's tab bar does that), per-block minutes and the workout's total time.

### New-feature intros (Federico, 2026-11-28 and 2026-12-08)

- Slides in this order: there's a new feature → its name → why → how to use it.
- They show in the **workout preview, before starting** (a "New in this workout · <feature> · see how it works" row above Start, and the slides first when Start is tapped), never as a screen that appears a second after the workout's first block. `components/FeatureIntros.tsx`: add a `FeatureIntro` to `FEATURE_INTROS`. Seen once per phone (`feature-intro-seen:<key>`), athletes only.

### Block intro and phone builder (Federico's mock-ups, 2026-11-25)

- **Block intro** (`components/BlockIntro.tsx`, the "idle" screen before a block starts): under the workout's header (see Workout header), the block name as a poster up to 82pt, the melt filling the screen from half way down the poster to the bottom, the block's extras (notes card, task, boulder list…) scrolling in between, then a mono meta line ("4 MIN · 6 ROUNDS · NOSE IN · MOUTH OUT") and the **Start bar**. A coach note of one short line (≤ 48 characters) joins the meta line (`utils/blockIntro.ts`); a longer one keeps its notes card.
- **Start bar** (`StartBar` in `components/paper/Buttons.tsx`): 64pt pill filled in ink (light paper in dark mode), the label with a mono line under it, a mint circle with the icon on the right. Also used for the builder's "Add block", the block sheet's "Done" and to end a running part (with the mint offset, see Running screen).
- **Phone builder · spine** (`components/coach/BuilderSpine.tsx`, iPhone width only; iPad keeps the card grid): the blocks hang off a vertical line of numbered nodes (ink filled; homework = pink ring). Each card: adaptation dot + mono "TYPE · N MIN" (estimated from the block's settings, `utils/builderSpine.ts`), the name, the note's first line, and a "Homework · due …" (pink) chip. Tap = open the block; long-press = reorder. The suggested warm-up hangs off a "+" node above them. Header chips add the total minutes and the flash grade with its colour dot; "The workout" rule shows the total minutes on the right.
- **Workout header** (Federico's Project bouldering design 2026-12-08, for **every** block; `components/WorkoutHeader.tsx`): the block's clock as a wide **timer pill** on the left (a bar fills behind the time; tap = pause; beeps at 0:00), then 44pt round buttons: **Back**, ⋯, minimise, close; under them a **thin line with one segment per block**, the current one filling as the block runs. No "Block 02 / 03" label. An untimed block (or one not started) has no pill and the buttons sit on the right. Back goes one step back inside the block, else to the previous block: a block registers its step with `useHeaderBack(fn)` (`null` hides it), and `TopBar`, `BlockIntro` and `ActiveScreen` draw no back button of their own. Then the main-block switch pill at 36pt with 14pt text.
- **Running screen** (`components/ActiveScreen.tsx`, Federico's mock-up 2026-11-25, the warm-up at 1:22): under the workout's header, a title row (the block's name in 22pt condensed, a mono meta such as "8:00 TOTAL" on the right; Back is the header's), the instruction card, the timer dial as big as the room left allows (`fitDialSize`), and the Start bar with the mint offset that ends the part ("Done", "I'm warm"), with "NEXT · …" on its mono line. Long notes scroll inside the top 30% of the screen. Content such as the spray wall viewer (or the breathing circle, with no dial) takes the room instead and the dial drops to 150. Used by free session and route exploration's warm-up, breathing and part 2.
- **Film button and the steps' fade** (Federico, 2026-12-23): a Free session block with the coach's **Record video** on shows Project bouldering's green circle (`BigCircle`) over the Done bar, 110–220pt by the room left, and "2 clips saved for your coach" under it; beside the count-up dial with no time limit, and 72pt at the bar's left when a sequence's wall fills the screen. Long steps end in a 96pt fade into the paper with an arrow down (`StepScroll`), gone once everything is read. Every `ActiveScreen` has the fade.
- **Instruction card on running screens** (`BlockNotes` with `compact`): every step at once in a frosted card (radius 22), numbered 1, 2… in 22pt ink circles (a single step has no number), 15pt body text, key phrases (numbers, *starred* text) in bold green. Colour chips can sit under a step (`chips`, by step index): a pill with a dot and the name; a struck chip (dashed, crossed out) is a colour to leave alone. This is the card's look only; which kind of instruction goes where is still being decided.
- **Block sheet** (mock-up "Expanded"): "Block 02 of 03" + Rename, the name as a poster with the melt, a "Trains ● Mental" pill (the adaptation), the block's settings in a card, an Own / Homework segmented pill (homework = pink), "Note for {athlete}" with Edit, Delete block, and the Done bar. An S&C block's "Add exercise" closes the sheet so the exercise library shows.

### Timers (Federico, 2026-11-25)

Every timer uses one look: the 1 on 1 off ring, `TimerRing` in `components/IntervalVisuals.tsx`. The ring fills as time passes (`ringFill(total, left)`); its colour comes from the phase (`timerColor`): work / hang / a block's own clock = mint, rest = muted, get ready = label grey, paused or time's up = ink. No red when time runs low.
- **Big (≥ 120 pt): the dial** (Federico's mock-up 2026-11-25; geometry in `utils/timerDial.ts`). The ring (14pt stroke at 260, scaling with the ring; mint arc on a faint track) inside 60 clock ticks, every 5th longer: the ticks the arc has reached are ink, the rest faded. Inside the face: the phase as a small mono caption ("WARM-UP · LEFT", "REST", "PAUSED"), the clock in poster digits ("1:22", 104pt at 260, smaller when a longer clock wouldn't fit) and a round ink button with a mint pause icon under it. "Then: …" sits under the dial. Used for free session, route exploration part 2, the 4x4 / S&C round / warm-up rests, 7/3s (rests and get ready), the S&C timed hold, intervals and jump rope cardio.
- **A block's time limit is the header's timer pill** (2026-12-08), not a ring: exploration session, every route exploration part, spray wall, free session with a limit, project bouldering, sequence, warm-up, 4x4. The block starts it (`useBlockTimer().start({ total })`, or `{ at }` to resume) and reads it with `useBlockSecondsLeft()`. Phase timers (rests, intervals work and rest, S&C holds) keep their rings.
- Small (42–92 px, clock only): the rests beside a title (project, spray, sequence).
- Logging screens (route exploration part 1, exploration session) used `TimerBar` from 2026-11-25; since 2026-12-08 their clock is the header's timer pill too.
- **Every timer must be pausable** (Federico, 2026-11-25). No exceptions: block time limits, rests, get-ready countdowns, holds, top-bar chips and the summary's "closing in". Pass `paused` and `onTogglePause` to `TimerRing`: tapping the ring pauses / resumes. Paused = ink ring (big: the caption reads "Paused" and the button shows play; small: a play badge in the corner). The dial's button is the pause button and the whole dial is tappable, so a big ring gets no second Pause button beside it. Paused timers send no background notification and don't beep.
- Code: count against `usePauseClock()` (`hooks/usePauseClock.ts`, logic in `utils/pauseClock.ts`) instead of `Date.now()`, and pass `clock.real(endsAt)` to the alert hooks. The workout's shared rest (`startRestTimer`) pauses through `useRestPause()` (`utils/blockTimer.ts`).

## 12. The Home style on every screen (restyle, 2026-12-12)

Federico's canvas "Apply Home style to all screens" (batches 1–5), built in one PR. What every screen now follows:

- **The name guides.** Level 1 (L1) is the screen's purpose or its most important thing ("Exercises", "2 classes", "1 problem", the athlete's name), level 2 a thin line under it.
- **Sub-screens: `ScreenTop`** (components/paper/ScreenTop.tsx): Back circle, mono screen name, L1 with the side melt, L2; `action` = one round button (+ New…), `right` = anything else; `width` / `maxWidth` for a Mac's pane. It sits under the SafeAreaView top edge and draws the melt under the status bar; while any ScreenTop is focused the status bar is light (a module counter keeps it light when a sheet with its own top closes over one).
- **On the paper, no cards.** Rows with hairlines, sections with a mono name over a 1.5 ink rule (`SectionRule` / coach `cardSheet.headerRow`), outlined pills and circles, picks in ink (`Options`), the ink **Start bar** as the main action. Nothing white on white.
- **Forms = §5** (nav bar with Cancel · title + mono status · mint Save pill). Quick questions = **`PaperSheet`** (handle, outlined close, mono sub, pinned footer above the bottom inset).
- **Sticky pill tabs** (`PillTabs`) on the coach's athlete page; an overlay copy fades in when the in-flow tabs reach the top.
- **Hold colours toned** (shown small: dots, thin bars, never a filled button): orange #CE8546, blue #517ABE, green #458C56, yellow #E3BB64, red #B14D50, black = ink. Block colours on bars use `barTone()` (utils/timeColumn.ts).
- **The workout** (batch 2): top row of 40 circles with the block pill (outlined) or the timer pill (ink edge, mint fill); block start = Today's layout (centred name, curtain melt); inside a block L1 = what you do now (side melt). One timer per screen; jump rope and 1 on 1 off show the TimerRing dial in the middle and the count left with a dot per series (`CountLeft`). Steps as swipe cards before a part (`StepDeck`), a numbered list while it runs (`StepList`). Attempts as numbered boxes (`AttemptBoxes`: Top mint, Fell outlined, Now ink edge, to come dashed).
- **Classes** (batch 4a): the week grid tells states apart by fill, outline, dashes and hatching (yours mint, open ink outline, full hatched, pending dashed mint, coach away light hatch); 24 h times.
- **Media stay dark** in the dark tokens (REC dot mint, light bar with ink text); the route editor and Add video are on the paper.
- **The coach's "Their home" tab** (board 3a, `components/home/AthleteHomePreview.tsx`): the athlete's two Home pages, Today and Upcoming workouts, side by side at phone size (scaled to the pane), built from their rows the way their Home builds them (`components/home/day/todayShared.tsx` is the shared part; `PageFrameContext` gives the pages a phone's size). Read-only.
