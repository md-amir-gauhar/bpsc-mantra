import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { CCE_PATTERN, FREE_LIMITS, planLength, rupees } from '@mantra/shared';
import { api } from '@/lib/api';
import { Logo } from '@/components/AppShell';
import { Reveal } from '@/components/Motion';
import { PlanCards } from '@/components/PlanCards';
import { Explanation, Options } from '@/components/Question';
import { ScreenTabs } from '@/components/ScreenTabs';
import { SpacingCurve } from '@/components/SpacingCurve';
import { Button, buttonClass } from '@/components/ui';
import { Step } from '@/pages/LoginPage';

const HELPS = [
    { title: 'Topics fade', body: 'Every question you answer gets a date to come back. The gap grows as you keep getting it right.' },
    { title: 'Revision is uneven', body: 'Revise shows each topic that is due and how late it is, so none is left out.' },
    { title: 'Weak areas stay hidden', body: 'Progress lists your subjects and topics, weakest first, from your own answers.' },
    { title: 'Every day starts with a choice', body: 'Home gives you one thing to do now, then the rest of the day.' },
];

const REVISION_STEPS = [
    { title: 'Learn', body: 'Answer a question for the first time.' },
    { title: 'Revisit', body: 'It returns after about 1, 3, 7, 14 and 30 days. A wrong answer returns the next day.' },
    { title: 'Say how sure you were', body: 'Guessed, unsure or sure. That changes the next gap.' },
    { title: 'Keep', body: 'Questions you know well come back months apart, so your time goes to the rest.' },
];

const PARTS = [
    { title: 'Practice', body: 'By subject, topic or previous-year paper. The right answer appears as soon as you choose.' },
    { title: 'Revision', body: 'What is due today, grouped by topic.' },
    {
        title: 'Mocks',
        body: `${CCE_PATTERN.questions} questions in ${CCE_PATTERN.durationMinutes / 60} hours, with one-third off for a wrong answer or a blank, as in the BPSC CCE prelims.`,
    },
    { title: 'Current affairs', body: 'Read a month as a PDF or picture, then practise its questions.' },
    { title: 'Progress', body: 'Accuracy by week, subject and topic. No rankings against other learners.' },
];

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

