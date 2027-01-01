import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, LayoutGrid } from 'lucide-react';
import { CCE_PATTERN, FREE_LIMITS } from '@mantra/shared';
import { api } from '@/lib/api';
import { usePlansOnSale } from '@/lib/useBuyPlan';
import { cn } from '@/lib/utils';
import { GoogleButton } from '@/components/GoogleButton';
import { PlansToSee } from '@/components/BuyPlans';
import { Options, Reason, Stem } from '@/components/Question';
import { Room, Sunrise } from '@/components/Room';
import { Answers, SITE_WIDTH, SiteFooter, SiteHeader } from '@/components/Site';
import { buttonClass, linkClass, Ticket } from '@/components/ui';
import { PlanStep } from '@/pages/DashboardPage';

/**
 * What a visitor sees before signing in: what the app is, then the story of one learner.
 * The build writes this page into index.html (prerender.tsx), so nothing here may need a script to be read.
 * What moves is in index.css.
 */
export function LandingPage() {
    const plans = useQuery({ queryKey: ['plans'], queryFn: api.plans, staleTime: Infinity });
    const earlyAccess = plans.data?.earlyAccess;
    const onSale = usePlansOnSale();

    return (
        <>
            <SiteHeader />

            <main>
                <Opening />
                <div className="relative z-10 bg-night text-paper">
                    <Moment
                        title="5:10 a.m. A rented room, far from home."
                        text="The books are stacked higher than the pillow."
                        art={
                            <div className="room">
                                <Room label="A small room at night. A clock shows ten past five. Nine books stand beside the bed, higher than the pillow." />
                            </div>
                        }
                    >
                        <p className="mt-6 text-sm text-night-muted">This is Ravi. He is made up, but his year may look familiar.</p>
                    </Moment>
                    <Moment
                        title={<span lang="hi-Latn">“Ho jayega, beta.”</span>}
                        text="“It will happen, son.” His mother says it on every call."
                        art={<Calls />}
                    />
                    <Moment title="Friends get jobs. Friends get married. Ravi gets another year." art={<Post />} />
                    <Moment title="He reads for eight hours. In the mock, it is gone." art={<Notes />} />
                    <Moment title="Two marks short, he thinks. Then he does the other sums." art={<Sums />} />
                </div>
                <Sunrise />

                <Moment
                    title="One small change: a plan for today."
                    text="Not the whole syllabus. What to revise, what is new, and when to stop."
                    art={
                        <Phone label="The Home screen, with a sample learner">
                            <div data-exam="bpsc_tre">
                                <Ticket title="BPSC TRE" note="Teacher Recruitment Exam" count={96} unit={DAYS} />
                                <p className="mt-5 text-2xl font-bold">Today</p>
                                <ol className="mt-1">
                                    <PlanStep status="done" title="18 questions revised" />
                                    <PlanStep status="now" title="Practise 12 new questions" detail="Not tried before">
                                        <span aria-hidden="true" className={buttonClass({}, 'mt-4 w-full')}>
                                            Start practice <ArrowRight className="size-5" strokeWidth={2.25} />
                                        </span>
                                    </PlanStep>
                                    <PlanStep status="later" title="Take this week's mock" detail="2 hours" />
                                </ol>
                            </div>
                        </Phone>
                    }
                />
                <Moment
                    title="Wrong questions come back."
                    text="Tomorrow if he missed it. After a week, then a month, once he is sure."
                    art={<Try />}
                >
                    <Slips />
                </Moment>
                <Moment
                    title="Sunday, a full mock."
                    text={`${CCE_PATTERN.questions} questions, ${CCE_PATTERN.durationMinutes / 60} hours, and a third of a mark off for every wrong answer or blank, as in the BPSC CCE prelims.`}
                    art={<Mock />}
                />
                <Moment title="Some days the score drops. He returns anyway." art={<Scores />} />

                <div className="relative z-10 bg-dawn text-on-paper">
                    <Moment
                        title="5:10 again. Today Ravi knows where to begin."
                        art={<Room dawn label="The same room at sunrise. A short plan is on the wall, and its first line is ticked." />}
                    />
                </div>
                <div className="bg-exam text-on-exam">
                    <div className={cn(SITE_WIDTH, 'py-24 lg:py-40')}>
                        <h2 className="rise max-w-[14ch] text-display font-bold tracking-[-0.03em]">Your story isn't over.</h2>
                        <p className="mt-5 text-xl font-semibold">Start with today's questions.</p>
                        <GoogleButton onCard className={cn(GOOGLE, 'mt-8')} />
                    </div>
                </div>

                <section id="plans" className={cn(SITE_WIDTH, 'scroll-mt-16 py-16 lg:py-28')}>
                    <h2 className="rise text-story font-bold tracking-[-0.03em]">Pay only for what you study.</h2>
                    <p className="mb-6 mt-4 max-w-[56ch] text-lg text-ink-muted lg:mb-8">
                        {earlyAccess
                            ? 'Everything is open to everyone for now, free of charge. This is what each plan opens, and what it will cost.'
                            : 'This is what each plan opens, and what it costs. You pay once.'}
                    </p>
                    <PlansToSee />
                    <FreeOfCharge earlyAccess={earlyAccess} />
                </section>

                <section className={cn(SITE_WIDTH, 'grid-page gap-y-4 pb-16 lg:pb-28')}>
                    <h2 className="text-2xl font-bold lg:col-span-4">Before you start</h2>
                    <div className="lg:col-span-8">
                        <Answers of={questions(earlyAccess, onSale)} />
                    </div>
                </section>
            </main>

            <SiteFooter />
        </>
    );
}

