import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { animate, createScope, createTimeline, onScroll, stagger } from 'animejs';
import { ChevronDown } from 'lucide-react';
import { CCE_PATTERN, FREE_LIMITS, planLength, rupees } from '@mantra/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/AppShell';
import { GoogleButton } from '@/components/GoogleButton';
import { Marker } from '@/components/Marker';
import { PlanCards } from '@/components/PlanCards';
import { ComesBack as ReturnDate, Options, Result, Stem } from '@/components/Question';
import { Card, Ledger, Progress } from '@/components/ui';
import { PlanStep } from '@/pages/DashboardPage';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * What a visitor sees before signing in. One headline, one real question, one way in.
 * Layout ideas from Watermelon UI (MIT, https://ui.watermelon.sh): the large left-set headline, and the uneven grid
 * with one wide card. The movement is Anime.js (MIT, https://animejs.com). Without it, everything is simply in place.
 */
export function LandingPage() {
    const plans = useQuery({ queryKey: ['plans'], queryFn: api.plans, staleTime: Infinity });
    const earlyAccess = plans.data?.earlyAccess;
    const price = plans.data?.plans.map(({ pricePaise, months }) => `${rupees(pricePaise)} for ${planLength(months)}`).join(', ');
    const root = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        if (still()) return;
        const scope = createScope({ root }).add(() => {
            createTimeline({ defaults: { ease: 'outExpo', duration: 700 } })
                .add('[data-word]', { translateY: ['105%', '0%'], delay: stagger(55) })
                .add('[data-lede]', { opacity: [0, 1], translateY: [12, 0], delay: stagger(70) }, 260)
                .add('[data-try]', { opacity: [0, 1], translateY: [40, 0] }, 320)
                .add('[data-try] li', { opacity: [0, 1], translateX: [-12, 0], duration: 420, delay: stagger(60) }, 520);
        });
        return () => scope.revert();
    }, []);

    return (
        <div ref={root}>
            <div className="bg-band text-on-band">
                <header className="mx-auto flex h-16 max-w-[1120px] items-center justify-between px-4 lg:px-8">
                    <Logo onBand />
                    <Link to="/login" className="-mr-3 flex min-h-12 items-center px-3 font-semibold outline-on-band">
                        Sign in
                    </Link>
                </header>
            </div>

            <main>
                <div className="bg-band pb-24 text-on-band lg:pb-40">
                    <div className="mx-auto max-w-[1120px] px-4 pt-6 lg:px-8 lg:pt-16">
                        <div className="lg:max-w-[540px]">
                            <h1 className="relative isolate text-display font-semibold">
                                <Words>Practise today.</Words> <br />
                                <Marker type="underline" delay={900}><Words>Remember it</Words></Marker> <Words>on exam day.</Words>
                            </h1>
                            <p data-lede className="mt-5 max-w-[34ch] text-lg">
                                Answer a question and it comes back after a day, a week, a month, until it stays with you.
                            </p>
                            <div data-lede className="mt-6">
                                <GoogleButton className={GOOGLE} />
                            </div>
                            <p data-lede className="mt-3 text-sm">Free to start. For BPSC CCE, TRE, BSSC and Bihar Police.</p>
                        </div>
                    </div>
                </div>

                <div className="mx-auto max-w-[1120px] px-4 lg:px-8">
                    <div data-try className="relative -mt-16 lg:-mt-[31rem] lg:ml-auto lg:w-[460px]"><Try /></div>
                </div>

                <ComesBack />

                <section className="mx-auto max-w-[1120px] px-4 py-14 lg:px-8 lg:py-24">
                    <h2 className="text-2xl font-semibold">Open it and start. The day is planned.</h2>
                    <p className="mt-2 text-sm text-ink-muted">Shown with a sample learner.</p>
                    <div className="mt-6 grid gap-3 lg:grid-cols-6 lg:gap-4">
                        <Card className="p-5 lg:col-span-2 lg:p-6">
                            <h3 className="text-xl font-semibold">Today's plan</h3>
                            <p className="mt-1 text-ink-muted">Revision that is due, then new questions, then a mock when it is time.</p>
                            <ol className="mt-4">
                                <PlanStep status="done" title="38 questions revised" last={false} />
                                <PlanStep status="now" title="Practise 12 new questions" detail="Not tried before" last={false} />
                                <PlanStep status="later" title="Take this week's mock" detail="2 hours" last />
                            </ol>
                        </Card>
                        <Card className="p-5 lg:col-span-4 lg:p-6">
                            <h3 className="text-xl font-semibold">A mock that counts like the real one</h3>
                            <p className="mt-1 text-ink-muted">
                                {CCE_PATTERN.questions} questions in {CCE_PATTERN.durationMinutes / 60} hours, with a third of a mark off for a
                                wrong answer or a blank, as in the BPSC CCE prelims.
                            </p>
                            <Palette />
                        </Card>
                        <Card className="p-5 lg:col-span-3 lg:p-6">
                            <h3 className="text-xl font-semibold">Weakest first</h3>
                            <p className="mt-1 text-ink-muted">Progress puts the topics that cost you marks at the top.</p>
                            <Weak />
                        </Card>
                        <Card className="p-5 lg:col-span-3 lg:p-6">
                            <h3 className="text-xl font-semibold">Current affairs by month</h3>
                            <p className="mt-1 text-ink-muted">Read the month, then practise its questions. What you get wrong joins your revision.</p>
                            <Ledger
                                className="mt-2"
                                rows={[
                                    { label: 'November 2026', value: '40 questions' },
                                    { label: 'October 2026', value: '36 questions' },
                                    { label: 'September 2026', value: '42 questions' },
                                ]}
                            />
                        </Card>
                    </div>
                </section>

                <section className="mx-auto max-w-[1120px] px-4 pb-14 lg:px-8 lg:pb-24">
                    <h2 className="text-2xl font-semibold">Free and Pro</h2>
                    <p className="mt-2 max-w-[56ch] text-ink-muted">
                        {earlyAccess
                            ? 'The app is in early access, so everything in Pro is open to everyone for now, free of charge.'
                            : `Start on Free. Pro removes the daily limits and adds mocks and deeper analysis.${price ? '' : ' It is not on sale yet.'}`}
                    </p>
                    <div className="mt-6">
                        <PlanCards price={price} />
                    </div>
                </section>

                <section className="mx-auto max-w-[1120px] px-4 pb-14 lg:px-8 lg:pb-24">
                    <h2 className="text-2xl font-semibold">Before you start</h2>
                    <div className="mt-3 max-w-[760px] divide-y border-y">
                        {questions(earlyAccess, Boolean(price)).map(({ q, a }) => (
                            <details key={q} className="group">
                                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
                                    {q}
                                    <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
                                </summary>
                                <p className="pb-4 text-ink-muted">{a}</p>
                            </details>
                        ))}
                    </div>
                </section>
            </main>

            <footer className="bg-band text-on-band">
                <div className="mx-auto max-w-[1120px] px-4 py-14 lg:px-8 lg:py-20">
                    <h2 className="text-2xl font-semibold">Your first 20 questions are ready.</h2>
                    <div className="mt-5">
                        <GoogleButton className={GOOGLE} />
                    </div>
                    <p className="mt-12 text-sm">An independent preparation app, not connected with the Bihar Public Service Commission.</p>
                </div>
            </footer>
        </div>
    );
}

