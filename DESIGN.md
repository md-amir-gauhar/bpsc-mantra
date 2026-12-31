# BPSC Mantra design

A calm, sharp study tool for Bihar exam aspirants, mostly on budget Android phones and patchy internet.
Content first, one clear action per screen.

## Rules

1. The question and its options are the most important thing on the screen.
2. One main action per screen. It is the only filled blue button.
3. A white card on a pale page holds one job. Never put a card inside a card: use rows with a line between them.
4. Borders before shadows. Only something floating over the page, such as a message, has a shadow.
5. Colour never carries meaning alone. Add a word, a letter or an icon.
6. Say what happened and what to do next, in plain words. Never show raw errors such as "Failed to fetch".
7. Gradients are for the blue only: the band (`band`), the main button and logo (`sheen`), progress bars, and the pale
   ground under a picture on an empty or error screen. Never behind a question, an option or text in a card.
8. No glass effects, emoji as icons, rows of matching stat boxes, or movement for decoration.

## Colour

Tokens live in `apps/web/src/index.css`. Use the names, never a hex value.

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas` | `#f4f6fb` | `#0a0d14` | Page |
| `surface` | `#ffffff` | `#141923` | Cards, sheets, bars |
| `raised` | `#ebeff7` | `#1f2633` | Hover, inactive tracks |
| `bone` | `#e2e8f3` | `#283142` | Loading blocks |
| `line` | `#dbe1ed` | `#283142` | Lines and card borders. Never the only edge of a control |
| `edge` | `#7a859b` | `#6f7c93` | Edge of a control: option, field, secondary button (3:1 or more) |
| `ink`, `ink-muted` | `#0d1220`, `#4f596e` | `#edf1fa`, `#a3aec2` | Text, supporting text |
| `fill`, `fill-hi` | `#1b49d8`, `#2e66f5` | `#2857e0`, `#3a6af2` | The main button and the logo, painted with `sheen`. White text |
| `brand`, `brand-hi`, `on-brand` | `#1b49d8`, `#2e66f5`, `#ffffff` | `#93b1ff`, `#b5caff`, `#071438` | Links, current place, progress and pictures, and text on it |
| `pick` | `#e6edff` | `#18274f` | Behind the chosen answer or current place |
| `good`, `good-soft` | `#0c7547`, `#e2f6ec` | `#62dc9d`, `#15301f` | Right answer |
| `bad`, `bad-soft` | `#c4271c`, `#ffebe9` | `#ff978b`, `#3c1d1a` | Wrong answer, blank in a mock, destructive action |
| `review`, `review-soft` | `#6d3bd1`, `#f1eaff` | `#c3a2ff`, `#2c2242` | Revision: due, late, comes back on |
| `band`, `band-deep`, `band-glow` | `#1a46cf`, `#10297f`, `#2b66f6` | `#17307f`, `#0b1843`, `#2449b3` | The blue behind the top of a page, painted with `band` |
| `band-well`, `on-band` | `#0b1d5e`, `#ffffff` | `#071130`, `#ffffff` | Pressed into the blue: open tab, countdown digits. Text on the blue |
| `marker`, `marker-ink` | `#ffd84d`, `#ffe07a` | `#ffd84d`, `#6b5a14` | Highlighter pen. Never for text |

Check white text against the lightest end of a gradient, `band-glow` and `fill-hi`, not the average.
Text meets 4.5:1 and control edges meet 3:1 in both themes.
The theme follows the device. Profile has a switch, saved on that device only (`src/lib/theme.ts`).

## Type

Mukta, stored in `apps/web/public/fonts`, for both Hindi and English. Two weights: 400 and 600.

| Class | Size and line height | Use |
|---|---|---|
| `text-sm` | 14 / 1.45 | Supporting text. Nothing is smaller |
| `text-base` | 16 / 1.5 | Body, options, buttons |
| `text-lg` | 18 / 1.6 | Question, section heading |
| `text-xl` | 22 / 1.3 | Card heading that matters most on the page |
| `text-2xl` | 28 / 1.2 | Page title, score |
| `text-display` | 36 to 60 / 1.08 | The landing headline only |

Text in Devanagari gets `lang="hi"` (`langOf` in `src/lib/utils.ts`). Never tighten letter spacing: it breaks matras.
Timers, scores and numbers that line up use `num`. Keep the line breaks in questions (`whitespace-pre-line`).

