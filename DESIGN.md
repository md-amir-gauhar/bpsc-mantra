# BPSC Mantra design

The look is an **answer sheet**: white paper, ruled lines, and round bubbles that fill with blue pen.
It is a study tool for long sessions on a low or mid-range Android phone, often on patchy internet.

## Rules

1. The question and its options are the most important thing on the screen.
2. One main action per screen. It is the only filled blue button.
3. Rows and ruled lines, not cards. Use a tinted block (`bg-raised`) for one thing worth noticing, at most.
4. Say what happened and what to do next, in plain words. Never show raw errors such as "Failed to fetch".
5. Colour never carries meaning alone. Add a word, a letter or an icon.
6. No gradients, no shadows on the page. Things move only to answer a tap (see Movement).

## Colour

Tokens live in `apps/web/src/index.css`. Use the names, never a hex value.

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas`, `surface` | `#ffffff` | `#101317` | Page and panels |
| `raised` | `#f3f5f8` | `#1a1f26` | One tinted block, hover, inactive tracks |
| `line` | `#d3d8e0` | `#323a45` | Ruled lines. Never the only edge of a control |
| `edge` | `#7a8492` | `#78828f` | Edge of a control: bubble, field, secondary button (3:1 or more) |
| `ink` | `#14181f` | `#e8ebf0` | Text |
| `ink-muted` | `#525b69` | `#a8b1be` | Supporting text |
| `brand` | `#1d3fa5` | `#a3bbff` | Blue pen: main action, links, current place |
| `on-brand` | `#ffffff` | `#0f1a3a` | Text on `brand` |
| `pick` | `#e8eefc` | `#1d2947` | Behind the chosen answer or current place |
| `good`, `good-soft` | `#12663f`, `#e5f3eb` | `#80d4a7`, `#14301f` | Right answer |
| `bad`, `bad-soft` | `#b3261e`, `#fceae8` | `#ffa198`, `#3d1b19` | Wrong answer, destructive action |
| `warn`, `warn-soft` | `#8f4700`, `#fff0dc` | `#ffc07a`, `#38260f` | Blank in a mock, late revision, little time left |

Text meets 4.5:1 and control edges meet 3:1 in both themes.
The theme follows the device. Profile has a switch, saved on that device only (`src/lib/theme.ts`).

## Type

Hind, stored in `apps/web/public/fonts`, for both Hindi and English. Two weights: 400 and 600.

| Use | Size and line height |
|---|---|
| Page title, the one next action | 30 / 1.15, 600 |
| Question | 19 / 1.5, 600. Hindi 20 / 1.6 |
| Section heading | 17 / 1.3, 600 |
| Body, options, buttons | 16 / 1.5 |
| Supporting text | 14 / 1.45. Nothing is smaller |

Text in Devanagari gets `lang="hi"` (`langOf` in `src/lib/utils.ts`). Never tighten letter spacing: it breaks matras.
Numbers that line up or change use `num`. Keep the line breaks in questions (`whitespace-pre-line`).

## Space and shape

- Side gutter 16px on phones. Reading width up to 720px, pages up to 1080px.
- Controls are at least 44px tall, the main action 48px. Admin on desktop may use 36px.
- Corners are 4px. Answer bubbles and palette bubbles are circles.

## Navigation

Five places: Home, Practice, Revise, Mocks, Progress. Bottom bar on phones, sidebar from 1024px.
Profile and Admin open from the round button at the top right, or the foot of the sidebar.
Use these names everywhere: **Revise**, not "Smart Revision"; **Mocks**, not "Mock Tests"; **practise** is the verb.

## The question

`src/components/Question.tsx` is the one question screen. Practice, revision and mocks share the header, the text,
the bubbles and a bottom bar that never moves.

| | Practice | Revision | Mock |
|---|---|---|---|
| After choosing | Right answer and reason at once | The same, plus the date it returns | Nothing until you submit |
| Change the answer | No | No | Yes |
| Bottom bar | What happened, Next | "How sure were you?" when right | What the choice costs, E, Next |
| Clock | No | No | Yes |

### E is not a blank

In a mock a blank costs 1/3 mark and E, "Not attempted", costs nothing.

- E is not in the list with A to D. It has its own button in the bottom bar, marked "0 marks", always in view.
- A line above it always says where the learner stands: **Blank** (amber), **E chosen**, or **B chosen**.
- In the question list E is a grey bubble with a letter E. A blank is an empty bubble with a dashed amber edge.
- Before submitting, blanks are counted with the marks they will cost.

## Buying Pro

On Free and Pro the learner picks a plan and presses one button that says the exact price, "Pay ₹299".

- Say how it went in one tinted block at the top, and always whether they may pay again.
- While a payment is being confirmed there is no pay button.
- Never say Pro cannot be bought because the list failed to load.

## Movement

Movement shows what a tap just did. It uses `m` from `framer-motion`, set up once in `components/Motion.tsx`.

| What | How |
| --- | --- |
| Bubble | Fills from the middle when chosen. A wrong one shakes once |
| Right answer, explanation, "How sure were you?" | Ease in, 180 ms |
| Next or previous question | Slides 16px from the side you are going to |
| Dialog | Up from the bottom on a phone, a short step up on a wide screen, 220 ms |
| Progress bar | Moves to its new length, 400 ms |
| Mark, bookmark, switch, arrows, buttons | A small jump, slide, turn or press |

- Never make the learner wait. The next tap works while something is still moving.
- Nothing loops, and nothing moves on its own while a question is being read.
- Move only position, size (scale) and opacity, so cheap phones keep up.
- With reduced motion set on the phone, nothing slides, jumps or shakes. Fades stay.

## States

- **Loading:** still grey blocks (`Skeleton`) in the shape of what is coming.
- **Empty:** what will appear here, and one button to get there.
- **Error:** `LoadError`, in plain words, always with "Try again". Never show an empty state or a form because loading failed.
- **Offline:** a line under the header, never over it. The question screen always shows Saved, Saving or Saved on phone.
  Answers wait on the phone and are sent when the connection returns.

## Admin

Denser and made for a desktop: rows in columns from 1024px, 36px controls, filters in one row. It still works at 360px.
Anything that cannot be undone asks first in a dialog that says what is lost and what stays (`useAsk`), never with the browser's `confirm()`.