const FREE = [
    { count: FREE_LIMITS.practicePerDay, what: 'practice questions', often: 'every day' },
    { count: FREE_LIMITS.revisionPerDay, what: 'revision questions', often: 'every day' },
    { count: 1, what: 'section of a monthly magazine', often: 'once' },
    { count: 2, what: 'General Studies tests', often: 'once: a subject and a full one' },
];

/** What nobody has to pay for, and where to start. */
function FreeOfCharge({ earlyAccess }: { earlyAccess: boolean | undefined }) {
    return (
        <div className="grid-page mt-14 items-center lg:mt-20">
            <div className="lg:col-span-5">
                <h3 className="text-2xl font-bold">Start without paying</h3>
                <p className="mt-2 max-w-[44ch] text-ink-muted">
                    {earlyAccess ? 'Nothing costs anything today. When plans go on sale, this much stays free.' : 'This much is free, for as long as you like.'}
                </p>
                <GoogleButton className={cn(GOOGLE, 'mt-5')} />
                <p className="mt-3">
                    <Link to="/plans" className={cn(linkClass, 'gap-1.5')}>
                        Compare free and paid <ArrowRight className="size-5" />
                    </Link>
                </p>
            </div>
            <ul className="grid grid-cols-2 gap-x-6 lg:col-span-7">
                {FREE.map(({ count, what, often }) => (
                    <li key={what} className="border-t py-4">
                        <p className="num text-figure font-bold tracking-[-0.03em]">{count}</p>
                        <p className="leading-snug">{what}</p>
                        <p className="text-sm text-ink-muted">{often}</p>
                    </li>
                ))}
            </ul>
        </div>
    );
}

const GOOGLE = 'min-h-15 w-full gap-3 px-7 sm:w-auto';
const DAYS = (
    <>
        days
        <br />
        to go
    </>
);

const order = (i: number) => ({ '--i': i }) as CSSProperties;

interface DeckCard {
    code: string;
    name: string;
    colour?: string;
    exam?: string;
    /** Not in the app yet. */
    soon?: boolean;
}

