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
7. No gradients, glass effects, emoji as icons, rows of matching stat boxes, or movement for decoration.

## Colour

Tokens live in `apps/web/src/index.css`. Use the names, never a hex value.

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas` | `#f6f7f9` | `#0f1216` | Page |
| `surface` | `#ffffff` | `#181c22` | Cards, sheets, bars |
| `raised` | `#eef0f4` | `#232830` | Hover, inactive tracks, loading blocks |
| `line` | `#dfe3e9` | `#2c323c` | Lines and card borders. Never the only edge of a control |
| `edge` | `#858d9a` | `#747e8c` | Edge of a control: option, field, secondary button (3:1 or more) |
| `ink`, `ink-muted` | `#16181d`, `#5b6270` | `#e9ecf1`, `#a5adba` | Text, supporting text |
| `brand`, `on-brand` | `#1f4fd8`, `#ffffff` | `#9db8ff`, `#0c1a40` | Main action, links, current place, and text on it |
| `pick` | `#eaf0fe` | `#1d2a4b` | Behind the chosen answer or current place |
| `good`, `good-soft` | `#18794e`, `#e8f5ee` | `#74d3a0`, `#15301f` | Right answer |
| `bad`, `bad-soft` | `#c2362b`, `#fdeeec` | `#ff9e93`, `#3c1d1a` | Wrong answer, blank in a mock, destructive action |
| `review`, `review-soft` | `#7a4fbf`, `#f3edfc` | `#c6a8f8`, `#2c2242` | Revision: due, late, comes back on |
| `band`, `band-deep`, `on-band` | `#1f4fd8`, `#173da8`, `#ffffff` | `#1b3585`, `#12245c`, `#ffffff` | The blue behind the top of a page |
| `marker`, `marker-ink` | `#ffd84d`, `#ffe07a` | `#ffd84d`, `#6b5a14` | Highlighter pen. Never for text |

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
- Nothing loops, and nothing moves on its own while a question is being read.
- Move only position, size (scale), opacity and drawn lines, so cheap phones keep up.
- With reduced motion set on the phone, nothing slides, rolls or draws.

## States

- **Loading:** still grey blocks (`Skeleton`) in the shape of what is coming.
- **Empty:** what will appear here, and one button to get there.
- **Error:** `LoadError`, in plain words, always with "Try again". Never show an empty state or a form because loading failed.
- **Offline:** a line at the top of the page. The question screen always shows Saved, Saving or Saved on phone.
  Answers wait on the phone and are sent when the connection returns.

## Admin

Denser and made for a desktop: rows in columns from 1024px, filters in one row. It still works at 360px.
Anything that cannot be undone asks first in a dialog that says what is lost and what stays (`useAsk`), never with the browser's `confirm()`.
