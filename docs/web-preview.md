# Web preview: cheap visual checks without the iOS simulator

Threads use this to check a visual change in the cloud before handing a branch to
Federico. It runs the Expo **web** export at phone size (390x844) in Playwright and
prints the screen **as text**. Screenshots are allowed here (web build only), at
most 1-2 per check. The no-screenshot rule for the iOS simulator still applies.

## Commands (cloud container, from the repo root)

```sh
npm ci                                         # once per container
CI=1 npx expo export -p web --output-dir dist  # ~10 s (re-run after every code change)
node scripts/web-preview/check.mjs /auth       # print the screen as text
```

Playwright and Chromium are preinstalled in the cloud container (do not run
`playwright install`). `dist/` is gitignored.

Useful flags for `scripts/web-preview/check.mjs`:

| Flag | What it does |
| --- | --- |
| `--tree` | accessibility tree (buttons, headings, inputs, sliders) instead of plain text. Best for "is the button there / labelled right". |
| `--click="Text"` | click the element with that exact text first (repeatable, in order). |
| `--dark` | dark mode. |
| `--wait=3000` | wait longer after load (default 1500 ms), e.g. for data from Appwrite. |
| `--shot=/path/x.png` | also save one screenshot of the viewport (`--full` for the whole page). Save it in the scratchpad, not the repo. |
| `--login` | sign in first (see "Screens behind login"). |

Output ends with an `## Errors` section when the page threw or logged errors.
Known noise: the `401 (Unauthorized)` from Appwrite when nobody is signed in, and
React error #418 (hydration mismatch from the static export), which the script
already hides.

Cost per check: one export (~10 s once warm, ~1 min cold) plus ~4 s and roughly
1-2 KB of text per screen. A screenshot adds an image to the context, so use the
text first and take a screenshot only for layout, colour or spacing questions.

## Reaching a screen

The route is the file path under `app/` without the `(group)` folders:

- No login needed: `/auth`, `/reset-password`, `/OnBoarding`, `/paper-preview`
  (every Paper Mint component on one screen, the best place to check a component change).
- Behind login (the tab screens): `/` (home), `/plan`, `/schedule`, `/classes`,
  `/library`, `/exercises`, `/settings`, `/push-log`, `/my-workouts`,
  `/workout-library`, `/workout-log`, `/past-workouts`, `/past-projects`,
  `/my-sequences`, `/sprayWall`, `/sprayWallBuilder`, `/exerciseProgress`, `/design`.
  Without a session they redirect to `/OnBoarding`.
- Modals, sheets and later steps: open the screen, then `--click="Button text"`
  (repeat the flag for several taps).

### Screens behind login

The web build talks to the **live** Appwrite project (the endpoint is hardcoded in
`components/AppWrite.js`). Signing in needs a **test account** that Federico has
approved, passed as environment variables, never committed:

```sh
WEB_PREVIEW_EMAIL=... WEB_PREVIEW_PASSWORD=... node scripts/web-preview/check.mjs /plan --login
```

The script also sets the local "intro seen" flag (browser only), so you land on the
real screen. The session is saved in `dist/.web-preview-auth.json` and reused, so
only the first run creates an Appwrite session. A signed-in home may show the
"How are you feeling today?" check-in over the screen: do not answer it, it saves data.
The team has a demo test account (`demo_account`); ask Federico for the credentials
in the thread, never commit them. Do not tap buttons that save, start or delete
anything while signed in: those write to live data. Ask Federico before any check
that would.

For a component that lives on a logged-in screen, a cheaper route is to put it on
`app/paper-preview.tsx` (temporarily, in the branch) and check it there.

## What the web build cannot show, and what to use instead

| Not on web | Use instead |
| --- | --- |
| Notch, Dynamic Island, status bar, safe areas (insets are 0 on web) | Code review: every new screen, modal and sheet uses `useSafeAreaInsets` / `SafeAreaView` (project rule). Federico checks on the simulator. |
| Camera, video recording, microphone | Code review + "Pruebas en teléfono real" doc. |
| Push notifications | "Pruebas en teléfono real" doc. |
| Real loss of internet, background/foreground | "Pruebas en teléfono real" doc. |
| Haptics, keep-awake, native date and wheel pickers, gestures (drag lists, swipe) | Simulator by Federico; on web they are no-ops or look different. |
| iOS vs Android differences | Simulator / real phone. |

Small layout differences from iOS are normal (fonts render slightly differently,
shadows and blur are approximations). Trust the web preview for text, order,
presence of elements, colours and rough spacing, not for pixel-exact layout.