/** From the back to the front, where the last one is the learner's own. */
const DECK: DeckCard[] = [
    { code: 'UPSC CSE', name: 'Civil Services', colour: 'bg-bad-solid text-paper', soon: true },
    { code: 'IBPS PO', name: 'Probationary Officer', colour: 'bg-good-solid text-paper', soon: true },
    { code: 'SSC CGL', name: 'Combined Graduate Level', colour: 'bg-review-solid text-paper', soon: true },
    { code: 'BSSC', name: 'Graduate or Inter Level', exam: 'bssc' },
    { code: 'BPSC CCE', name: 'Combined Competitive Exam', exam: 'bpsc_cce' },
];
const FRONT = {
    code: 'BPSC TRE',
    name: 'Teacher Recruitment Exam',
    count: 108,
    facts: [
        { label: 'Today', value: '20 questions' },
        { label: 'Time', value: 'About 10 min' },
    ],
};

function Opening() {
    return (
        <div className="overflow-x-clip">
            <div className={cn(SITE_WIDTH, 'grid-page items-center pb-16 pt-6 lg:min-h-[calc(100svh-4rem)] lg:pb-8 lg:pt-4')}>
                <div className="stagger lg:col-span-7">
                    <h1 className="text-display font-bold tracking-[-0.035em]">Pick your exam. Know what to do today.</h1>
                    <p className="arrive mt-6 max-w-[34ch] text-stem text-ink-muted lg:text-xl/snug">
                        Daily practice, timed mocks, and revision that brings back what you got wrong.
                    </p>
                    <div className="arrive mt-7">
                        <GoogleButton className={GOOGLE} />
                    </div>
                    <p className="arrive mt-3 text-sm text-ink-muted">Free to start. Your first questions are a minute away.</p>
                </div>
                <div className="lg:col-span-5">
                    <Deck />
                    <p className="relative mt-3 text-center text-sm text-ink-muted lg:mt-8">The numbers are an example. You set your own date and target.</p>
                </div>
            </div>
        </div>
    );
}

/** The exam cards. A capable phone or computer turns them into a deep drawer of cards once the page can be read. */
function Deck() {
    const canvas = useRef<HTMLCanvasElement>(null);
    const front = useRef<HTMLLIElement>(null);
    const [deep, setDeep] = useState(false);

    useEffect(() => {
        if (!isCapable()) return;
        let stop: (() => void) | null = null;
        let gone = false;
        const start = async () => {
            const { openDrawer } = await import('@/lib/drawer');
            if (gone || !front.current || !canvas.current) return;
            const looks = [...front.current.parentElement!.children].map((card) => getComputedStyle(card.matches('[data-front]') ? card.firstElementChild! : card));
            const cards = [...DECK, { ...FRONT, ticket: { count: String(FRONT.count), unit: ['days', 'to go'] as [string, string], facts: FRONT.facts } }];
            stop = await openDrawer(
                canvas.current,
                front.current,
                cards.map((card, i) => ({ ...card, colour: looks[i]!.backgroundColor, ink: looks[i]!.color })),
                () => setDeep(false),
            );
            if (gone) stop?.();
            else setDeep(Boolean(stop));
        };
        // After the headline, the button and the flat cards are on screen.
        const wait = setTimeout(() => void start().catch(() => setDeep(false)), 900);
        return () => {
            gone = true;
            clearTimeout(wait);
            stop?.();
        };
    }, []);

    return (
        <div className="relative lg:mx-auto lg:max-w-[440px]">
            <ul className={cn(deep && 'opacity-0')}>
                {DECK.map(({ code, name, colour, exam, soon }, i) => (
                    <li
                        key={code}
                        data-exam={exam}
                        style={order(i)}
                        className={cn('deal -mb-6 flex items-start justify-between gap-3 rounded-t-card px-5 pb-10 pt-4', colour ?? 'bg-exam text-on-exam')}
                    >
                        <span>
                            <b className="block text-xl font-bold">{code}</b>
                            <span className="block opacity-90">{name}</span>
                        </span>
                        {soon && <span className="mt-0.5 rounded-[10px] border-[1.5px] px-2.5 py-0.5 text-sm font-semibold" style={{ borderColor: 'currentColor' }}>Soon</span>}
                    </li>
                ))}
                <li ref={front} data-front="" data-exam="bpsc_tre" className="deal" style={order(DECK.length)}>
                    <Ticket title={FRONT.code} note={FRONT.name} count={FRONT.count} unit={DAYS} facts={FRONT.facts} />
                </li>
            </ul>
            <canvas
                ref={canvas}
                aria-hidden="true"
                className={cn(
                    'pointer-events-none absolute -left-4 -top-12 h-[calc(100%+6rem)] w-[calc(100%+2rem)] lg:-left-28 lg:-top-32 lg:h-[calc(100%+13rem)] lg:w-[calc(100%+7rem+max(2.5rem,(100vw-70rem)/2))]',
                    !deep && 'opacity-0',
                )}
            />
        </div>
    );
}

