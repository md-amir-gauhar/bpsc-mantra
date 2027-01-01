# Mantra design

Exam cards: every exam has its own coloured card, like an admit card, and the app is built around the card you chose.
For people preparing for government exams, mostly on budget Android phones and patchy internet.
The product is called **Mantra** on screen. It is not tied to one exam, so never write copy that assumes BPSC.

## Rules

1. The question and its options are the most important thing on the screen.
2. One thing on a screen is biggest: the number or the card that page is about. One filled button is the next action.
3. At most one `Ticket` (a whole card in one solid colour) on a screen. Everything else is white, with a thin border.
4. Never put a card inside a card. Use rows with a line between them.
5. Colour never carries meaning alone. Add a word, a letter or an icon.
6. Say what happened and what to do next, in plain words. Never show raw errors such as "Failed to fetch".
7. No gradients, glass effects, emoji as icons or shadows, except under something floating over the page.

## Hierarchy

Squint at a phone screenshot. You should see one thing first, then the next action, then the rest as one even tone.

| Level | What | How |
|---|---|---|
| 1 | What the page is about: days to go, questions due, the score | `Ticket` with `text-count` |
| 2 | What to do now | The filled button. On Home, the step to do now sits on `bg-pick` with the only filled button in the plan |
| 3 | Sections | `text-xl` heading, white card or rows |
| 4 | Details | `text-sm text-ink-muted` |

## Colour

Tokens live in `apps/web/src/index.css`. Use the names, never a hex value.

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas`, `surface` | `#ffffff`, `#ffffff` | `#0e0f13`, `#16181e` | Page. Cards, sheets, bars |
| `raised` | `#f2f3f6` | `#22252d` | Secondary button, tile, hover |
| `bone` | `#e6e8ee` | `#2b2e38` | Loading blocks |
| `line` | `#e3e4ea` | `#2b2e38` | Lines and card borders. Never the only edge of a control |
| `edge` | `#858894` | `#747885` | Edge of a control: option, field (3:1 or more) |
| `ink`, `ink-muted` | `#111217`, `#5a5d69` | `#f4f4f7`, `#a7aab6` | Text, supporting text |
| `action`, `on-action` | `#111217`, `#ffffff` | `#f4f4f7`, `#111217` | The main button. Black on every exam, so it never fights the card |
| `exam`, `on-exam` | from the exam | the same | The card of the learner's exam |
| `brand`, `pick` | from the exam | from the exam | The exam's colour as text, progress and current place. The pale ground of a chosen thing |
| `good`, `bad`, `review` | `#0b6b4f`, `#b22a16`, `#6a2a8e` | `#62d3a4`, `#ff9a8a`, `#cfa3ee` | Right. Wrong, blank in a mock, destructive. Revision |
| `…-soft`, `…-solid` | | | A pale ground, and a whole card with white text (the same in both themes) |
| `marker-ink` | `#ffe07a` | `#6b5a14` | Highlighter pen. Never for text |

Text meets 4.5:1 and control edges meet 3:1 in both themes.
The theme follows the device. Profile has a switch, saved on that device only (`src/lib/theme.ts`).

**Adding an exam's colour:** add one `[data-exam='…']` block in `index.css` with `--exam` and `--on-exam`.
If the colour is too pale to read on white, as with yellow, add `--exam-text`. Nothing else changes.

## Type

Anek Latin for English and numbers, Mukta for Hindi, both stored in `apps/web/public/fonts`.
Reading sizes never change. From `text-xl` up, sizes grow with the screen, so the steps between levels widen on a desktop.

| Class | Size | Use |
|---|---|---|
| `text-sm` | 15 | Supporting text. Nothing is smaller |
| `text-base` | 16 | Body, rows |
| `text-lg` | 18 | Options, main button |
| `text-stem` | 20 | Question text, landing text |
| `text-xl` | 24 to 28 | Section and card heading |
| `text-2xl` | 34 to 46 | Page title |
| `text-figure` | 42 to 56 | A number in a tile |
| `text-count` | 100 to 124 | The one big number on a `Ticket` |
| `text-story`, `text-display`, `text-numeral` | 38 to 66, 44 to 92, 150 to 260 | Landing page only |

A new size must also be named in `src/lib/utils.ts`. Otherwise `cn` takes it for a colour and drops it.
Text in Devanagari gets `lang="hi"` (`langOf` in `src/lib/utils.ts`). Never tighten its letter spacing: it breaks matras.
Timers, scores and numbers that line up use `num`. Keep the line breaks in questions (`whitespace-pre-line`).

## Grid, space and shape

- `grid-page` is one column on a phone and twelve from 1024px, with 24px between columns and 32px between rows.
  Children say how many they take. The usual splits are 7 and 5, 8 and 4, 6 and 6. `WithTicket` is 7 and 5.
- Everything sits on a 4px scale. Side gutter 16px on phones. Pages are at most 1200px wide.
- Tap targets are at least 48px, the main button 56px. Small actions in rows on a wide screen may use 40px (`size="sm"`).
- Cards have 20px corners (`rounded-card`), controls 14px (`rounded-control`).
- Icons come from `lucide-react` only.

## Pages

Five places: Home, Practice, Mocks, Revision, Progress. Bottom bar on phones, sidebar from 1024px.
Profile is in the header on phones and at the foot of the sidebar on wide screens.
Use these names everywhere. **Practise** is the verb, **practice** the noun.

## The question

`src/components/Question.tsx` is the one question screen. Practice, revision and mocks share the header, the text,
the full-width options and the bottom actions, which never move. There is no app navigation here.

