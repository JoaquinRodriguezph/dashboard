# Dashboard

My personal dashboard: a Chrome startup page and an installable Android app (PWA).

- **Dailies** (the main focus): a checklist that resets at local midnight, with optional
  links, **grouped by difficulty** (Hard → Medium → Easy) plus a **Hygiene** group,
  **weekday schedules**, and **steps** that break a vague daily into concrete actions
- **Points and a daily target:** every daily and task is worth points; today's score is a
  ring next to Dailies ("45 / 60 pts") with a small celebration when you reach the target.
  The target is fixed, or a percentage of the points scheduled that day
- **A reward loop:** spend points in your own **reward shop**, **level up**, surprise
  **bonus** points, a weekly **streak freeze**, a **morning recap**, and instant feedback
  on every tick (flying points, a buzz on Android, an optional soft chime)
- **Statistics page:** a heatmap of your days, streaks, week/month totals and a 30-day chart,
  from a history that saves every day
- **To-Do:** one-off tasks with optional due dates, as a sorted **list** or a **month calendar**,
  with a searchable history of **completed** tasks
- **Day titles and vacation days:** name any day ("Baguio trip"), and take days off without
  losing your streak
- **Weekly major goal:** one goal per Sunday-to-Saturday week, a Sunday reminder, a countdown, and history
- **Words of affirmation:** a new one each day in its own font, plus a "show another" button
- **Goals:** short-term and life goals in two tabs
- **Ideas:** things you could do, a "Pick one for me" button, and one-tap "send to To-Do"
- To-Do, Goals and Ideas **fold into one-line summaries**, so Dailies stays the centrepiece
- **Double exposure background:** your own photos combined like analog film exposed twice
  (pure pixel math, no AI), as the full-page background, with optional slow animation
- Greeting with your name, light/dark/system theme, JSON backup export and import
- Works offline. Data is saved on your device (`localStorage` + `IndexedDB`), and
  **syncs between your laptop and phone** through Supabase if you sign in

Built with Vite, React, TypeScript, Tailwind CSS v4, React Spring, dnd-kit, and (for the
optional live background) React Three Fiber.

---

## Run it locally