/** Each word rises from behind its own line. */
function Words({ children }: { children: string }) {
    return children.split(' ').map((word, i) => (
        <span key={i}>
            {i > 0 && ' '}
            <span className="inline-block overflow-hidden pb-[0.08em] align-bottom"><span data-word className="inline-block">{word}</span></span>
        </span>
    ));
}

const GOOGLE = 'min-h-14 w-full gap-3 bg-[#ffffff] px-6 text-lg text-[#16181d] outline-on-band sm:w-auto';

const SAMPLE = {
    stem: 'In which year did Gandhi begin the satyagraha in Champaran, Bihar?',
    options: [
        { key: 'A', text: '1915' },
        { key: 'B', text: '1917' },
        { key: 'C', text: '1919' },
        { key: 'D', text: '1920' },
    ],
    correctKey: 'B',
    explanation:
        'He came to Champaran in April 1917 to take up the case of farmers who were made to grow indigo. It was his first satyagraha in India.',
};

/** The app's own question screen, working. */
function Try() {
    const [pick, setPick] = useState<string | null>(null);
    return (
        <Card aria-label="Try a question" className="p-4 lg:p-6">
            <p className="mb-2 text-sm text-ink-muted">{pick ? 'History of Bihar' : 'Try one. Tap an answer.'}</p>
            <Stem as="h2">{SAMPLE.stem}</Stem>
            <Options options={SAMPLE.options} selected={pick} correctKey={pick ? SAMPLE.correctKey : undefined} onSelect={setPick} />
            <div aria-live="polite">
                {pick && (
                    <Result question={SAMPLE} selected={pick} className="rounded-none border-0 border-t p-0 pt-4">
                        <ReturnDate>{pick === SAMPLE.correctKey ? 'In the app it would come back in a few days.' : 'In the app it would come back tomorrow.'}</ReturnDate>
                    </Result>
                )}
            </div>
        </Card>
    );
}