## Space and shape

- Everything sits on a 4px scale. Side gutter 16px on phones.
- Tap targets are at least 48px. Rows of small actions on a wide screen may use 40px (`size="sm"`).
- Cards have 12px corners (`rounded-card`), controls 10px (`rounded-control`).
- Icons come from `lucide-react` only.

## Page

`Page` in `src/components/ui.tsx` draws the blue band with the title. The first card overlaps the band.
Tabs, a back link or one action may sit on the band. Nothing else does.

Five places: Home, Practice, Mocks, Revision, Progress. Bottom bar on phones, sidebar from 1024px.
Profile and Admin are in the header on phones, at the foot of the sidebar on wide screens.
Use these names everywhere. **Practise** is the verb, **practice** the noun.

- **Home:** countdown and streak in one row, then "Today's plan" with one Start or Resume button. Charts belong in Progress.
- **Practice:** quick start first, then subject and topic, then previous papers. Filters open in a sheet on phones.
- **Report:** score first, then topics, time, comparison and solutions.

## The question

`src/components/Question.tsx` is the one question screen. Practice, revision and mocks share the header, the text,
the full-width options and the bottom actions, which never move. There is no app navigation here.

| | Practice | Revision | Mock |
|---|---|---|---|
| After choosing | Right answer and reason at once | The same, plus the date it returns | Nothing until you submit |
| Change the answer | No | No | Yes |
| Bottom bar | Next question | "How sure were you?" when right | What the choice costs, E, Next |
| Clock | No | No | Yes |

### E is not a blank

In a mock a blank costs 1/3 mark and E, "Not attempted", costs nothing.

- E is not in the list with A to D. It has its own button in the bottom bar, marked "0 marks", always in view.
- A line above it always says where the learner stands: **Blank** (red), **E chosen**, or **B chosen**.
- In the question list E is a grey box with a letter E. A blank has a dashed edge.
- Before submitting, blanks are counted with the marks they will cost.

## Buying Pro

On Free and Pro the learner picks a plan and presses one button that says the exact price, "Pay ₹299".

- Say how it went in one card at the top, and always whether they may pay again.
- While a payment is being confirmed there is no pay button.
- Never say Pro cannot be bought because the list failed to load.

## Movement

Movement shows what a tap just did. In the app it uses `m` from `framer-motion`, set up once in `components/Motion.tsx`.
The landing page uses Anime.js, which is loaded with that page and nowhere else.

| What | How |
| --- | --- |
| Marked answer | Colour runs across once from the letter side |
| Right answer in the reason | The highlighter draws over it once |
| Reason, "How sure were you?" | Ease in, 180 ms |
| Question number | Rolls to the next number |
| Sheet | Up from the bottom on a phone. Pull it down to close |
| Landing | Headline and sample question come in once, and the memory curve draws when it is reached |

- Never make the learner wait. The next tap works while something is still moving.
- Nothing loops except the light over loading blocks, and nothing moves on its own while a question is being read.
- Move only position, size (scale), opacity and drawn lines, so cheap phones keep up.
- With reduced motion set on the phone, nothing slides, rolls or draws.

## States

- **Loading:** each page has its own skeleton in `components/Skeletons.tsx`, built from the same cards, rows and heights,
  so nothing jumps when the words arrive. Change a page and its skeleton together. Real titles and tabs show at once.
- **Empty:** `EmptyState` with a picture from `components/Scene.tsx`, why it is empty, and one button to change that.
  Pictures are drawn from things in the app (a question, the memory curve, a month). Use `compact` for one part of a page.
- **Error:** `LoadError` tells apart no internet, a problem on our side, a refusal and a link to something that is gone.
  It says the learner's work is safe and offers a way on. Never show an empty state or a form because loading failed.
- **Broken page:** `Crash` in `components/AppShell.tsx` catches it and keeps the navigation. An unknown address says so.
- **Offline:** a line at the top of the page. The question screen always shows Saved, Saving or Saved on phone.
  Answers wait on the phone and are sent when the connection returns.

## Admin

Denser and made for a desktop: rows in columns from 1024px, filters in one row. It still works at 360px.
Anything that cannot be undone asks first in a dialog that says what is lost and what stays (`useAsk`), never with the browser's `confirm()`.