You need [Node.js](https://nodejs.org) (LTS).

```bash
npm install      # first time only: downloads dependencies into node_modules/
npm run dev      # starts a dev server at http://localhost:5173 with live reload
```

Other scripts:

| Command | What it does |
|---|---|
| `npm run build` | Type-checks, then builds the production site into `dist/` |
| `npm run preview` | Serves `dist/` locally, to test the real build (including offline mode) |
| `npm run typecheck` | Type-checks only |
| `npm run generate-icons` | Regenerates the app icons from `public/favicon.svg` |

> **Testing on your phone during development:** run `npm run dev -- --host` and open the
> "Network" URL it prints on your phone (same Wi-Fi). Note that data saved there is
> separate from the data on the deployed site (see "Where my data lives" below).

---

## Deploy to GitHub Pages

Deploys happen automatically. The workflow in `.github/workflows/deploy.yml` builds and
publishes the site every time you push to `main`.

**One-time setup:** on GitHub, open the repo, then **Settings → Pages**. Under
**Build and deployment → Source**, choose **GitHub Actions**.

After that:

```bash
git add .
git commit -m "Describe your change"
git push
```

Watch progress in the repo's **Actions** tab. When it's green, the site is live at
**https://joaquinrodriguezph.github.io/dashboard/**

**How the base path works:** GitHub Pages serves the site under `/dashboard/`, not `/`.
`vite.config.ts` reads the `GITHUB_REPOSITORY` variable (which GitHub Actions sets to
`JoaquinRodriguezph/dashboard`) and uses `/dashboard/` as the base. If you rename the
repo, the base path follows automatically.

---

## Set it as your Chrome startup page

1. In Chrome, open **Settings → On startup**.
2. Choose **Open a specific page or set of pages → Add a new page**.
3. Enter `https://joaquinrodriguezph.github.io/dashboard/` and click **Add**.

Optional: to make the **Home** button open it too, go to **Settings → Appearance →
Show home button** and enter the same URL.

(Chrome doesn't let you replace the *New Tab* page with a URL without an extension.)

---

## Install it on Android

1. Open `https://joaquinrodriguezph.github.io/dashboard/` in **Chrome** on your phone.
2. Tap **⋮ → Add to Home screen → Install** (Chrome may also show an "Install app" banner).
3. It now opens full-screen from your home screen, like a normal app, and works offline.

**Updates:** when you push a new version, the app downloads it in the background
and uses it the next time you open it.

---

## Layout

```
Laptop (≥ 1024px), up to 1600px wide
┌──────────── greeting · date · [🎲 re-roll] [theme] [⚙] ────────────┐
├─────────────┬──────────────────────────────┬────────────────────────┤
│ Affirmation │                              │ › To-Do  2 due today   │
│ Weekly goal │      DAILIES (centre)        │                        │
├─────────────┴───────────────┬──────────────┴────────────────────────┤
│ › Goals  3 short-term · 5 life │ › Ideas  14 ideas                  │
└─────────────────────────────┴────────────────────────────────────────┘
(› = collapsed; tap a header to open it)

Phone / tablet: one column
greeting → Dailies → To-Do → Affirmation → Weekly goal → Goals → Ideas
```

### Collapsible sections (`components/CollapsibleCard.tsx`)

To-Do, Goals and Ideas fold into a one-line header so Dailies gets your attention. Dailies
itself never folds.

- **Click or tap the header** to open or close it; the chevron turns. While closed, the
  header shows a summary: To-Do "2 due today · 1 overdue" (or "3 open" / "Nothing to do"),
  Ideas "14 ideas", Goals "3 short-term · 5 life" (goals not yet completed).
- **Remembered on this device**, like the theme. All three start closed. It's stored in
  `localStorage` under `dash.device` (through `getDevicePrefs()`/`saveDevicePrefs()` in
  storage.ts) and is **not** part of backups, so your phone and laptop can be laid out
  differently and importing a backup never changes the layout.
- **Accessible:** the header is a real `<button>` inside the `<h2>` with `aria-expanded`,
  so Enter/Space and screen readers work, with a visible focus ring. Closed content is
  `inert` (Tab skips it). The card's buttons (Pick one, Edit…) appear only while open.
- **Animation:** height + fade (~250 ms) with React Spring, using a one-row grid that springs
  between `0fr` and `1fr`, so the content never has to be measured. Off with reduce motion.
- **Reusing it:** `const [open, toggle] = useCollapsible('ideas')` (from `lib/settings.tsx`), then
  `<CollapsibleCard title="…" summary="…" open={open} onToggle={toggle}>…</CollapsibleCard>`.
  A new collapsible section also needs its name added to `CollapsibleSection` in `types.ts`
  and to `DEFAULT_DEVICE_PREFS` in storage.ts.

- On Sundays without a weekly goal, a small **"Set this week's goal"** chip appears under the
  greeting. Tapping it scrolls to the weekly goal card and focuses its input. It's small on
  purpose, so it never pushes Dailies down.
- **How one set of cards makes both layouts** (`App.tsx` → `Sections`): each section has an
  `area` in the registry (`sections/index.ts`). `ROWS` defines the laptop rows: main
  (left · centre · right) and bottom (Goals · Ideas). Each row is a grid and each area a
  flex column. On phones, both wrapper levels get `display: contents` (the wrapper boxes
  disappear), so every card joins one single list, and CSS `order` sorts them by `mobileOrder`.
- **Feedback and motion:** cards lift on hover; buttons, rows and tabs have hover, pressed
  (for touch) and keyboard-focus states (`components/buttonStyles.ts`, `Card.tsx`). List rows
  animate in and out and slide when reordered (`components/AnimatedList.tsx`). With the OS
  "reduce motion" setting on, all of this is switched off.

---

## The sections

### To-Do (`sections/todo/`, logic in `lib/todos.ts` and `lib/calendar.ts`)

- **List | Calendar | Completed:** a toggle at the top switches views, remembered on this
  device. All three show the same tasks in different ways.
- Add, edit, complete and **delete** tasks.
- **Completing a task:** it shows as ticked for a moment, then slides out of the list. An
  **Undo** toast stays for 6 seconds (`lib/undo.ts`, `components/UndoToast.tsx`).
- **Due date (optional):** the browser's own date picker (Android's calendar on the phone,
  Chrome's popup on a laptop) plus quick chips: *Today*, *Tomorrow*, *Next week* (the coming
  Sunday, since weeks run Sunday–Saturday), *No date*.
- **Sorting:** overdue first (oldest first, with a red bar and a red "2 days overdue" chip),
  then today, then upcoming (soonest first), then tasks with no date.
- **Friendly dates:** "Today", "Tomorrow", "Sat, Nov 7" (the year only if it's not this
  year), "1 day overdue". A finished task just shows its date. Labels update by themselves at
  midnight.

#### Completed view (`sections/todo/CompletedView.tsx`)

- Every finished task, grouped by the day you finished it, newest first, with its points,
  its due date and whether it was on time or late. The search box finds old ones.
- The date is saved on the task as `completedOn`, a **local** date.
- **Restore** (↺) makes a task active again and takes its points off the day you finished
  it. That day keeps its own target. If it would drop below that target (which can break a
  streak), you're asked first.
- **Delete** removes a task for good. The points it earned stay.

#### Calendar view (`sections/todo/TodoCalendar.tsx`)

```
 ‹      November 2026      ›  [Today]
  S   M   T   W   T   F   S
  1   2   3   4   5   6   7
  8   9  10  11  12  13  14
          ●                       ● filled green = you completed something that day
 15  16 [17] 18  19  20  21       ○ outlined = tasks due (up to 3, "+" for more)
  ○      ●○          ○              red outline + red number = overdue
 …
─────────────────────────────
 Tue, Nov 17 · Today
  ○ Submit report        ✎ 🗑
  ＋ Add task for Tue, Nov 17       (the due date is set to that day)
─────────────────────────────
 No date
  ○ Buy groceries        ✎ 🗑
```

- **‹ ›** change month (a short slide; none with reduce motion), **Today** jumps back.
  Today has an accent ring; the selected day is filled in.
- **Tap or click a day** to see its tasks below, where you can add (the date is preset),
  check off, edit (which can also move the date) and delete. Tasks without a date are in
  the **No date** list underneath, so nothing disappears.
- A selected day has two lists: what's **due**, and what you **completed** that day (a task
  shows on the day you finished it, not the day it was due).
- **Day titles and vacations:** titled days get a small blue corner mark, vacation days a blue
  background, and the month's titles are listed under the legend. Edit them here too.
- **Keyboard:** the selected day is the one Tab stop in the grid; **arrows** move by a day
  or a week, **Page Up/Down** by a month. Screen readers hear e.g. "Sunday, November 15,
  1 open task, overdue".
- **How the grid is made** (`lib/calendar.ts`, no library): find the Sunday on or before
  the 1st and list the next 42 days. Always 6 weeks, so the card doesn't change height from
  month to month. Local time, weeks start on Sunday like the weekly goal.
- **On a phone** the full month fits: each day is a ~45×44 px button, the recommended
  minimum for fingers.
- **Shared code:** both views use `TodoTaskList.tsx` for the rows, and `Todo.tsx` owns the
  data and the actions (check, edit, delete, add) and hands them to whichever view is showing.