/** Where each return falls, and how low recall is drawn before it. Drawn by eye, so it has no scale. */
const VISITS = [
    { x: 16.7, low: 74, when: '1 day' },
    { x: 33.4, low: 64, when: '3 days' },
    { x: 50, low: 54, when: '7 days' },
    { x: 66.7, low: 44, when: '14 days' },
    { x: 83.4, low: 36, when: '30 days' },
];
const TOP = 14;
const fall = (from: number, to: number, low: number) => `C${from + (to - from) * 0.25} ${TOP + (low - TOP) * 0.65} ${from + (to - from) * 0.6} ${low - 3} ${to} ${low}`;
const REVISED = `M0 ${TOP}` + VISITS.map(({ x, low }, i) => `${fall((VISITS[i - 1]?.x ?? 0) * 10, x * 10, low)}V${TOP}`).join('') + fall(834, 1000, 28);

/** The line draws itself as you scroll, and each return lights up as the line reaches it. */
function ComesBack() {
    const ref = useRef<HTMLElement>(null);
    useEffect(() => {
        if (still()) return;
        const scope = createScope({ root: ref }).add(() => {
            const scroll = { target: ref.current!, enter: 'bottom-=15% top', leave: 'bottom bottom', sync: 0.4 };
            animate('[data-line]', { clipPath: ['inset(-20% 100% -20% 0%)', 'inset(-20% 0% -20% 0%)'], ease: 'linear', autoplay: onScroll(scroll) });
            const dots = createTimeline({ defaults: { ease: 'outBack', duration: 80 }, autoplay: onScroll(scroll) });
            VISITS.forEach(({ x }, i) => dots.add(`[data-visit="${i}"]`, { scale: [0, 1] }, x * 10));
            dots.add({ duration: 1 }, 999);
        });
        return () => scope.revert();
    }, []);
    return (
        <section ref={ref} className="mx-auto max-w-[1120px] px-4 pt-14 lg:px-8 lg:pt-32">
            <h2 className="text-2xl font-semibold">Seen once, it fades. So it comes back.</h2>
            <p className="mt-2 max-w-[56ch] text-ink-muted">Each right answer earns a longer gap. A wrong one returns the next day. You only ever revise what is due.</p>
            <figure className="mt-8">
                <div role="img" aria-label="After you first learn something, recall falls quickly. After each return, at 1, 3, 7, 14 and 30 days, it falls more slowly. Without revision it keeps falling." className="relative h-44 lg:h-60">
                    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
                        <path d={`M0 ${TOP}C60 70 260 88 1000 94`} fill="none" className="stroke-edge" strokeWidth="2" strokeDasharray="5 6" vectorEffect="non-scaling-stroke" />
                    </svg>
                    <svg data-line viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
                        <path d={REVISED} fill="none" className="stroke-brand" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                    </svg>
                    {VISITS.map(({ x }, i) => (
                        <span key={x} className="absolute -ml-2 -mt-2" style={{ left: `${x}%`, top: `${TOP}%` }}>
                            <span data-visit={i} className="block size-4 rounded-full border-[3px] border-canvas bg-brand" />
                        </span>
                    ))}
                    <span className="absolute bottom-6 right-0 text-sm text-ink-muted">Without revision</span>
                    <span className="absolute right-0 top-[44%] text-sm lg:top-[34%] font-semibold text-brand">With revision</span>
                </div>
                <div aria-hidden="true" className="relative mt-2 h-6 border-t text-sm">
                    {VISITS.map(({ x, when }) => (
                        <span key={when} className="num absolute top-2 -translate-x-1/2 whitespace-nowrap" style={{ left: `${x}%` }}>
                            {when.split(' ')[0]}<span className="max-sm:hidden"> {when.split(' ')[1]}</span>
                        </span>
                    ))}
                    <span className="absolute right-0 top-2 text-ink-muted sm:hidden">days</span>
                </div>
                <figcaption className="mt-6 text-sm text-ink-muted">An illustration, not a measurement. Your own gaps follow your answers.</figcaption>
            </figure>
        </section>
    );
}

