import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { CCE_PATTERN, FREE_LIMITS, planLength, rupees } from '@mantra/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/AppShell';
import { PlanCards } from '@/components/PlanCards';
import { ScreenTabs } from '@/components/ScreenTabs';
import { SpacingCurve } from '@/components/SpacingCurve';
import { buttonClass } from '@/components/ui';

const PROBLEMS = [
    { title: 'Topics fade', body: 'What you finished in June is hard to recall in December.' },
    { title: 'Revision is uneven', body: 'Some topics get five rounds and others get none.' },
    { title: 'Weak areas stay hidden', body: 'Without a record of your answers, you cannot see what costs you marks.' },
    { title: 'Every day starts with a choice', body: 'Deciding what to study next takes time you could spend studying.' },
    { title: 'Progress is hard to see', body: 'Hours studied do not tell you whether you are getting more right.' },
];

const PILLARS = [
    { title: 'Practice', body: 'Answer MCQs by subject, topic or paper. The right answer appears as soon as you choose.' },
    { title: 'Remember', body: 'Every question you answer gets a date to come back. The gap grows as you keep getting it right.' },
    { title: 'Improve', body: 'See your accuracy by subject and topic, then practise the weakest one in a tap.' },
];

const REVISION_STEPS = [
    { title: 'Learn', body: 'Answer a question for the first time.' },
    { title: 'Revisit', body: 'It returns after about 1, 3, 7, 14 and 30 days. A wrong answer returns the next day.' },
    { title: 'Strengthen', body: 'Say whether you guessed, were unsure or were sure. That changes the next gap.' },
    { title: 'Keep', body: 'Questions you know well come back months apart, so your time goes to the rest.' },
];

const FEATURES = [
    {
        title: 'Smart Revision',
        body: 'Due questions grouped by topic, with how late each one is.',
        image: 'part-revision',
        alt: 'A revision card for Current Affairs showing questions due, when they were last practised and how late they are.',
    },
    {
        title: 'Daily MCQ practice',
        body: 'One question at a time, with the reason behind the answer where we have one.',
        image: 'part-question',
        alt: 'A question on Multi-Lane Free Flow tolling with the right option marked and an explanation.',
    },
    {
        title: 'Previous-year questions',
        body: 'Practise one paper at a time. Papers appear here as they are added.',
        image: 'part-papers',
        alt: 'The previous-year section of Practice, with subjects listed below it.',
    },
    {
        title: 'Mock tests',
        body: `${CCE_PATTERN.questions} questions in ${CCE_PATTERN.durationMinutes / 60} hours, with one-third off for a wrong answer, as in the BPSC CCE prelims.`,
        image: 'part-mock',
        alt: 'A mock report adding up marks for right answers, wrong answers and blanks.',
    },
    {
        title: 'Performance analytics',
        body: 'Every subject and topic, weakest first, from your own answers.',
        image: 'part-topics',
        alt: 'Accuracy by topic with a practise button beside each one.',
    },
    {
        title: 'Personalised study plan',
        body: 'Each day: what to revise, how many new questions, and when a mock is due.',
        image: 'part-plan',
        alt: "Today's plan listing revision due, new questions to practise and a mock for the week.",
    },
];

const STEPS = [
    { title: 'Select your exam', body: 'Add the date if you know it, and a daily target.' },
    { title: 'Start practising', body: 'Your plan opens with questions you have not tried.' },
    { title: 'Revise when it is due', body: 'Home shows what has come back today.' },
    { title: 'Track your performance', body: 'See which topics are rising and which are not.' },
    { title: 'Improve through consistency', body: 'A small target met on most days adds up.' },
];

