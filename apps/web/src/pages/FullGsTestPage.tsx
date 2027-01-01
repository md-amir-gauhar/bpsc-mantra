import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
    DIFFICULTY_NAMES,
    fitSubjects,
    notEnough,
    pickTypes,
    shortOf,
    shortText,
    spread,
    stockTotal,
    typesTotal,
    type Stock,
} from '@mantra/shared';
import { api } from '@/lib/api';
import type { GsOverview } from '@/lib/types';
import { freeTry, useMe } from '@/lib/useMe';
import { useStartAttempt } from '@/lib/useStartAttempt';
import { cn, formatMarks, plural } from '@/lib/utils';
import { CountInput } from '@/components/CountInput';
import { inDifficulty, KindFields, mixOf, mixText, Problem, totalOf, typesOf, USUAL_KIND } from '@/components/GsChoices';
import { PlanOnly } from '@/components/PlanOnly';
import { TestSetupSkeleton } from '@/components/Skeletons';
import { BackLink, Button, Card, Label, Ledger, LoadError, Page, Progress, Switch, Tabs } from '@/components/ui';

const HOME = '/practice/general-studies';

export function FullGsTestPage() {
    return (
        <Page title="Full-length test" back={<BackLink to={HOME}>General Studies</BackLink>}>
            <PlanOnly feature="gs" tries={['full_test']}>
                <Load />
            </PlanOnly>
        </Page>
    );
}

function Load() {
    const { data, error, isLoading, refetch } = useQuery({ queryKey: ['gs'], queryFn: api.gs });
    if (isLoading) return <TestSetupSkeleton />;
    if (!data) return <LoadError title="Could not load the test" error={error} onRetry={() => void refetch()} />;
    // Not enough questions yet. The page before this one says so.
    if (totalOf(data.counts) < data.settings.questions) return <Navigate to={HOME} replace />;
    return <Setup gs={data} />;
}

// On a phone the step has the full width to itself.
const stepCard = 'rounded-none border-0 bg-transparent sm:rounded-card sm:border sm:bg-surface sm:p-4 lg:p-6';

const USUAL_NEWS = 20;
const STEPS = ['Questions', 'Subjects', 'Check and start'];