/** Strong enough to draw the drawer without slowing the page, on a connection that will not notice it. */
function isCapable(): boolean {
    const { connection, deviceMemory = 8, hardwareConcurrency = 8 } = navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
        deviceMemory?: number;
    };
    return (
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
        !connection?.saveData &&
        (connection?.effectiveType ?? '4g') === '4g' &&
        deviceMemory >= 4 &&
        hardwareConcurrency >= 4
    );
}

/** One thing that happens to Ravi. Large words first, then one picture. */
function Moment({ title, text, art, children }: { title: ReactNode; text?: string; art: ReactNode; children?: ReactNode }) {
    return (
        <section className={cn(SITE_WIDTH, 'group/moment grid-page items-center py-16 lg:min-h-[86vh] lg:py-24')}>
            <div className="lg:col-span-6 lg:row-start-1 lg:group-even/moment:col-start-7">
                <h2 className="rise max-w-[15ch] text-story font-bold tracking-[-0.025em]">{title}</h2>
                {text && (
                    <p className="rise mt-5 max-w-[38ch] text-lg lg:text-stem" style={order(2)}>
                        {text}
                    </p>
                )}
                {children}
            </div>
            <div className="rise lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:group-even/moment:col-start-1" style={order(1)}>
                {art}
            </div>
        </section>
    );
}

/** The same call, the same words. */
function Calls() {
    return (
        <ul aria-label="Calls from his mother" className="mx-auto max-w-[420px] space-y-2">
            {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Tonight'].map((day, i) => (
                <li key={day} className="rise" style={order(i * 2)}>
                    <div className={cn('flex items-center gap-4 rounded-card px-4 py-3.5', i === 4 ? 'bg-marker text-on-paper' : 'bg-night-raised')}>
                        <span aria-hidden="true" className={cn('grid size-11 shrink-0 place-items-center rounded-control font-bold', i === 4 ? 'bg-paper' : 'bg-night')}>
                            M
                        </span>
                        <span className="flex-1 text-lg/snug font-semibold">Maa</span>
                        <span className={i === 4 ? 'font-semibold' : 'text-night-muted'}>{day}</span>
                    </div>
                </li>
            ))}
        </ul>
    );
}

/** What the post brought each of them. */
function Post() {
    const letters = [
        { what: 'Joining letter', who: 'Aman', colour: 'bg-good-solid', turn: '-rotate-3' },
        { what: 'Wedding card', who: 'Neha', colour: 'bg-bad-solid', turn: 'rotate-2 lg:ml-16' },
        { what: 'Admit card', who: 'Ravi, again', colour: 'bg-paper text-on-paper', turn: '-rotate-1 lg:ml-6' },
    ];
    return (
        <ul className="mx-auto max-w-[460px]">
            {letters.map(({ what, who, colour, turn }, i) => (
                <li key={what} className="rise -mt-4 first:mt-0" style={order(i * 3)}>
                    <div className={cn('max-w-[380px] rounded-card px-5 pb-8 pt-4', colour, turn)}>
                        <p className="text-2xl font-bold">{what}</p>
                        <p className="mt-1 text-lg">{who}</p>
                    </div>
                </li>
            ))}
        </ul>
    );
}

/** Eight hours of notes, as clear as they are by the time of the mock. */
const NOTES = [
    'Article 14. Equality before the law.',
    'Article 19. Freedom of speech.',
    'Article 21. Life and personal liberty.',
    'Article 32. The right to go to court.',
    'Article 44. A uniform civil code.',
    'Article 51A. Fundamental duties.',
    'Article 72. Pardon by the President.',
    'Article 110. Money bills.',
];