| | Practice | Revision | Mock |
|---|---|---|---|
| After choosing | Right answer and reason at once | The same, plus the date it returns | Nothing until you submit |
| Change or clear the answer | No | No | Yes |
| Bottom bar | Next question | "How sure were you?" when right | What the choice costs, E, Next |
| Clock | No | No | Yes |

### E is not a blank

In a mock a blank costs 1/3 mark and E, "Not attempted", costs nothing. An admin can change this
for General Studies tests; when a blank costs nothing, E is not shown.

- E is not in the list with A to D. It has its own button in the bottom bar, marked "0 marks", always in view.
- A line above it always says where the learner stands: **Blank** (red), **E chosen**, or **B chosen**.
- In the question list E is a grey box with a letter E. A blank has a dashed edge.
- Before submitting, blanks are counted with the marks they will cost.

## Buying a plan

The Plans page opens without signing in. A switch picks the length, and each plan is a card with one button that says the
exact price, "Pay ₹299". Both is the one coloured card, last on a wide screen and first on a phone.
The same cards are on the start page (`#plans`, "Prices" in its header). Each one opens with a drawing of what it gives
(`PlanPicture`): a month, an answer sheet, or the two together.

- While everything is free the prices show with no buy button, and the page says that nothing is sold yet.
- What a plan opens never waits for the server. Only the price does, and it has its own loading blocks.

- Savings, monthly and daily cost are worked out from today's prices (`savings`, `perMonth`, `perDay`), never typed in.
  A saving always says what it is compared with, and is rounded down.
- An offer says its price, its last day and the price after it. Never cross a price out, and show no date the price does not rise on.
- "Best value" shows only while Both costs less than the two apart. "Recommended" is our advice. "Most popular" needs sales to prove it.
- No countdowns, invented buyers or reviews, promises of selection, or buttons that shame a learner for saying no.

**Free to try.** One magazine section, one General Studies subject test and one full-length test are free, once each.

- Say that it is the free one before it is used, on the button's own screen. Looking around never uses it.
- After a free test the result comes first, then the weakest subjects by name and the plan that covers them, in one quiet card.
- What they used stays open to them, and the page says how to get back to it.

**Paying**

- Say how it went in one card at the top, and always whether they may pay again.
- While a payment is being confirmed there is no pay button.
- The refund rule and the terms stand above the pay buttons, never only after them.
- Never say plans cannot be bought because the list failed to load.

## Movement

Movement shows what a tap just did, or the order to read a page in. Only `transform` and `opacity` move.

| What | How |
|---|---|
| A page arrives | `arrive`: up 12px in 200ms. Inside `stagger` each block starts 40ms after the last, up to 160ms |
| The big number | `digit`: its digits come up one by one |
| Tick, icon of the place you went to | `tick`: a small pop |
| Marked answer | `wipe`: colour runs across once from the letter side |
| Right answer in the reason | The highlighter draws over it once |
| Row or button that leads on | `lean`: its arrow moves 4px on hover or press |
| Sheet | Up from the bottom on a phone. Pull it down to close |

- Never make the learner wait. The next tap works while something is still moving.
- **Nothing moves in a mock.** `still` on the question screen switches these off, and on loading blocks too.
- Nothing loops except the light over loading blocks.
- With reduced motion set on the device, nothing slides, rolls or draws.
- Simple arrivals are CSS. `m` from `framer-motion` is for sheets and things that open or change (`components/Motion.tsx`).

## Landing page

Ravi's story, one moment a section, then sign in. Ravi is made up and the page says so. No invented numbers or claims.
The page is drawn ahead of time and can be read without JavaScript, except the prices, which come from the server.

- **Scroll movement** is CSS `animation-timeline: view()`, so scrolling is never held. It sits inside `@supports` and the
  reduced-motion rule, and without it everything is simply in place. A movement must finish before its section reaches the
  middle of the screen. A parent that clips needs `overflow-clip`, because `overflow-hidden` stops the timeline.
- **The drawer of cards** (`src/lib/drawer.ts`) is WebGL with no library, about 7 KB, in its own file.
  It loads 900ms after the page, and only when `isCapable()` agrees: no reduced motion, no data saver, 4G or better,
  4 GB of memory and 4 cores. Everyone else keeps the flat cards, which are also what a screen reader reads.
  Its first picture matches the flat cards, so the swap cannot be seen. At rest or off screen it draws nothing.

## Contact and rules

Contact, Terms, Privacy and Refunds (`PolicyPages.tsx`) open for everyone and are linked from the site footer, sign-in and Profile.

- The whole page comes first in a few lines. The parts under it are for someone who wants more.
- Say only what the app does. A change in what is kept, or who handles it, changes the Privacy page and its date in the same commit.
- Who runs Mantra is in `src/lib/owner.ts`. What is not known is left out, never made up.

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

Its own frame at `/admin`, with its own menu (`AdminShell`): a sidebar from 1024px, and behind the menu button on phones. None of the learners' five places are in it, only "Back to the app". Each part has its own address, such as `/admin/orders`.
Denser and made for a desktop: rows in columns from 1024px, filters in one row. It still works at 360px.
Anything that cannot be undone asks first in a dialog that says what is lost and what stays (`useAsk`), never with the browser's `confirm()`.
Deleting an account also asks for its email. Rows lead to a user's or an order's own view, and the actions are there, not in the list.
A learner's answers and scores are never shown, only totals. Every new change an admin can make needs its words in `apps/api/src/admin-log.ts`.