### Goals (`sections/Goals.tsx`)

Short-term and life goals in two tabs. Add, edit, complete and delete; hide completed;
**Clear completed** deletes the completed goals *of the tab you're on* (it asks first).

### Ideas (`sections/Ideas.tsx`)

A place to dump things you could do.
- **Pick one for me:** the highlight hops between ideas for under a second, slowing down,
  then lands on one with a little pop ("How about this one?"). It prefers ideas you haven't
  sent to To-Do yet. With reduce motion, it shows the pick straight away.
- **Send to To-Do** (the list-plus icon): pick an optional due date and it becomes a To-Do
  task. The idea stays in the list, marked **"Added to To-Do"**.

### Dailies (`sections/dailies/`)

`Dailies.tsx` owns the data and actions, `DailyGroup.tsx` draws one tier or category and
`DailyRow.tsx` one daily.

#### Difficulty tiers (`lib/tiers.ts`)

- A daily's **points decide its tier**: **Easy** 1–10, **Medium** 11–25, **Hard** 26+.
  Change where Medium and Hard start in **Settings → Difficulty tiers**.
- They're listed **Hard → Medium → Easy**, each with a small label. Inside a tier the
  highest points come first. **Hard dailies stand out:** a warm bar on the left, a tinted
  background and a bolder title.
- **Reordering:** points decide the order, so you only drag (or use ↑/↓ in Edit mode)
  among dailies **with the same points**. The ⋮⋮ handle only appears when there's
  something to swap with. Only the handle starts a drag, so swiping elsewhere scrolls.
  Keyboard: Tab to a handle, **Space** to pick it up, **↑/↓** to move, **Space** to drop
  (Esc cancels).

#### Categories: Hygiene (`lib/categories.ts`)

- A daily can have a **category** instead of a tier. Pick it in the add/edit form: *By
  difficulty* or *Hygiene*. Hygiene dailies always appear in their own group below the
  tiers, whatever their points. Everything else about them works the same.
- Tap the group's header to collapse it (remembered on this device).
- **To add a category,** add one entry to `CATEGORIES` (id, label, icon, colour). The form
  and the group appear by themselves.

#### Weekday schedules (`lib/schedule.ts`)

- Each daily repeats **Every day**, on **Weekdays**, or on **Custom** days (S M T W T F S
  toggle buttons) in its edit form.
- A daily that isn't scheduled today is **hidden** and **doesn't count** toward today's
  possible points ("1 more daily isn't scheduled today"). In **Edit** mode they're listed
  under "Not today" so you can still change them.
- Dailies from before schedules existed have no `scheduleDays`, which means every day.

#### Steps for vague dailies (`StepsControl.tsx`, `StepsList.tsx`, `StepsEditor.tsx`)

A daily like "Job applying" is easier to start when it says exactly what to do. Give it
**steps**: text plus an optional link (e.g. "Search on LinkedIn" → linkedin.com/jobs,
"Apply to at least 2 positions").

- **Editing:** in Edit mode, open a daily's edit form; the **Steps** box below it adds,
  edits, deletes and reorders (↑/↓) steps, saved as you go. Hard dailies without steps
  show a hint: "Add steps to make this easier".
- On the row: a **"1/4 steps"** button and, under the title, the **next unchecked step**
  ("Next: Search on LinkedIn"), highlighted again inside the checklist.
- **Laptop:** hover the button and a popover opens after a short delay (350 ms). Click the
  button (or tick something) to **pin** it open. **Escape**, a click outside, or tabbing
  out closes it. With the keyboard: Enter opens it and focuses the next step.
- **Phone:** tap the button for a **bottom sheet** (a native `<dialog>`); tap outside,
  the ✕, or Back to close. (Which one you get depends on whether the device can hover:
  `lib/useCanHover.ts`.)
- **Ticking the last step ticks the daily itself**, with its points and the usual
  animation. Unchecking a step afterwards leaves the daily ticked (you did it). You can
  still tick the daily directly without doing every step.
- Step ticks are saved with the daily ticks and the date (`dailyChecks.steps`), so they
  **reset at midnight** together.

### Words of affirmation: the font (`sections/Affirmations.tsx`)

The affirmation has its own voice: **Playfair Display italic**, in **plum** (light mode,
`oklch(0.42 0.09 350)`) or **dusty rose** (dark mode, `oklch(0.85 0.07 350)`). Both are
tokens in `index.css` (`--affirmation`, used as `text-affirmation`), and the font is the
Tailwind class `font-affirmation`.

- **Bundled, not downloaded from Google Fonts,** so it works offline: the file comes from the
  `@fontsource/playfair-display` package. Only the one style that's used is included:
  italic, weight 400, Latin characters, as a single ~22 kB `.woff2`. It's declared with
  one `@font-face` at the top of `index.css`, pointing straight at that file.
- **Offline:** `woff2` is in the service worker's precache list (`vite.config.ts`), so the
  installed app has the font with no internet.
- `font-display: swap` shows the text immediately in a fallback serif (Georgia) and switches
  when the font is ready. The text uses `font-normal` because only weight 400 is bundled; a
  bolder weight would be faked by the browser.
- **Readable on the photo background:** contrast measured at 8.0–10.6:1 (the minimum is 4.5)
  over bright, dark and busy photos, in light and dark mode, on phone and laptop.
- When it changes ("show another"), it cross-fades as before.

---

## Points, the daily target, and history

### Points and the daily target

- **Every daily and every To-Do task has points** (a whole number from 0 to 999, default
  10). Set them in the small **pts** box when you add or edit an item; each item shows a
  "10 pts" badge.