/** Three short steps. Each has a sensible answer already, so a learner can go straight through. */
function Setup({ gs: { settings, subjects, counts, months } }: { gs: GsOverview }) {
    const navigate = useNavigate();
    const start = useStartAttempt();
    const free = freeTry(useMe().data!.user, 'full_test') === 'free';
    // In the address, so that the phone's back button goes back one step.
    const step = Math.min(3, Math.max(1, Number(useSearchParams()[0].get('step')) || 1));
    const go = (to: number) => {
        navigate(`?step=${to}`);
        window.scrollTo(0, 0);
    };

    const size = settings.questions;
    const [kind, setKind] = useState(USUAL_KIND);
    const [news, setNews] = useState(false);
    const [monthIds, setMonthIds] = useState(months.map(({ id }) => id));
    const newsAvailable = months.filter(({ id }) => monthIds.includes(id)).reduce((sum, { total }) => sum + total, 0);
    const [newsCount, setNewsCount] = useState(Math.min(USUAL_NEWS, newsAvailable, size - 1));
    const [own, setOwn] = useState<Record<string, number> | null>(null);

    const fromSubjects = size - (news ? newsCount : 0);
    const mix = mixOf(kind, fromSubjects);
    const matching = inDifficulty(counts, kind);
    const stock: Stock = Object.fromEntries(
        subjects.map(({ id }) => [id, typesOf(matching.filter(({ subjectId }) => subjectId === id))]),
    );

    const weights = Object.fromEntries(subjects.map(({ id, weight }) => [id, weight]));
    const automatic = spread(fromSubjects, weights);
    const chosen = own ?? automatic;
    const left = fromSubjects - Object.values(chosen).reduce((sum, count) => sum + count, 0);

    const kindProblems = [
        ...shortOf(stockTotal(stock), fromSubjects, mix).map(shortText),
        ...(news && newsCount > newsAvailable ? [notEnough('current affairs', newsAvailable, `You asked for ${newsCount}.`)] : []),
    ];
    const short = subjects.filter(({ id }) => chosen[id]! > typesTotal(stock[id]!));
    const subjectProblems =
        left !== 0
            ? [left > 0 ? `Add ${left} more.` : `Take ${-left} off.`]
            : short.length
              ? short.map(({ id, name }) => notEnough(name, typesTotal(stock[id]!), `This test needs ${chosen[id]}.`))
              : mix && pickTypes(chosen, mix, stock).missing > 0
                ? ['These subjects and your PYQ mix do not fit together.']
                : [];

    if (step > 1 && kindProblems.length) return <Navigate to="?step=1" replace />;
    if (step > 2 && subjectProblems.length) return <Navigate to="?step=2" replace />;

    return (
        <div className="max-w-2xl">
            <p className="num mb-2 text-ink-muted">Step {step} of 3</p>
            <Progress value={step / 3} parts={3} />
            <h2 className="mb-3 mt-5 text-xl font-bold">{STEPS[step - 1]}</h2>

            {step === 1 && (
                <Card key={1} className={cn(stepCard, 'space-y-5')}>
                    <KindFields kind={kind} onChange={setKind} size={fromSubjects} />
                    <div className="border-t pt-3">
                        {months.length ? (
                            <Switch checked={news} onChange={setNews} label="Add current affairs" />
                        ) : (
                            <p className="text-ink-muted">There are no current affairs questions to add yet.</p>
                        )}
                        {news && (
                            <div className="mt-2 space-y-4">
                                <div className="flex items-center justify-between gap-4">
                                    <Label htmlFor="news-count" className="mb-0">
                                        How many
                                    </Label>
                                    <CountInput
                                        id="news-count"
                                        label="current affairs questions"
                                        value={newsCount}
                                        min={1}
                                        max={size - 1}
                                        onChange={setNewsCount}
                                    />
                                </div>
                                <fieldset>
                                    <legend className="mb-1 font-semibold">From these months</legend>
                                    <div className="max-h-80 divide-y overflow-y-auto border-y">
                                        {months.map(({ id, title, total }) => (
                                            <label key={id} className="flex min-h-12 cursor-pointer items-center gap-3">
                                                <input
                                                    type="checkbox"
                                                    className="size-5 shrink-0 accent-brand"
                                                    checked={monthIds.includes(id)}
                                                    onChange={() =>
                                                        setMonthIds(monthIds.includes(id) ? monthIds.filter((other) => other !== id) : [...monthIds, id])
                                                    }
                                                />
                                                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{title}</span>
                                                <span className="num shrink-0 text-sm text-ink-muted">{plural(total, 'question')}</span>
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>
                                <p className="num text-sm text-ink-muted">
                                    {fromSubjects} General Studies and {newsCount} current affairs make {size}. Difficulty and PYQ choices are for
                                    General Studies.
                                </p>
                            </div>
                        )}
                    </div>
                    <div role="status" className="empty:hidden">
                        {kindProblems.length > 0 && (
                            <Problem lines={kindProblems}>
                                <p className="mt-1">Change your choices above to go on.</p>
                            </Problem>
                        )}
                    </div>
                    <Button className="w-full" disabled={kindProblems.length > 0} onClick={() => go(2)}>
                        Next: subjects
                    </Button>
                </Card>
            )}

            {step === 2 && (
                <Card key={2} className={cn(stepCard, 'space-y-4')}>
                    <Tabs
                        label="Questions from each subject"
                        value={own ? 'own' : 'automatic'}
                        onChange={(next) => setOwn(next === 'own' ? automatic : null)}
                        options={[
                            { value: 'automatic', label: 'Automatic' },
                            { value: 'own', label: 'My own' },
                        ]}
                    />
                    <ul className="divide-y">
                        {subjects.map(({ id, name }) => {
                            const available = typesTotal(stock[id]!);
                            return (
                                <li key={id} className="flex min-h-16 items-center justify-between gap-3 py-2">
                                    <span className="min-w-0">
                                        <span className="block font-semibold leading-snug [overflow-wrap:anywhere]">{name}</span>
                                        <span className={`num block text-sm ${chosen[id]! > available ? 'text-bad' : 'text-ink-muted'}`}>
                                            {available} available
                                        </span>
                                    </span>
                                    {own ? (
                                        <CountInput
                                            label={`${name} questions`}
                                            value={own[id]!}
                                            max={size}
                                            onChange={(count) => setOwn({ ...own, [id]: count })}
                                        />
                                    ) : (
                                        <b className="num shrink-0 text-lg">{automatic[id]}</b>
                                    )}
                                </li>
                            );
                        })}
                        {news && (
                            <li className="flex min-h-12 items-center justify-between gap-3 py-2">
                                Current affairs <b className="num text-lg">{newsCount}</b>
                            </li>
                        )}
                    </ul>
                    <div role="status" className="space-y-3">
                        <p className="num flex justify-between gap-4 text-lg font-bold">
                            Total
                            <span className={left ? 'text-bad' : undefined}>
                                {size - left} of {size}
                            </span>
                        </p>
                        {subjectProblems.length > 0 && (
                            <Problem lines={subjectProblems}>
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    className="mt-3"
                                    onClick={() => setOwn(fitSubjects(fromSubjects, mix, own ?? weights, stock))}
                                >
                                    {left > 0 ? 'Add them for me' : left < 0 ? 'Take them off for me' : 'Fill from other subjects'}
                                </Button>
                            </Problem>
                        )}
                    </div>
                    <Button className="w-full" disabled={subjectProblems.length > 0} onClick={() => go(3)}>
                        Next: check
                    </Button>
                </Card>
            )}

            {step === 3 && (
                <Card key={3} className={cn(stepCard, 'space-y-5')}>
                    <Ledger
                        rows={[
                            { label: 'Questions', value: size },
                            { label: 'Time', value: plural(settings.durationMinutes, 'minute') },
                            { label: 'Difficulty', value: kind.difficulty === 'mixed' ? 'Mixed' : DIFFICULTY_NAMES[kind.difficulty] },
                            ...(news ? [{ label: 'Current affairs', value: newsCount }] : []),
                            { label: 'Right answer', value: '+1', tone: 'good' as const },
                            { label: 'Wrong answer', value: lost(settings.negativeMarks), tone: settings.negativeMarks ? ('bad' as const) : undefined },
                            { label: 'Left blank', value: lost(settings.blankMarks), tone: settings.blankMarks ? ('bad' as const) : undefined },
                            ...(settings.blankMarks ? [{ label: 'E, Not attempted', value: '0' }] : []),
                        ]}
                    />
                    {mix && <p className="num text-ink-muted">{mixText(mix)}</p>}
                    {settings.blankMarks > 0 && (
                        <p className="rounded-control bg-bad-soft px-3 py-2.5 text-bad">
                            <b>A blank loses marks. E does not.</b> If you cannot answer a question, choose E.
                        </p>
                    )}
                    <p className="text-ink-muted">The clock keeps running if you leave. The paper is submitted when time is up.</p>
                    {free && <p className="text-ink-muted">This is your free full-length test. Starting the clock uses it up.</p>}
                    <Button
                        className="w-full"
                        loading={start.isPending}
                        onClick={() =>
                            start.mutate({
                                gsFull: {
                                    subjects: chosen,
                                    difficulty: kind.difficulty === 'mixed' ? null : kind.difficulty,
                                    mix,
                                    currentAffairs: news ? { count: newsCount, monthIds } : null,
                                },
                            })
                        }
                    >
                        Start the clock
                    </Button>
                </Card>
            )}
        </div>
    );
}

const lost = (marks: number) => (marks ? `−${formatMarks(marks)}` : '0');