function questions(earlyAccess: boolean | undefined, onSale: boolean): { q: string; a: string }[] {
    const free = `${FREE_LIMITS.practicePerDay} practice and ${FREE_LIMITS.revisionPerDay} revision questions a day, practice by subject, topic and paper, and basic progress tracking`;
    return [
        {
            q: 'Who is it for?',
            a: 'Anyone preparing for BPSC CCE, BPSC TRE, BSSC, Bihar Police or another Bihar government exam. The full mock follows the BPSC CCE prelims. Other exams do not have their own mock pattern yet.',
        },
        {
            q: 'How does Smart Revision work?',
            a: 'Each question you answer gets a date to come back. Right answers return after longer and longer gaps, and wrong ones return the next day. While revising you also say how sure you were, which changes the next gap. If you set an exam date, new revision dates fall before it.',
        },
        {
            q: 'Is it suitable for beginners?',
            a: 'Yes. You do not need a test score to begin. Pick a daily target, 20 questions is enough to start, and the plan gives you questions you have not tried.',
        },
        {
            q: 'Are there previous-year questions?',
            a: 'Previous-year questions are grouped by paper, to practise or to take as a timed mock. Papers appear in Practice as they are added to the question bank.',
        },
        {
            q: 'How is my progress tracked?',
            a: 'From your own answers only. You see accuracy by week, the days you practised, your revision backlog and each subject and topic. There are no rankings against other learners.',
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
            <header className="border-b border-line-soft bg-surface">
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-5 py-3 lg:px-8">
                    <Logo />
                    <nav aria-label="Page" className="ml-auto hidden gap-6 text-sm font-medium text-ink-muted md:flex">
                        <a className="hover:text-ink" href="#how-it-works">How it works</a>
                        <a className="hover:text-ink" href="#plans">Free and Pro</a>
                        <a className="hover:text-ink" href="#questions">Questions</a>
                    </nav>
                    <Link to="/login" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
                        Sign in
                    </Link>
                </div>
            </header>

            <main>
                <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-12 lg:grid-cols-[1.1fr_1fr] lg:px-8 lg:py-20">
                    <div>
                        <h1 className="text-[min(32px,6.8vw)] font-bold leading-[1.15] tracking-tight text-navy sm:text-[40px]">
                            {/* Each promise on its own line, sized to fit one on a phone. */}
                            <span className="block">Prepare for BPSC. </span>
                            <span className="block">Remember What You Study. </span>
                            <span className="block">Improve Every Day.</span>
                        </h1>
                        <p className="mt-5 max-w-[52ch] text-[17px] leading-relaxed text-ink-muted">
                            An intelligent preparation platform combining daily MCQ practice, smart revision, and
                            performance tracking to help you prepare more systematically for Bihar government
                            examinations.
                        </p>
                        <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                            <Link to="/login" className={buttonClass({ variant: 'accent', size: 'lg' })}>
                                Start Your Preparation
                            </Link>
                            <a href="#how-it-works" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
                                Explore How It Works
                            </a>
                        </div>
                        <p className="mt-6 text-[13px] text-ink-muted">
                            For BPSC CCE, BPSC TRE, BSSC and Bihar Police aspirants.
                        </p>
                    </div>
                    <div>
                        <div className="flex items-start justify-center gap-5">
                            <Phone image="home-phone" alt="Home: today's plan with revision due, new questions and a weekly mock." />
                            <Phone
                                image="question-phone"
                                alt="A revision question after answering, asking how sure you were and showing when it will return."
                                className="mt-12 hidden sm:block"
                            />
                        </div>
                        <SampleNote className="text-center" />
                    </div>
                </section>

                <section className="border-y border-line-soft bg-surface">
                    <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 lg:grid-cols-[1fr_1.6fr] lg:px-8 lg:py-20">
                        <Heading title="Where months of study slip away">
                            Most aspirants work hard. These are the gaps that hard work alone does not close.
                        </Heading>
                        <dl className="divide-y divide-line-soft">
                            {PROBLEMS.map(({ title, body }) => (
                                <div key={title} className="grid gap-1 py-4 first:pt-0 last:pb-0 sm:grid-cols-[15rem_1fr] sm:gap-6">
                                    <dt className="font-semibold text-navy">{title}</dt>
                                    <dd className="text-ink-muted">{body}</dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                </section>

                <Section>
                    <Heading title="Practice, remember, improve">Three habits in one place, each feeding the next.</Heading>
                    <dl className="mt-10 grid gap-8 md:grid-cols-3">
                        {PILLARS.map(({ title, body }) => (
                            <div key={title} className="border-t-2 border-brand pt-5">
                                <dt className="text-xl font-semibold text-navy">{title}</dt>
                                <dd className="mt-2 leading-relaxed text-ink-muted">{body}</dd>
                            </div>
                        ))}
                    </dl>
                </Section>

                <section id="how-it-works" className="scroll-mt-4 bg-navy text-white">
                    <div className="mx-auto max-w-6xl px-5 py-16 lg:px-8 lg:py-20">
                        <h2 className="text-balance text-[26px] font-bold tracking-tight sm:text-[32px]">
                            How Smart Revision works
                        </h2>
                        <p className="mt-3 max-w-[60ch] text-[17px] text-white/80">
                            What you see once fades quickly. Coming back to it as it starts to fade helps it last longer
                            each time.
                        </p>
                        <div className="mt-10 grid grid-cols-1 items-center gap-12 lg:grid-cols-[1.25fr_1fr]">
                            <SpacingCurve />
                            <ol className="space-y-5">
                                {REVISION_STEPS.map(({ title, body }, i) => (
                                    <li key={title} className="flex gap-4">
                                        <Step number={i + 1} onNavy />
                                        <div>
                                            <h3 className="font-semibold">{title}</h3>
                                            <p className="mt-0.5 text-white/80">{body}</p>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </div>
                </section>

                <Section>
                    <Heading title="What you will use">Six tools that share one record of your answers.</Heading>
                    <ul className="mt-10 grid gap-x-6 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
                        {FEATURES.map(({ title, body, image, alt }) => (
                            <li key={title} className="flex flex-col">
                                <h3 className="font-semibold text-navy">{title}</h3>
                                <p className="mb-4 mt-1 text-ink-muted">{body}</p>
                                <div className="mt-auto h-64 overflow-hidden rounded-card border border-line bg-canvas px-5 pt-5">
                                    <img
                                        src={`/landing/${image}.webp`}
                                        alt={alt}
                                        loading="lazy"
                                        className="mx-auto h-auto w-full max-w-[350px] rounded-xl"
                                    />
                                </div>
                            </li>
                        ))}
                    </ul>
                    <SampleNote />
                </Section>

                <section className="border-y border-line-soft bg-surface">
                    <div className="mx-auto max-w-6xl px-5 py-16 lg:px-8 lg:py-20">
                        <Heading title="From first question to steady routine" />
                        <ol className="mt-10 grid gap-7 lg:grid-cols-5 lg:gap-6">
                            {STEPS.map(({ title, body }, i) => (
                                <li key={title} className="flex gap-4 lg:block">
                                    <Step number={i + 1} />
                                    <div className="lg:mt-4">
                                        <h3 className="font-semibold text-navy">{title}</h3>
                                        <p className="mt-1 text-ink-muted">{body}</p>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>

                <Section>
                    <Heading title="Look inside">The same screens you get after signing in.</Heading>
                    <div className="mt-8">
                        <ScreenTabs />
                    </div>
                    <SampleNote />
                </Section>

                <section id="plans" className="scroll-mt-4 border-y border-line-soft bg-surface">
                    <div className="mx-auto max-w-6xl px-5 py-16 lg:px-8 lg:py-20">
                        <Heading title="Free and Pro">
                            {earlyAccess
                                ? 'The app is in early access, so everything in Pro is open to everyone for now, free of charge.'
                                : `Start on Free. Pro removes the daily limits and adds mocks and deeper analysis.${price ? '' : ' It is not on sale yet.'}`}
                        </Heading>
                        <div className="mt-8">
                            <PlanCards price={price} />
                        </div>
                    </div>
                </section>

                <section id="questions" className="mx-auto max-w-3xl scroll-mt-4 px-5 py-16 lg:py-20">
                    <Heading title="Questions before you start" />
                    <div className="mt-6 divide-y divide-line border-y border-line">
                        {questions(earlyAccess, Boolean(price)).map(({ q, a }) => (
                            <details key={q} className="group">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold text-navy hover:text-brand [&::-webkit-details-marker]:hidden">
                                    {q}
                                    <ChevronDown className="h-5 w-5 shrink-0 text-ink-faint group-open:rotate-180" aria-hidden="true" />
                                </summary>
                                <p className="pb-5 leading-relaxed text-ink-muted">{a}</p>
                            </details>
                        ))}
                    </div>
                </section>

                <section className="bg-navy text-white">
                    <div className="mx-auto max-w-3xl px-5 py-16 text-center lg:py-20">
                        <h2 className="text-balance text-[28px] font-bold leading-tight tracking-tight sm:text-[36px]">
                            Your Next Attempt Deserves a Better Preparation Strategy.
                        </h2>
                        <Link to="/login" className={buttonClass({ variant: 'accent', size: 'lg' }, 'mt-8')}>
                            Start Preparing Smarter
                        </Link>
                    </div>
                </section>
            </main>

            <footer className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-[13px] text-ink-muted sm:flex-row sm:items-center sm:justify-between lg:px-8">
                <Logo className="text-sm" />
                <p>An independent preparation app, not connected with the Bihar Public Service Commission.</p>
            </footer>
        </>
    );
}

function Section({ children }: { children: ReactNode }) {
    return <section className="mx-auto max-w-6xl px-5 py-16 lg:px-8 lg:py-20">{children}</section>;
}

function Heading({ title, children }: { title: string; children?: ReactNode }) {
    return (
        <div>
            <h2 className="text-balance text-[26px] font-bold leading-tight tracking-tight text-navy sm:text-[32px]">{title}</h2>
            {children && <p className="mt-3 max-w-[60ch] text-[17px] text-ink-muted">{children}</p>}
        </div>
    );
}

function Step({ number, onNavy }: { number: number; onNavy?: boolean }) {
    return (
        <span
            aria-hidden="true"
            className={cn(
                'num grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold',
                onNavy ? 'border border-white/40' : 'bg-brand/10 text-brand',
            )}
        >
            {number}
        </span>
    );
}

function Phone({ image, alt, className }: { image: string; alt: string; className?: string }) {
    return (
        <img
            src={`/landing/${image}.webp`}
            alt={alt}
            width={390}
            height={760}
            className={cn('h-auto w-full min-w-0 max-w-[272px] rounded-[1.75rem] border-[5px] border-navy sm:w-1/2', className)}
        />
    );
}

function SampleNote({ className }: { className?: string }) {
    return <p className={cn('mt-5 text-[13px] text-ink-muted', className)}>Real screens from the app, with a sample learner.</p>;
}