- **Scoring:**
  - Ticking a daily adds its points to **today's score**; unticking takes them away.
  - Completing a task adds its points to the score of **the day you complete it**,
    whatever its due date. Un-completing it the same day takes them away.
  - Un-completing a task you finished on an **earlier** day leaves that day as it was
    (past days are final); the task simply becomes open again.
- **Daily target** (Settings → Daily target): the score that makes it a good day. Two modes:
  - **Fixed points:** the same target every day. Next to the box is a suggestion, 80% of an
    average day's dailies rounded to 5 (`suggestTarget()` in `lib/score.ts`). Not 100%,
    so a good day doesn't require every single thing; tasks can make up the rest.
  - **% of today's dailies** (e.g. 70%): the target is that share of the points of the
    dailies **scheduled that day**, so a lighter weekend gets a fairer target.
  - Each day's record stores the target that applied, so changing it later never rewrites
    the past. The ring and the history use the same function (`targetFor()` in
    `lib/schedule.ts`), so they always agree.
- **The ring next to Dailies** shows "score / target pts", counts up and down with a spring,
  and under the title says e.g. "3 of 5 done · 15 pts to go". The moment you first reach the
  target that day, the small burst plays, **once per day**: unticking and ticking again, or
  reloading the page, won't replay it (the day remembers `reachedAt`). With reduce motion,
  nothing animates.

### How the history is saved (`src/storage.ts` → "Score history")

- **One record per day with activity:** the date, every item you completed (its name,
  whether it was a daily or a task, its points, and the time), the total score, the target
  that applied that day, and whether you reached it.
- **The record *is* the score.** Ticking a daily or completing a task adds an item to
  **today's** record; unticking removes it. There's no separate number that could drift.
- **Snapshots:** each item's name and points are *copied* into the record when you complete
  it. Renaming, re-scoring or deleting an item later never changes a past day, and neither
  does changing the target: only today's record follows the current target.
- **Midnight:** only today's record is written (except when you restore an old to-do), so when the date changes, yesterday's
  record is final simply because nothing writes to it any more. Nothing has to run at
  midnight, which is why it works the same whether the app stayed open overnight or was
  closed for a week.
- **Missed days** (no activity) aren't stored. `history.getRange()` fills them in with
  score 0 when the statistics read them.
- **History starts** the day this feature was installed (`historyStart`); days before it
  don't count as missed, and older days can't be filled in.
- **Reading it:** all through storage.ts:
  - `history.getDay(date)`: one record, or null
  - `history.getRange(from, to)`: one entry per day from the history start up to today,
    missed days included
  - `history.getStart()`

### Statistics page (`#/stats`, `src/pages/StatsPage.tsx`)

Open it with the **chart button** in the top-right of the header; **← Dashboard** (or your
phone's back button) goes back.

- **Current streak / best streak:** days in a row with the target reached. Today doesn't
  break your streak until it's over: in the morning your streak still shows.
- **Streak freeze** ❄: one per week (Sunday–Saturday, not saved up). A missed day while a
  streak is going uses it automatically and the streak carries on. It saves exactly one
  day: two misses in a row still break it. The streak card says "Freeze ready this week"
  or when it was used, and the heatmap shows saved days in grey with a blue outline.
- **This week / this month** (Sunday–today, 1st–today): days the target was reached
  ("4 of 5 days"), average daily score (missed days count as 0), and total points.
- **Activity heatmap:** one square per day, one column per week (Sunday at the top):
  accent = target reached, light accent = some points, grey = missed, faint = before
  history started. Today is outlined. On a phone it scrolls sideways and starts at today.
  Arrow keys move between days.
- **Last 30 days:** a bar per day (accent if the target was reached, grey if not) with the
  target as a dashed line, which steps where you changed it.
- **Day details:** tap a square or a bar to see that day's score vs target and the list of
  what you completed, as it was then.

How it's built:
- **Routing:** the page is `#/stats`. The part after `#` never reaches a server, so
  refreshing works on GitHub Pages and offline, and opening the page adds a history entry
  so the phone's back button returns (`lib/useHashRoute.ts`).
- **Lazy-loaded:** `React.lazy`, so its code (~5 kB) isn't part of the dashboard's startup;
  it's precached for offline use.
- **No chart library:** the heatmap is a CSS grid of buttons and the bar chart is plain SVG
  drawn at its real width, so labels stay crisp on a phone. The maths (streaks, totals) is in
  `lib/stats.ts` as plain functions.

### Day titles and vacation days (`lib/dayNotes.ts`)

- **Title any day,** past or future: tap it on the Statistics heatmap or the To-Do calendar.
  Titles show in the day details, as a tooltip on the heatmap, and on the calendar.
- **Vacation days** pause your streak: they don't break it, don't add to it, and don't use up
  the weekly freeze. If you reach the target anyway, the day counts as usual. They're also
  left out of "5 of 7 days" and averages, and shown in soft blue. (A day saved by a *freeze*
  is grey with a blue outline.)
- **Mark a range** under Statistics → **Vacations**, for a future trip or one that already
  happened. Streaks are calculated from the history every time, so marking a past trip
  brings a broken streak back.
- They're saved apart from the score history (as `dayNotes`), which is never edited.

---

## The reward loop

Every part can be switched off in **Settings → Motivation**. Sound is **off** by default.
With your device's **reduce motion** setting on, nothing flies or bursts (bonuses and
level-ups still show, just without movement).

### Reward shop (`sections/Rewards.tsx`)

- **Points are also money.** Add rewards with a price ("Milk tea · 300 pts"). The card
  shows your **balance** = everything you've ever earned − everything you've spent.
- **Buy** asks "Spend 300 pts on Milk tea?" first; confirm and the balance counts down
  with a little burst and "Enjoy your Milk tea! 🎉".
