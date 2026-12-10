# Paper Send · Mint — WorkoutTracker design system

Visual rules for every screen of WorkoutTracker (Federico's climbing training app, React Native/Expo). Apply them to any new screen, mockup or component unless told otherwise. Reference screens: Home (light + dark) and New workout (light + dark).

The look: a poster on paper, inspired by grainy, gradient-heavy illustration. Huge condensed type with a chromatic offset, a blurred liquid gradient "melting" out of the headline, frosted cards floating on top, and **mint as the only action colour**.

---

## 1. Core principles (never break)

1. **One poster headline per screen**: the most meaningful word on that screen (week focus, workout name, block name), huge, uppercase, condensed, with the chromatic shadow.
2. **One melt per screen**: a blurred liquid gradient behind/below the headline, as if the letters are melting. Top area only.
3. **Content lives in frosted cards** that float over the gradient.
4. **Mint = action.** Only actions, trained/completed states and the active tab are mint. No other accent for buttons.
5. **Pink = homework / coach-assigned**, nothing else.
6. **Film grain covers the entire screen**, cards included.
7. **Small labels are monospace, uppercase, widely tracked**, like credits on a poster.

---

## 2. Colour tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `paper` | `#F2F1F0` | `#0E0C12` (+ radial glow `#1A1622` at top) | screen background |
| `ink` | `#121014` | `#F1ECE4` | text, outlines |
| `mint` | `#8AD6A2` | `#8AD6A2` | primary buttons, trained state, active tab, "+" chips |
| `mintDeep` | `#2F9E63` (as text on paper: `#2A7A4E`) | `#8AD6A2` | focus rings, "today" ring, progress fill, status text |
| `onMint` | `#121014` | `#121014` | text/icons ON mint, both modes |
| `pink` | `#C93D72` | `#FF7AA8` | homework only |
| `blockBlue` | `#4B6BFF` | `#4B6BFF` | category dot for warm-up blocks |
| `textMuted` | `#3D3644` | `#CFC7DA` | secondary body text |
| `label` | `#4A3F55` | `#B9B0C6` | mono eyebrows / field labels |
| `hairline` | `rgba(18,16,20,.12)` | `rgba(255,255,255,.10)` | dividers |
| `card` | `rgba(250,250,252,.84)`, border `rgba(255,255,255,.75)` | `rgba(20,17,26,.72)`, border `rgba(255,255,255,.09)` | cards, backdrop blur 14 |
| `iconCircle` | `#121014` | `#1D3527` | round icon backgrounds (icon itself mint) |
| `tabBar` | `rgba(242,241,240,.94)` | `rgba(14,12,18,.92)` | frosted tab bar |

**Melt colours:** mint `#5FD08A` / `#6FDC98`, electric blue `#2B3CFF` / `#3A46FF`, violet `#7A2BD8`. No red or orange in this system.

---

## 3. Typography

**Archivo** (variable, width 62–125, weight 300–900) for everything except labels.

| Role | Spec |
|---|---|
| Poster headline (screen focus word) | 82px, weight 900, width 62%, uppercase, letter-spacing −0.02em, line-height 0.82 |
| Headline input (workout name) | 58px, same style; placeholder "UNTITLED" |
| Card title | 22–44px, weight 900, width 70–78%, uppercase |
| Numbers (grades, counts, dates) | weight 900, width 75% |
| Greeting / nav title | 15–26px, weight 800 |
| Body / list items | 13–16px, weight 600–800 |

- Long focus phrases wrap one word per line ("POWER / ENDURANCE"). Size the headline for the longest word (~9 letters fit at 82px in a 390pt-wide screen).
- **Chromatic shadow** on poster headlines:
  - Light: `-3px 1px #2F9E63 @90%`, `3px -1px #2B3CFF @85%`
  - Dark: `-3px 1px #8AD6A2 @85%`, `3px -1px #5060FF @90%`, plus `0 0 28px` mint glow @35%

**JetBrains Mono** SemiBold (600), 10–11px, uppercase, letter-spacing 0.06–0.14em for eyebrows, spec rows, field labels, day letters and status text.

---

## 4. Texture & gradient

- **Grain:** greyscale fractal-noise tile (~220px). Light: multiply @ 4.5%. Dark: overlay @ 3% (halved 2026-11-11, halved again 2026-12-05). On top of everything, never intercepts touches.
- **Melt:** two tall rounded pills (≈120×300, radius 60) in mint and blue, rotated ±8–12°, starting just under the headline, flowing into a wide pool (mint left, blue right, violet bottom). Blur 26–30px. Dark mode: opacity .85 so it glows.
- Lower content sits on plain paper; don't repeat the melt further down.
- **Home (2026-12-10, Federico):** plain paper, no melt or gradient behind it (the full-height melt of 2026-12-05 is gone). Light paper is a neutral off-white (`#F2F1F0`), no longer khaki. The weekday at the top is plain ink; the green/blue colour edge belongs to the workout's name (see Home workout below).

---

## 5. Components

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

**No tab bar (2026-12-10, Federico):** the bottom tab bar is gone for everyone. Home is Plan (with a plan) or Home (without one). The initial at the top right of home opens Settings, whose first rows are Classes (the coach's class calendar; an athlete's week of classes), Design (coaches) and New sequence (the home's old "+ Sequence"). Classes and Design have a Back button at the top left (`hooks/useGoBack.ts`: back to where they were opened from, home if nothing). Only the minimised workout bar stays at the bottom, above the safe area.

**Home workout (2026-12-10, Federico, from the Athlete Plan screen canvas):** straight on the paper, no card box. Mono "Workout 2 of 12" with the minutes on the right, then the workout's name as the poster with the colour edge, as big as fits in two lines (40–82pt, `utils/posterFit.ts`, never "…"). Under it the workout as one column split by time: a 14pt bar per part with 6pt gaps, as tall as its minutes (3pt a minute, the column capped at 340, never under 44), the part's name at the foot of its bar (first part Archivo 800 21pt ink, the rest 17pt `#5E5866`) and its detail right-aligned on the right edge in 10pt mono (first part: its description; the rest: minutes). Bar colours are the block type's colour (`utils/adaptations.ts`) toned to a tinted grey: the first part dark (HSL S .22 L .38), the rest light (S .18 L .72); on dark paper it flips (`utils/timeColumn.ts`). Then the Also today S&C row, the New-feature row and the Start bar ("N blocks · M min"). Homework sits under the workout.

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

- Base frame 390×844 pt, side gutters 16–22, status bar 54. Screens scroll vertically.
- Content above a fixed add bar or footer gets 110–130px bottom padding.
- Screen order: status → top bar (greeting or nav + icon buttons) → mono eyebrow + poster headline → specs row → floating cards → section headers + more cards.
- Leave 40–64px between the headline and the first card so the melt shows through.

### Reference: Home screen content order
Greeting "Hi, {name}" + "+ Sequence" + settings → eyebrow "This week's focus" + headline (e.g. TECHNIQUE) → specs (week X of Y, dates, days left) → Homework card → Today's sequence card (blocks list) → Start workout CTA → "Your training plan" section → Timeline card (dates, progress, week pill, 6-week grid, legend) → tab bar.

### Reference: New workout screen
Nav bar → headline name input → settings card (Based on dropdown, Homework) → "Blocks · N" section → block cards (first open, rest collapsed) → sticky "+ Add block".

---

## 7. Dark mode

Same layout, tokens swapped per the table. Mint never changes, and text on mint is always `#121014`. Hard offset shadows become mint glows, pink lightens to `#FF7AA8`, and icon circles become `#1D3527`.

---

## 8. Accessibility

- Body text ≥ 4.5:1 contrast; the label colours above pass. Never put light text on mint.
- States differ by fill AND outline weight, not hue alone (trained = filled, today = thick ring, homework = pink ring + legend label).
- Real buttons/inputs with labels; icon-only buttons get accessibility labels; visible focus ring in mintDeep.

---

## 9. React Native / Expo implementation

```ts
export const theme = {
  light: {
    paper: '#F2F1F0', ink: '#121014', mint: '#8AD6A2', mintDeep: '#2F9E63', mintText: '#2A7A4E',
    onMint: '#121014', pink: '#C93D72', blockBlue: '#4B6BFF', textMuted: '#3D3644', label: '#4A3F55',
    hairline: 'rgba(18,16,20,0.12)', card: 'rgba(250,250,252,0.84)', cardBorder: 'rgba(255,255,255,0.75)',
    iconCircle: '#121014', tabBar: 'rgba(242,241,240,0.94)', grainOpacity: 0.09,
  },
  dark: {
    paper: '#0E0C12', ink: '#F1ECE4', mint: '#8AD6A2', mintDeep: '#8AD6A2', mintText: '#8AD6A2',
    onMint: '#121014', pink: '#FF7AA8', blockBlue: '#4B6BFF', textMuted: '#CFC7DA', label: '#B9B0C6',
    hairline: 'rgba(255,255,255,0.10)', card: 'rgba(20,17,26,0.72)', cardBorder: 'rgba(255,255,255,0.09)',
    iconCircle: '#1D3527', tabBar: 'rgba(14,12,18,0.92)', grainOpacity: 0.06,
  },
  melt: { mint: '#5FD08A', blue: '#2B3CFF', violet: '#7A2BD8' },
  radius: { card: 26, cta: 30, button: 21, input: 16, addBar: 22 },
  font: {
    poster: 'Archivo-ExtraCondensedBlack', title: 'Archivo-CondensedBlack',
    body: 'Archivo-SemiBold', bold: 'Archivo-ExtraBold', mono: 'JetBrainsMono-SemiBold',
  },
};
```

- **Fonts:** load with expo-font. If the variable font is awkward, use static cuts (Archivo ExtraCondensed Black for posters, Condensed Black for titles, JetBrains Mono SemiBold).
- **Melt:** simplest is a pre-rendered blurred PNG per mode placed absolutely behind the headline. Alternative: expo-linear-gradient shapes under an expo-blur `BlurView`.
- **Cards:** expo-blur `BlurView` (intensity ~40, tint light/dark) with the card colour on top.
- **Grain:** small tiled noise PNG in an absolute overlay with `pointerEvents="none"` and the grainOpacity above.
- **Chromatic headline:** render the text three times stacked: mint copy offset (−3, 1), blue copy offset (3, −1), ink copy on top.
- **Glows:** iOS `shadowColor` mint with radius; on Android use a blurred image behind the element (Android shadows can't be coloured reliably).

---

## 10. Don'ts

- No second action colour (no blue, pink or grey filled buttons).
- No more than one poster headline or one melt per screen.
- No flat grey dark-mode cards without blur; no pure `#000` background.
- Don't limit the grain to the background; it covers everything.
- No red/orange in gradients; the palette is mint, blue and violet.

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
- Home (athletes without a plan) is a `PaperScreen` like Plan: greeting row, "Your next workout" + the workout's name as poster, cards, pinned Primary CTA.
- Coach tab: outlined icon tools, "Your athletes · N" + COACH poster. The athlete detail, its timeline and the block review follow the theme (no more forced dark).
- Always dark (`PaperDark`): the class calendar (calTheme) and the media screens: video player, coach feedback recorder, feedback viewer, spray wall photo editor.
- The minimised workout bar follows the theme on every screen except the class calendar (no tab bar since 2026-12-10).
- **No red or yellow anywhere** (2026-11-22, Federico): inside the scope the old `C.red` reads as ink and `C.yellow` as the muted label colour (big yellow numbers as ink). Old red/yellow fills (time's up, fell, stop) become the neutral alert chip `C.alertFill` (#CFC7DA, ink outline, dark text). Homework counts are pink: filled = overdue, outline = pending. Only exceptions: the spray wall's own hold colours (start / finish) and route colour chips (the gym's boulder colours on a running screen's notes, e.g. Blue · Green · Yellow · Red).
- The melt sits behind the headline only; on list screens it is clipped to the header so lists sit on plain paper.


### Coach athlete page and workout builder (design chat, 2026-11-22)

Built from the design chat's "Coach desk · Athlete page" and "Workout builder" mock-ups, adapted to what the app has.

- **Athlete page** (`components/coach/AthleteDetail.tsx`): the melt and a poster of the athlete's first name (full name under it when it has a space), mono eyebrow "{plan} · week N of 6", chips (plan dates, days left, flash colour), then Role, Active and a mint New workout. Sticky pill tabs Overview / Stats / Templates / Videos (selected = ink fill). A tab mounts the first time it's opened, so Templates and Videos only read Appwrite when the coach looks.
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