/** What a visitor sees at `/` before signing in. */
export function LandingPage() {
    const plans = useQuery({ queryKey: ['plans'], queryFn: api.plans, staleTime: Infinity });
    const earlyAccess = plans.data?.earlyAccess;
    const price = plans.data?.plans.map(({ pricePaise, months }) => `${rupees(pricePaise)} for ${planLength(months)}`).join(', ');

    return (
        <>
            <header className="border-b border-line">
                <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between gap-6 px-4">
                    <Logo />
                    <nav aria-label="Page" className="ml-auto hidden gap-6 md:flex">
                        {[
                            ['#how-it-works', 'How it works'],
                            ['#plans', 'Free and Pro'],
                            ['#questions', 'Questions'],
                        ].map(([href, label]) => (
                            <a key={href} href={href} className="flex min-h-11 items-center text-ink-muted hover:text-ink">
                                {label}
                            </a>
                        ))}
                    </nav>
                    <Link to="/login" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
                        Sign in
                    </Link>
                </div>
            </header>

            <main>
                <section className="mx-auto grid max-w-[1120px] items-start gap-x-16 gap-y-10 px-4 pb-12 pt-8 lg:grid-cols-2 lg:pb-20 lg:pt-16">
                    <div>
                        <h1 className="text-[min(30px,7.4vw)] font-semibold leading-[1.15] sm:text-[40px]">
                            <span className="block">Prepare for BPSC. </span>
                            <span className="block">Remember what you study. </span>
                            <span className="block">Improve every day.</span>
                        </h1>
                        <p className="mt-4 max-w-[52ch] text-[17px] text-ink-muted">
                            Daily practice, revision on the right day and a clear record of what you get wrong, for BPSC CCE,
                            BPSC TRE, BSSC, Bihar Police and other Bihar government exams.
                        </p>
                        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                            <Link to="/login" className={buttonClass({})}>
                                Start your preparation
                            </Link>
                            <a href="#how-it-works" className={buttonClass({ variant: 'secondary' })}>
                                See how it works
                            </a>
                        </div>
                        <p className="mt-3 text-ink-muted">Sign in with Google, choose your exam, and your first set is ready.</p>
                    </div>
                    <SampleQuestion />
                </section>

                <hr className="border-line" />
                <Part>
                    <Heading title="Where months of study slip away">What makes hard work fade, and what the app does about it.</Heading>
                    <Rows rows={HELPS} />
                </Part>

                <section id="how-it-works" className="scroll-mt-4 bg-raised">
                    <div className="mx-auto max-w-[1120px] px-4 py-12 lg:py-20">
                        <Heading title="How revision works">
                            What you see once fades quickly. Coming back to it as it starts to fade helps it last longer each time.
                        </Heading>
                        <div className="mt-8 grid grid-cols-1 items-center gap-x-16 gap-y-10 lg:grid-cols-2">
                            <SpacingCurve />
                            <ol className="space-y-4">
                                {REVISION_STEPS.map(({ title, body }, i) => (
                                    <li key={title} className="flex gap-3">
                                        <Step>{i + 1}</Step>
                                        <div>
                                            <h3 className="font-semibold leading-snug">{title}</h3>
                                            <p className="text-ink-muted">{body}</p>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </div>
                </section>

                <Part>
                    <Heading title="What is inside">Five parts that share one record of your answers.</Heading>
                    <Rows rows={PARTS} />
                    <div className="mt-10">
                        <ScreenTabs />
                        <p className="mt-3 text-sm text-ink-muted">Real screens from the app, with a sample learner.</p>
                    </div>
                </Part>

                <section id="plans" className="scroll-mt-4 border-y border-line">
                    <div className="mx-auto max-w-[1120px] px-4 py-12 lg:py-20">
                        <Heading title="Free and Pro">
                            {earlyAccess
                                ? 'The app is in early access, so everything in Pro is open to everyone for now, free of charge.'
                                : `Start on Free. Pro removes the daily limits and adds mocks and deeper analysis.${price ? '' : ' It is not on sale yet.'}`}
                        </Heading>
                        <div className="mt-6">
                            <PlanCards price={price} />
                        </div>
                    </div>
                </section>

                <section id="questions" className="mx-auto max-w-[1120px] scroll-mt-4 px-4 py-12 lg:py-20">
                    <Heading title="Questions before you start" />
                    <div className="mt-4 max-w-[760px] border-b border-line">
                        {questions(earlyAccess, Boolean(price)).map(({ q, a }) => (
                            <details key={q} className="group border-t border-line">
                                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-2 font-semibold hover:bg-raised [&::-webkit-details-marker]:hidden">
                                    {q}
                                    <ChevronDown className="h-5 w-5 shrink-0 text-brand transition-transform group-open:rotate-180" aria-hidden="true" />
                                </summary>
                                <p className="pb-4 text-ink-muted">{a}</p>
                            </details>
                        ))}
                    </div>
                </section>

                <section className="bg-raised">
                    <div className="mx-auto max-w-[1120px] px-4 py-12 lg:py-16">
                        <h2 className="max-w-[24ch] text-balance text-[26px] font-semibold leading-tight sm:text-[36px]">
                            Your next attempt deserves a better preparation strategy.
                        </h2>
                        <Link to="/login" className={buttonClass({}, 'mt-6 w-full sm:w-auto')}>
                            Start your preparation
                        </Link>
                    </div>
                </section>
            </main>

            <footer className="mx-auto flex max-w-[1120px] flex-col gap-3 px-4 py-8 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between">
                <Logo className="text-ink" />
                <p>An independent preparation app, not connected with the Bihar Public Service Commission.</p>
            </footer>
        </>
    );
}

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

/** One question to try before signing in, on the app's own question parts. */
function SampleQuestion() {
    const [picked, setPicked] = useState<string | null>(null);
    return (
        <section aria-label="Try a question" className="rounded border border-edge px-4 pb-4 pt-4">
            <p className="font-semibold text-brand">Try one now</p>
            <h2 className="mt-1 text-[19px] font-semibold leading-normal">{SAMPLE.stem}</h2>
            <Options
                options={SAMPLE.options}
                selected={picked}
                correctKey={picked ? SAMPLE.correctKey : undefined}
                onSelect={setPicked}
            />
            <div aria-live="polite">
                {picked ? (
                    <Reveal>
                        <Explanation>{SAMPLE.explanation}</Explanation>
                        <p className="mt-2 text-ink-muted">
                            {picked === SAMPLE.correctKey
                                ? 'In the app, this question would come back in a few days, then after longer gaps.'
                                : 'In the app, this question would come back tomorrow.'}
                        </p>
                        <Button variant="ghost" size="sm" className="-ml-3" onClick={() => setPicked(null)}>
                            Try again
                        </Button>
                    </Reveal>
                ) : (
                    <p className="mt-3 text-ink-muted">Tap an answer to see how practice works.</p>
                )}
            </div>
        </section>
    );
}

function Part({ children }: { children: ReactNode }) {
    return <section className="mx-auto max-w-[1120px] px-4 py-12 lg:py-20">{children}</section>;
}

function Rows({ rows }: { rows: { title: string; body: string }[] }) {
    return (
        <dl className="mt-6 border-b border-line">
            {rows.map(({ title, body }) => (
                <div key={title} className="grid gap-x-8 border-t border-line py-3 sm:grid-cols-[16rem_1fr]">
                    <dt className="font-semibold">{title}</dt>
                    <dd className="text-ink-muted">{body}</dd>
                </div>
            ))}
        </dl>
    );
}

function Heading({ title, children }: { title: string; children?: ReactNode }) {
    return (
        <div>
            <h2 className="text-balance text-[26px] font-semibold leading-tight sm:text-[32px]">{title}</h2>
            {children && <p className="mt-2 max-w-[60ch] text-[17px] text-ink-muted">{children}</p>}
        </div>
    );
}