- **Spending never changes your scores, history or statistics.** It only adds an entry
  to the **Spent** log (a snapshot: deleting or renaming a reward keeps the log as it was).
- The balance is calculated, never stored, so it can't drift. It can go **below zero**
  (e.g. you untick something after spending): it shows in red and you can't buy until
  it's positive again.
- **★ Save for** a reward to make it your goal. The Dailies card then shows e.g.
  **"120 pts to Milk tea"** (without a goal: the cheapest reward you can't afford yet).

### Levels (`lib/levels.ts`)

- Your level comes from **lifetime points** (spending doesn't lower it). Each level costs
  50 more than the one before: 100 to reach level 2, then 150, 200, …
- The Dailies card shows "Lv 4" with a small progress bar; the reward card says how many
  points to the next level.
- **Level-up:** a "Level 5!" card with a burst (and a fanfare if sound is on), **once per
  level**: the highest celebrated level is saved, so reloading or unticking and re-ticking
  never repeats it.

### Instant feedback on every tick (`lib/feedback.ts`, `components/FeedbackLayer.tsx`)

- **"+15" flies** from the checkbox into the score ring, which gives a little pulse.
- **Android phones buzz** briefly (`navigator.vibrate`; iPhones don't support it).
- An optional **soft chime**, made in the browser with the Web Audio API (no sound files).
- **Hard dailies** get a bigger celebration: a burst where you ticked, a bigger label, a
  longer buzz and a three-note chime.

### Bonuses (`lib/bonus.ts`)

- About **1 in 8 ticks** gives **bonus points** (half the item's points, at least 5),
  with a "Bonus! +10 pts" message.
- Bonuses are part of that day's score, so they count toward the target, the history,
  statistics and your balance. Day details show them as "+10 bonus".
- **Which ticks are lucky is decided by a hash of the item and the date, not by chance at
  the moment you tick.** Unticking and re-ticking gives the same answer, so a bonus can't
  be "fished for", and each new day gives everything a fresh chance.

### Morning recap (`sections/MorningRecap.tsx`)

The first time you open the dashboard each day: yesterday's score vs target, whether you
hit it, your current streak (and whether a freeze saved it), and how far the next reward
is. Close it with ✕. It shows **once per day on each device** (remembered in this
device's preferences, not in backups).

---

## Double exposure background

Upload a few of your own photos in **Settings → Double exposure background** and the app
layers them like a roll of film that was exposed twice, then uses the result as the
**background of the whole page**. It's done entirely on your device with canvas pixel math:
no AI, and nothing is uploaded anywhere.

- **Re-roll** (🎲 in the header, or the button in Settings) picks a new random seed: the same
  photos, arranged differently.
- **Color:** *Natural* (default, your photos' true colours), *Warm film*, or *Black & white*.
- **Sliders:** exposure, grain, light leak, vignette, misalignment, frame overlap.
- **Download JPEG** saves the full 1800×1200 frame.
- **Use as page background** turns the whole feature on or off. Off (or no photos) gives a
  calm gradient that follows light/dark mode.

### Readability without tinting the photo

On top of the photo sits a **neutral** layer: pure white in light mode, pure black in dark
mode (80% behind the greeting at the top, 58% further down). The cards are frosted glass
(88% opaque with a strong background blur). There's no colour tint and no CSS filter on the
photo, which is why the background is exactly the image in the Settings preview. Text
contrast was measured over very bright, very dark and busy photos, in both themes, on phone
and laptop: every text meets WCAG AA (4.5:1 for normal text).

### Background animation (Settings → Background animation)

| Setting | Default | What it does |
|---|---|---|
| Slow pan and zoom | on | The photo drifts and zooms very slowly (50 s cycle) |
| Living film grain | on | A faint layer of grain that flickers 8 times a second |
| Drifting light | off | A soft white glow moving slowly across the photo |
| Live double exposure | off | Your photos blend **in real time** with WebGL and slowly drift past each other |

How they stay cheap:
- **The first three are CSS animations** that only change `transform` (`.bg-anim` in
  `index.css`), which the GPU handles without repainting the page.
- **Live mode** (`three/LiveExposure.tsx`) is a React Three Fiber shader doing the same maths as
  the still image, every frame.
  - Its code (with three.js) is **only downloaded when you switch it on**.
  - It's capped at **30 fps** and renders at 1× pixel density.
  - The still photo stays underneath while it loads, or if WebGL isn't available.
  - The Settings preview shows the still version.
- **Tab hidden:** everything pauses (`<html data-hidden="true">` in CSS, and the live loop
  checks `document.hidden`).
- **Reduce motion:** nothing animates, and live mode isn't loaded at all.

### How the effect works (`src/lib/exposure/render.ts`)

It follows what physically happens to film:

1. **Frames.** Each photo is drawn *cover-fit* (filling the frame, cropping the excess) onto
   the same 1800×1200 canvas with a small random offset, rotation and zoom (more with
   *Misalignment*). *Frame overlap* shifts each frame sideways, like a film advance that
   didn't wind far enough. All randomness comes from a seeded generator (`random.ts`),
   so the same photos, settings and seed always give the exact same image.
2. **Light adds up.** Pixels are converted from sRGB to **linear** light (sRGB 0.5 is only
   about 21% of the light of 1.0) and the frames are **added together**, scaled by
   `exposure / √(number of photos)`. That's why bright areas of one photo wash over the
   other while dark areas let it show through, just like film.
3. **Before developing**, still in linear light:
   - a **vignette** multiplies the light down towards the corners
   - the **colour mode** applies (*Warm film*: ×1.08 red, ×0.84 blue; *Natural* and
     *B&W*: nothing)
   - a **light leak** (a soft glow from just outside one random edge) is *added*: white
     light in Natural and B&W, orange in Warm film
   - *B&W* then turns the light into brightness only (Rec. 709 weights)
4. **Developing.** A film "shoulder" curve, `1 − exp(−light)`, rolls off bright highlights
   smoothly instead of clipping them, applied equally to R, G and B so it can't shift colour.
   Then the result is converted back to sRGB.
5. **Chromatic fringing.** Red is sampled 2px to the right and blue 2px to the left, giving
   the subtle colour edges of a cheap lens (skipped in B&W).
6. **Grain.** One random value per pixel (the same for R, G and B, so the grain is
   monochrome), scaled by `v × (1 − v)`. That's zero in pure black and white and strongest
   in the midtones, like real film grain.

### Where the old brown tint came from

Before this update every image had a brownish cast. I measured the pipeline with a perfectly
neutral grey input. **The light leak was the only cause:**

- **Its colour was fixed orange** (`1.0, 0.42, 0.1`) for every image.
- **Its radius was 35–60% of the frame *width***, so it covered the whole picture, not one
  edge. A grey input came out as `148, 126, 106` instead of grey.
- **It was added *after* the vignette darkened the photo,** so in darker areas the orange
  turned brown.

Everything else (vignette, shoulder curve, grain, fringing, the CSS around the image) was
already neutral. With the leak at 0 the output was grey to within ±1. Now *Natural* uses
a white leak that stays near one edge, and grey stays grey to within 1–2 levels. The orange
look is still available, on purpose, as *Warm film*.

**Performance of the still image:** the pixel work runs in a **Web Worker**
(`exposure.worker.ts`), a separate thread, so the page never freezes. One image takes about
0.6 s. The result is **cached**: on startup the app just shows the cached JPEG, and it only
regenerates after a re-roll, a photo change or a setting change (debounced while you drag a
slider). The worker isn't even downloaded until it's needed.

---

## Where my data lives

| What | Where | Why |
|---|---|---|
| Settings, dailies, to-dos, goals, ideas, affirmations, weekly goals | `localStorage` (keys `dash.v1.*`) | Small text data |
| Score history (one record per active day) and the day it started | `localStorage` (keys `dash.v1.history`, `dash.v1.historyStart`) | About 1 kB per day: years fit easily |
| Day titles and vacation days | `localStorage` (key `dash.v1.dayNotes`) | Small text data |
| This device's layout: which sections are collapsed, To-Do list or calendar | `localStorage` (key `dash.device`) | A display preference per device, like the theme. **Not in backups** |
| Your photos (downscaled to ≤1600px JPEG, ~100–300 KB each) and the cached double exposure | `IndexedDB` (database `dashboard`) | Binary images are too big for localStorage (~5 MB limit) |

Without sync, these are **per browser, per device** (with it, see [Sync setup](#sync-setup)):

- Your laptop and phone each have their own copy, and `localhost` (dev) is separate from
  the deployed site.
- Clearing site data in the browser deletes it. **Use Settings → Export data now and then**
  to download a backup. Use **Import data** to restore it or move it to another device.

**The PWA and your photos:** the service worker only caches the app's own files (HTML, JS,
CSS, icons, the worker script and the live-mode code, so everything works offline). Photos
never go through it: they're read from IndexedDB and shown via `blob:` URLs.

### Backups

- A backup (format version 10) contains everything: settings (daily target, tiers,
  motivation switches), dailies (with points, categories, schedules and steps), **day titles
  and vacations**, to-dos (with completed ones), goals, ideas,
  affirmations, weekly goals, **the full score history** (with bonuses), **rewards, the
  Spent log, your level progress** and, optionally, photos. Every history record is checked on import and its
  score recalculated from its items.
- **"Include photos"** (on by default) puts your photos into the backup file as base64
  text. That makes the backup complete, so one file moves everything to a new phone.
  The downside is size: photos grow by about a third as text, so 10 photos make roughly a
  3–5 MB file. Untick it for a small backup with just your lists.
- **Import is safe:** the whole file is validated *before* anything is written, including
  decoding every photo. A wrong or broken file shows an error and changes nothing. A valid
  one asks for confirmation first and says what will happen:
  - a backup **with** photos replaces your current photos
  - a backup **with** history replaces your current history
  - things an **older backup doesn't contain** (to-dos, ideas, history or rewards from
    before they existed, or photos) are **kept** as they are now; items without points get
    10, dailies without a schedule repeat every day, and missing settings get defaults
- The generated image isn't included in backups; it's re-created from the seed.

### Data migrations

When the shape of saved data changes, `initStorage()` in `src/storage.ts` upgrades old data
automatically, once, before the app shows anything. It reads `dash.schemaVersion` and runs
each numbered step in `MIGRATIONS` that hasn't run yet:

| Step | What it adds |
|---|---|
| 2 | double exposure settings |
| 3 | To-Do (starts empty) and its "hide completed" setting |
| 4 | double exposure colour mode (Natural) |
| 5 | background animation settings |
| 6 | points (every existing daily and task gets 10), the daily target (set to the suggestion), the history start date, and whatever was already done that day goes into its record |
| 7 | difficulty tier thresholds (11 and 26) |
| 8 | the target mode (stays "fixed", as before); dailies without a schedule simply count as every day |
| 9 | motivation switches (all on except sound), and the level you've already reached counts as celebrated, so there's no surprise party for old points |
| 10 | the date each completed task was finished (from the day whose score it's in, or its saved time) |

(Steps, categories and day notes needed no migration: missing simply means none.)

Your goals were never converted. They stay exactly as they were, just shown in the new
bottom row.

### One file for all data

All reading and writing goes through `src/storage.ts`. No component knows where data lives
or that Supabase exists. `onDataChange()` is how cards hear about each other's changes, and
`onRemoteChange()` how they hear about changes from another device or tab.

(One exception: `dash.themeCache` stays in localStorage on purpose. It lets the tiny script
in `index.html` apply dark mode *before* the app loads, so the page never flashes white.)

---

## Sync setup

Sync is optional. Signed out, the app works on one device exactly as before.

### 1. Set up Supabase (once)

1. Create a free project at [supabase.com](https://supabase.com).
2. **SQL Editor → New query:** paste all of [supabase/schema.sql](supabase/schema.sql) and run it.
   It ends with 14 rows saying `true`. Running it again is harmless.
3. **Authentication → Users → Add user → Create new user:** your email and a strong
   password, with *Auto Confirm User* ticked.
4. **Authentication → Sign In / Providers:** turn **off** "Allow new users to sign up". Leave
   Email on.

### 2. Tell the app about it

Two values, both safe to be public (they end up in the website's code):

| Name | Where to find it |
|---|---|
| `VITE_SUPABASE_URL` | the project URL, `https://….supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Settings → API Keys, starts with `sb_publishable_` |

- **On your laptop:** copy `.env.example` to `.env.local` and fill them in. Git ignores it.
- **On GitHub:** repo Settings → Secrets and variables → Actions → **Variables**. Then run the
  deploy again. Without them the app builds fine, just without sync.

**Never use the secret / service_role key.** It ignores every security rule. (`vite.config.ts`
refuses to build if it finds one.)

### 3. Sign in on each device

Open **Settings → Sync** and sign in. The first time, the app downloads a backup of that
device and keeps a copy in the browser. Then you choose:

1. **Laptop first: "Upload this device's data".** The cloud becomes a copy of the laptop.
2. **Then the phone: "Replace this device's data with the cloud's".**

Nothing is sent or changed until you choose.

### How sync works (`src/sync/`)

- **Local first.** The app always reads and writes on the device, so it's instant and works
  offline. Sync only copies things in the background.
- **The outbox.** Every save goes through `write()` in storage.ts. It compares old and new,
  and notes which rows changed, and when, in an outbox (`outbox.ts`).
- **A sync** (`engine.ts`) *pushes* the outbox, then *pulls* what's new. It runs when the app
  opens, comes back into view or comes back online, 2 seconds after a change, and every
  minute while it's visible.
- **One row per item** (`rows.ts`). Each thing you complete is its own row, so ticking
  *Workout* on your phone and *Read* on your laptop, both offline, keeps both.
- **The newest change wins** when both devices changed the *same* item. It goes by each
  device's clock, so keep "automatic date and time" on.
- **Deleting** marks a row as deleted instead of removing it, so the other device hears about it.
- **Photos** go to a private bucket. Each device generates its own background from them.
- **Not synced:** theme, collapsed sections, the To-Do view, and background animation.
- **Status:** the cloud next to the date: synced, syncing, offline, or a problem. Tap it for details.
- **Privacy:** Row Level Security on every table allows only rows with your user id.

### Recovering from a backup

1. On any signed-in device, use **Settings → Import data** and pick the backup file.
2. It replaces that device's data, and sync then **replaces it everywhere else too**.

To go back to how one device was before it ever synced, use **Settings → Sync → Backup from
before syncing**, then import that file.

A free Supabase project may be paused after about a week without use. Everything keeps
working on your devices; press *Restore* in the Supabase dashboard and syncing carries on.

---

## Project structure

```
src/
├─ main.tsx               Entry point: mounts React, sets reduced-motion for animations
├─ App.tsx                Page layout: background, dashboard or #/stats page, lazy settings
├─ index.css              Tailwind + light/dark color tokens + background animations
├─ storage.ts             ★ The only file that reads or writes data (+ migrations)
├─ types.ts               Data shapes (Daily, Todo, Goal, Idea, DayRecord, Photo, …)
├─ lib/
│  ├─ dates.ts            Local-time date helpers (weeks start Sunday)
│  ├─ todos.ts            Due-date status, friendly labels, sorting, quick dates
│  ├─ categories.ts       Categories for dailies (Hygiene)
│  ├─ dayNotes.ts         Day titles and vacation days
│  ├─ undo.ts             "Undo" toasts
│  ├─ useSync.ts          The sync status; useRemoteReload.ts: reload when another device changes data
│  ├─ calendar.ts         Month grid (6 weeks from Sunday), task counts per day
│  ├─ score.ts            Suggested daily target, points parsing
│  ├─ stats.ts            Streaks (with streak freeze) and week/month summaries (pure functions)
│  ├─ tiers.ts            Easy / Medium / Hard from points, grouping, same-points reordering
│  ├─ schedule.ts         Weekday schedules, today's scheduled points, targetFor()
│  ├─ levels.ts           Level from lifetime points
│  ├─ bonus.ts            Which ticks get a bonus (a hash, not Math.random)
│  ├─ feedback.ts         "Something was just ticked" events for the FeedbackLayer
│  ├─ sound.ts            The soft chime (Web Audio) and phone vibration
│  ├─ useWallet.ts        Balance, rewards and progress, kept up to date; next reward
│  ├─ useCanHover.ts      Laptop (hover popovers) or touch screen (bottom sheets)?
│  ├─ useHashRoute.ts     The two-page router (#/stats)
│  ├─ useElementWidth.ts  Measures a box's width (for drawing the SVG chart at real size)
│  ├─ useToday.ts         Today's date; re-renders at midnight and when the tab wakes
│  ├─ settings.tsx        Settings shared via React context (useSettings)
│  ├─ useTheme.ts         Applies light/dark, follows the system in "system" mode
│  ├─ useReducedMotion.ts Reads the OS "reduce motion" setting
│  ├─ backup.ts           Export download + import validation (format v10)
│  ├─ idb.ts              Tiny IndexedDB helper, used only by storage.ts
│  ├─ resizeImage.ts      Downscales uploads to ≤1600px JPEG
│  ├─ grainTexture.ts     The noise tile for the living grain
│  ├─ url.ts              Cleans up links (adds https://, blocks non-web links)
│  └─ exposure/           ★ Double exposure
│     ├─ render.ts        The film algorithm + colour modes (pure functions)
│     ├─ exposure.worker.ts  Runs render.ts off the main thread
│     ├─ client.ts        renderDoubleExposure(): talks to the worker
│     ├─ ExposureContext.tsx Photos + cached image + when to regenerate
│     └─ random.ts        Seeded random numbers (reproducible results)
├─ sync/                  ★ The only code that knows about Supabase (used by storage.ts)
│  ├─ engine.ts           Push, pull, sign in, upload/replace
│  ├─ rows.ts             Local data ↔ database rows
│  ├─ outbox.ts           Changes waiting to be sent
│  ├─ photos.ts           Photo files in the private bucket
│  └─ client.ts           The connection (loaded only when needed)
├─ components/            Reusable UI: Card, CollapsibleCard, TextForm, DateField, CheckButton,
│                         IconButton, Tabs, Switch, ProgressRing, PointsBadge, AnimatedList,
│                         StrikeText, Celebration, ScheduleField, FeedbackLayer,
│                         UndoToast, SyncStatus, DayNoteEditor, buttonStyles, PageBackground
├─ sections/              One file per dashboard section, plus index.ts (the registry)
│  │                      and the header pieces (Header, SundayGoalChip), Rewards, MorningRecap
│  ├─ dailies/            Dailies: Dailies.tsx (card + data), DailyGroup, DailyRow, and the
│  │                      steps (StepsControl = button + popover/sheet, StepsList, StepsEditor)
│  └─ todo/               To-Do: Todo.tsx (card + data), TodoTaskList.tsx (rows, shared by
│                         both views), TodoCalendar.tsx (month view), CompletedView.tsx
├─ pages/StatsPage.tsx    The Statistics page (lazy-loaded)
├─ stats/                 Its parts: Heatmap, ScoreChart (SVG), DayDetails, Vacations
├─ settings/              The settings dialog (lazy-loaded) + DoubleExposureSettings,
│                         DailyTargetSetting, TierSettings, MotivationSettings, SyncSettings
└─ three/LiveExposure.tsx ★ The only WebGL code: live mode (lazy-loaded, off by default)
```

### How a few things work

- **Midnight reset:** checks are saved together with the date they were made. If that date
  isn't today, nothing counts as checked. `useToday()` sets a timer for midnight and
  re-checks whenever the tab becomes visible again (phones freeze background timers), so
  this works even if the page stays open overnight. The To-Do date labels use the same hook.
- **Offline:** `vite-plugin-pwa` generates a service worker that precaches every built file,
  including the ~0.9 MB live-mode chunk (the cache limit is raised to 5 MB in `vite.config.ts`).

---

## Add a new section

1. Create `src/sections/MySection.tsx`:

   ```tsx
   import { Card } from '../components/Card'

   export function MySection() {
     return (
       <Card title="My section">
         <p>Hello!</p>
       </Card>
     )
   }
   ```

2. Register it in `src/sections/index.ts`:

   ```ts
   import { MySection } from './MySection'

   export const SECTIONS: SectionConfig[] = [
     // ...existing sections
     { id: 'my-section', component: MySection, area: 'right', mobileOrder: 7 },
   ]
   ```

   - `area`: `'left'`, `'center'`, `'right'` (main row) or `'bottomLeft'`, `'bottomRight'`
     (bottom row) on laptops. Sections in the same area stack in the order they're listed.
     A new row = one more entry in `ROWS`.
   - `mobileOrder`: position in the single phone column (lower = higher up).

3. **If it stores data:**
   - Add its type to `src/types.ts` and a field for it to `AllData` (and to the optional
     part of `ImportData`, so older backups without it still import).
   - Add a key and `get…`/`add…`/`update…`/`delete…` functions to `src/storage.ts`,
     and include it in `exportAll()` and `importAll()`.
   - Add validation for it in `validateData()` in `src/lib/backup.ts`.
   - If you change the shape of data that's already saved, add a step to `MIGRATIONS` in
     `src/storage.ts` and bump `CURRENT_SCHEMA`.
   - To sync it, add a translation in `src/sync/rows.ts` (and its key and table names there),
     and a table in `supabase/schema.sql` (run it again in Supabase).

4. For lists, use `<AnimatedList>` to get the add/remove/reorder animations for free.

---

## Changing the look

- **Affirmation font and colour:** `--affirmation` (both themes) and `--font-affirmation` in
  `src/index.css`. For another @fontsource font, install it, point the `@font-face` at its
  `latin-…-italic.woff2` file, and update the font name.
- **Colors:** edit the CSS variables in `src/index.css` (`:root` for light, `.dark` for dark).
  Components use names like `bg-surface` and `text-muted`, never raw colors. `--scrim` and
  `--scrim-strong` control how much the photo background is dimmed behind the content.
- **Buttons and cards:** hover, pressed and focus styles live in `components/buttonStyles.ts`
  and `components/Card.tsx`.
- **Film look:** tune the defaults in `DEFAULT_DOUBLE_EXPOSURE` (`src/storage.ts`) or the
  maths in `src/lib/exposure/render.ts`. Bump `ALGORITHM_VERSION` there so cached images
  regenerate. The live shader in `three/LiveExposure.tsx` imports the same colour constants.
- **Background animations:** the keyframes are at the bottom of `src/index.css`.
- **App icon:** replace `public/favicon.svg` and run `npm run generate-icons`.