function Notes() {
    return (
        <div role="img" aria-label="Eight lines of notes. The first is clear, and each one after it is fainter." className="notes mx-auto max-w-[460px] rounded-card bg-paper px-5 py-3 text-on-paper">
            {NOTES.map((note, i) => (
                <p key={note} className="border-b py-2.5 text-lg/snug font-semibold last:border-0" style={{ borderColor: '#e3e4ea' }}>
                    <span className="forget block" style={{ ...order(i), opacity: Math.max(0.05, 1 - i * 0.15) }}>
                        {note}
                    </span>
                </p>
            ))}
        </div>
    );
}

function Sums() {
    const rows = [
        ['Age limit', 'one year closer'],
        ['Attempts', 'one fewer'],
        ['Savings', 'thinner'],
    ];
    return (
        <div className="mx-auto max-w-[460px]">
            <p aria-hidden="true" className="num text-numeral font-bold tracking-[-0.05em] text-marker">
                −2
            </p>
            <dl className="mt-10 border-t border-night-muted/40">
                {rows.map(([name, value], i) => (
                    <div key={name} className="rise flex justify-between gap-4 border-b border-night-muted/40 py-4 text-lg" style={order(i * 2)}>
                        <dt className="text-night-muted">{name}</dt>
                        <dd className="font-semibold">{value}</dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}

/** The sizes a phone would use, whatever screen this is on. */
const PHONE_TYPE = { '--text-xl': '24px', '--text-2xl': '34px', '--text-count': '100px' } as CSSProperties;

/** A piece of the real app, at the size of a phone. */
function Phone({ label, children }: { label: string; children: ReactNode }) {
    return (
        <figure className="mx-auto max-w-[380px]">
            <div style={PHONE_TYPE} className="still overflow-clip rounded-[36px] border-[8px] border-ink-solid bg-canvas p-4">
                {children}
            </div>
            <figcaption className="mt-3 text-center text-sm text-ink-muted">{label}.</figcaption>
        </figure>
    );
}

/** Missed on Monday, back on Tuesday. */
function Slips() {
    return (
        <div aria-hidden="true" className="slips mt-8 grid max-w-[440px] grid-cols-2 gap-3 overflow-clip">
            <div className="relative rounded-card border-2 border-dashed border-bad px-4 py-3 text-bad">
                <p className="text-sm">Monday</p>
                <p className="text-xl font-bold">Wrong</p>
                <div className="slip-out absolute -inset-0.5 rounded-card bg-bad-solid px-4 py-3.5 text-paper opacity-0">
                    <p className="text-sm">Monday</p>
                    <p className="text-xl font-bold">Wrong</p>
                </div>
            </div>
            <div className="slip-in rounded-card bg-review-solid px-4 py-3.5 text-paper">
                <p className="text-sm">Tuesday</p>
                <p className="text-xl font-bold">It is back</p>
            </div>
        </div>
    );
}

/** Also the sample solution on the Plans page. */
export const SAMPLE = {
    stem: 'What does Article 14 of the Constitution of India give to every person?',
    options: [
        { key: 'A', text: 'Freedom of speech' },
        { key: 'B', text: 'Equality before the law' },
        { key: 'C', text: 'The right to vote' },
        { key: 'D', text: 'Free legal aid' },
    ],
    correctKey: 'B',
    explanation: 'Article 14 covers every person in India, not only citizens. Freedom of speech is in Article 19, and it is for citizens.',
};

/** The app's own question, working. */
function Try() {
    const [pick, setPick] = useState<string | null>(null);
    const right = pick === SAMPLE.correctKey;
    return (
        <section aria-label="Try a question" className="mx-auto max-w-[480px] overflow-clip rounded-card border">
            <div className="p-4 lg:p-6">
                <p className="mb-2 text-sm text-ink-muted">Your turn. Tap an answer.</p>
                <Stem as="h2">{SAMPLE.stem}</Stem>
                <Options options={SAMPLE.options} selected={pick} correctKey={pick ? SAMPLE.correctKey : undefined} onSelect={setPick} />
                {pick && <Reason question={SAMPLE} />}
            </div>
            <div role="status">
                {pick && (
                    <div className={cn('p-4 text-paper lg:px-6', right ? 'bg-good-solid' : 'bg-bad-solid')}>
                        <p className="text-xl font-bold">{right ? 'Right' : `Wrong. It is ${SAMPLE.correctKey}`}</p>
                        <p className="mt-0.5">{right ? 'In the app it would come back in a few days.' : 'In the app it would come back tomorrow.'}</p>
                        <GoogleButton onCard className="mt-4 w-full gap-3" />
                    </div>
                )}
            </div>
        </section>
    );
}

const BLANK = new Set([4, 9, 17, 22, 28, 33, 34, 35, 36, 37, 38, 39, 40, 41]);

/** The mock's own top row and question list, part way through. */
function Mock() {
    return (
        <Phone label="A mock in progress, with a sample learner">
            <div aria-hidden="true">
                <div className="flex items-center justify-between font-semibold">
                    <span className="num flex items-center gap-1.5 rounded-[10px] bg-raised px-2.5 py-1.5 text-lg/snug font-bold">
                        <Clock className="size-5" /> 1:12:40
                    </span>
                    <span className="flex items-center gap-1.5">
                        <LayoutGrid className="size-5 text-ink-muted" /> 28 done
                    </span>
                </div>
                <div className="paper num mt-4 grid grid-cols-6 gap-2 font-semibold">
                    {Array.from({ length: 42 }, (_, i) => (
                        <span
                            key={i}
                            style={order(i)}
                            className={cn(
                                !BLANK.has(i) && 'fill-in',
                                'grid h-11 place-items-center rounded-[12px] border',
                                i === 33 && 'outline-2 outline-offset-2 outline-ink',
                                BLANK.has(i) ? 'border-dashed border-edge' : 'border-brand bg-brand text-on-brand',
                            )}
                        >
                            {i + 1}
                        </span>
                    ))}
                </div>
            </div>
        </Phone>
    );
}

/** Heights drawn by eye, so no figure is given. */
function Scores() {
    return (
        <figure>
            <div role="img" aria-label="Scores of nine mocks. Some are lower than the one before, and the last is the highest." className="scores flex h-64 items-end gap-2 border-b-2 border-ink lg:h-80 lg:gap-3">
                {[38, 46, 41, 55, 60, 47, 66, 58, 78].map((height, i, all) => (
                    <span
                        key={i}
                        className={cn('grow-up flex-1 rounded-t-[10px]', height < (all[i - 1] ?? 0) ? 'bg-bad-solid' : i === all.length - 1 ? 'bg-brand' : 'bg-line')}
                        style={{ ...order(i), height: `${height}%` }}
                    />
                ))}
            </div>
            <figcaption className="mt-3 text-sm text-ink-muted">An illustration, not real scores.</figcaption>
        </figure>
    );
}

function questions(earlyAccess: boolean | undefined, onSale: boolean | undefined): { q: string; a: string }[] {
    const free = `${FREE_LIMITS.practicePerDay} practice and ${FREE_LIMITS.revisionPerDay} revision questions a day, practice by subject, topic and paper, and basic progress tracking. Once each, you can also read one section of monthly current affairs, take one General Studies subject test and take one full-length General Studies test`;
    return [
        {
            q: 'Who is it for?',
            a: 'Anyone preparing for a competitive exam. You can choose BPSC CCE, BPSC TRE, BSSC or Bihar Police today, and more exams are on the way. The full mock follows the BPSC CCE prelims. Other exams do not have their own mock pattern yet.',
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
            a: onSale !== false
                ? 'There is nothing to cancel. A plan is paid once for a fixed time, and it does not renew by itself. When it ends you are back on Free and keep your progress.'
                : 'There is nothing to cancel. Plans are not on sale yet, and the app does not ask for card details.',
        },
    ];
}