/** The mock's own question list, part way through. */
function Palette() {
    const blank = [4, 9, 10, 17, 22, 28, 33];
    return (
        <div className="mt-4">
            <div aria-hidden="true" className="num grid grid-cols-8 gap-1.5 text-sm font-semibold sm:grid-cols-12">
                {Array.from({ length: 36 }, (_, i) => (
                    <span key={i} className={cn('grid h-9 place-items-center rounded-control border', i > 23 && 'max-sm:hidden', blank.includes(i) ? 'border-dashed border-edge' : 'border-brand bg-brand text-on-brand')}>{i + 1}</span>
                ))}
            </div>
            <p className="mt-3 text-sm text-ink-muted">Filled is answered, dashed is blank. You see how many are blank before you submit.</p>
        </div>
    );
}

function Weak() {
    return (
        <dl className="mt-4 space-y-3">
            {(
                [
                    ['Polity', 46],
                    ['Geography', 61],
                    ['Modern history', 78],
                ] as const
            ).map(([topic, value]) => (
                <div key={topic}>
                    <div className="flex justify-between">
                        <dt>{topic}</dt>
                        <dd className="num font-semibold">{value}%</dd>
                    </div>
                    <Progress value={value / 100} className="mt-1" />
                </div>
            ))}
        </dl>
    );
}

function questions(earlyAccess: boolean | undefined, onSale: boolean): { q: string; a: string }[] {
    const free = `${FREE_LIMITS.practicePerDay} practice and ${FREE_LIMITS.revisionPerDay} revision questions a day, practice by subject, topic and paper, and basic progress tracking`;
    return [
        {
            q: 'Who is it for?',
            a: 'Anyone preparing for BPSC CCE, BPSC TRE, BSSC, Bihar Police or another Bihar government exam. The full mock follows the BPSC CCE prelims. Other exams do not have their own mock pattern yet.',
        },
        {
            q: 'How does revision work?',
            a: 'Each question you answer gets a date to come back. Right answers return after longer and longer gaps, and wrong ones return the next day. While revising you also say how sure you were, which changes the next gap. If you set an exam date, new revision dates fall before it.',
        },
        {
            q: 'Can a beginner use it?',
            a: 'Yes. You do not need a test score to begin. Pick a daily target, 20 questions is enough to start, and the plan gives you questions you have not tried.',
        },
        {
            q: 'Are there previous-year questions?',
            a: 'Previous-year questions are grouped by paper, to practise or to take as a timed mock. Papers appear in Practice as they are added to the question bank.',
        },
        {
            q: 'How is my progress tracked?',
            a: 'From your own answers only. You see accuracy by week, the days you practised, the revision waiting for you and each subject and topic. There are no rankings against other learners.',
        },
        {
            q: 'What does the free plan include?',
            a: earlyAccess
                ? `Right now, everything. The app is in early access and no limits apply. When limits begin, Free will include ${free}.`
                : `Free includes ${free}.`,
        },
        {
            q: 'Can I cancel?',
            a: onSale
                ? 'There is nothing to cancel. You pay once for a fixed time, and it does not renew by itself. When it ends you are back on Free and keep your progress.'
                : 'There is nothing to cancel. Pro is not on sale yet, and the app does not ask for card details.',
        },
    ];
}
