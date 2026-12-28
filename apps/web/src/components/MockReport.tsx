import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { NOT_ATTEMPTED } from '@mantra/shared';
import type { AttemptRecord, EarlierAttempt, ResultQuestion } from '@/lib/types';
import { cn, formatMarks, formatMs, pct, plural } from '@/lib/utils';
import { relativeDay } from '@/components/Heatmap';
import { Card } from '@/components/ui';

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Where the marks went. Nothing to say when only right answers counted. */
export function MarksLost({ attempt, questions }: { attempt: AttemptRecord; questions: ResultQuestion[] }) {
    const { negativeMarks, blankMarks = 0, marksPerCorrect } = attempt.config;
    const blank = questions.filter((q) => q.selectedKey === null).length;
    const declined = questions.filter((q) => q.selectedKey === NOT_ATTEMPTED).length;
    if (!negativeMarks && !blankMarks) return null;

    const rows = [
        { label: plural(attempt.correctCount, 'right answer'), marks: attempt.correctCount * marksPerCorrect },
        { label: plural(attempt.wrongCount, 'wrong answer'), marks: -attempt.wrongCount * negativeMarks },
        { label: `${blank} left blank`, marks: -blank * blankMarks },
        ...(declined ? [{ label: `${declined} not attempted`, marks: 0 }] : []),
    ];
    return (
        <Section title="How the score adds up">
            <dl className="divide-y divide-line-soft text-sm">
                {rows.map(({ label, marks }) => (
                    <div key={label} className="flex justify-between gap-4 py-2.5">
                        <dt className="text-ink-muted">{label}</dt>
                        <dd className="num font-medium">{signed(marks)}</dd>
                    </div>
                ))}
                <div className="flex justify-between gap-4 pt-2.5 font-semibold text-navy">
                    <dt>Score</dt>
                    <dd className="num">{formatMarks(attempt.score)}</dd>
                </div>
            </dl>
        </Section>
    );
}

/** This attempt beside the learner's own earlier ones. Never beside other people's. */
export function Comparison({ attempt, previous }: { attempt: AttemptRecord; previous: EarlierAttempt[] }) {
    const last = previous[0];
    if (!last) {
        return (
            <Section title="Your earlier attempts">
                <p className="text-sm text-ink-muted">
                    This is your first attempt at this mock. When you take it again, both scores appear here.
                </p>
            </Section>
        );
    }
    const change = Math.round(attempt.percentage) - Math.round(last.percentage);
    return (
        <Section title="Compared with your earlier attempts">
            <p className="text-sm text-ink-muted">
                {change === 0
                    ? 'The same share of marks as last time.'
                    : `${plural(Math.abs(change), 'percentage point')} ${change > 0 ? 'higher' : 'lower'} than last time.`}
            </p>
            <ul className="mt-4 space-y-3 text-sm">
                {[attempt, ...previous].map((entry) => (
                    <li key={entry.id}>
                        <div className="flex justify-between gap-4">
                            {entry.id === attempt.id ? (
                                <span className="font-semibold">This attempt</span>
                            ) : (
                                <Link
                                    to={`/attempt/${entry.id}/result`}
                                    className="text-brand underline-offset-4 hover:text-brand-strong hover:underline"
                                >
                                    {relativeDay(entry.submittedAt)}
                                </Link>
                            )}
                            <span className="num text-right text-ink-muted">
                                {formatMarks(entry.score)} of {formatMarks(entry.maxScore)}, {pct(entry.accuracy)} accuracy
                            </span>
                        </div>
                        <Bar value={entry.percentage / 100} strong={entry.id === attempt.id} />
                    </li>
                ))}
            </ul>
        </Section>
    );
}

/** Right answers and pace by subject, or by topic when the paper covers one subject. */
export function Breakdown({ questions }: { questions: ResultQuestion[] }) {
    const bySubject = groupBy(questions, (q) => q.subject);
    const groups = bySubject.length > 1 ? bySubject : groupBy(questions, (q) => q.topic);
    if (groups.length < 2) return null;
    return (
        <Section title={bySubject.length > 1 ? 'By subject' : 'By topic'}>
            <ul className="space-y-3.5 text-sm">
                {groups.map(({ name, items }) => {
                    const right = items.filter((q) => q.isCorrect).length;
                    const opened = items.filter((q) => q.timeSpentMs > 0);
                    return (
                        <li key={name}>
                            <div className="flex justify-between gap-4">
                                <span className="font-medium">{name}</span>
                                <span className="num shrink-0 text-ink-muted">
                                    {right} of {items.length} right
                                    {opened.length > 0 &&
                                        `, ${formatMs(sum(opened.map((q) => q.timeSpentMs)) / opened.length)} each`}
                                </span>
                            </div>
                            <Bar value={right / items.length} strong />
                        </li>
                    );
                })}
            </ul>
        </Section>
    );
}

export function TimeReport({ attempt, questions }: { attempt: AttemptRecord; questions: ResultQuestion[] }) {
    const opened = questions.filter((q) => q.timeSpentMs > 0);
    if (!opened.length) return null;
    const average = (items: ResultQuestion[]) => sum(items.map((q) => q.timeSpentMs)) / items.length;
    const right = opened.filter((q) => q.isCorrect);
    const wrong = opened.filter((q) => q.isCorrect === false);
    const { durationMinutes } = attempt.config;
    const rows = [
        { label: 'Average per question', value: formatMs(average(opened)) },
        ...(durationMinutes
            ? [{ label: 'Time the paper allows per question', value: formatMs((durationMinutes * 60_000) / questions.length) }]
            : []),
        ...(right.length ? [{ label: 'When you were right', value: formatMs(average(right)) }] : []),
        ...(wrong.length ? [{ label: 'When you were wrong', value: formatMs(average(wrong)) }] : []),
        ...(opened.length < questions.length
            ? [{ label: 'Questions you did not open', value: String(questions.length - opened.length) }]
            : []),
    ];
    const slowest = [...opened].sort((a, b) => b.timeSpentMs - a.timeSpentMs).slice(0, 3);
    return (
        <Section title="Where the time went">
            <dl className="divide-y divide-line-soft text-sm">
                {rows.map(({ label, value }) => (
                    <div key={label} className="flex justify-between gap-4 py-2.5 first:pt-0">
                        <dt className="text-ink-muted">{label}</dt>
                        <dd className="num shrink-0 font-medium">{value}</dd>
                    </div>
                ))}
            </dl>
            {opened.length > 3 && (
                <>
                    <h3 className="mt-4 text-[13px] font-semibold">Took you longest</h3>
                    <ul className="mt-2 space-y-2 text-[13px]">
                        {slowest.map((q) => (
                            <li key={q.id} className="flex justify-between gap-4">
                                <span className="truncate text-ink-muted">{q.stem}</span>
                                <span className="num shrink-0">
                                    {formatMs(q.timeSpentMs)}, {q.isCorrect ? 'right' : q.isCorrect === false ? 'wrong' : 'skipped'}
                                </span>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </Section>
    );
}

const UNLABELLED = 'Other questions';

function groupBy(questions: ResultQuestion[], nameOf: (question: ResultQuestion) => string | null) {
    const groups = new Map<string, ResultQuestion[]>();
    for (const question of questions) {
        const name = nameOf(question) ?? UNLABELLED;
        groups.set(name, [...(groups.get(name) ?? []), question]);
    }
    return [...groups]
        .map(([name, items]) => ({ name, items }))
        .sort(
            (a, b) =>
                Number(a.name === UNLABELLED) - Number(b.name === UNLABELLED) ||
                b.items.length - a.items.length ||
                a.name.localeCompare(b.name),
        );
}

const signed = (marks: number) => (marks > 0 ? `+${formatMarks(marks)}` : formatMarks(marks));

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <Card className="p-5">
            <h2 className="mb-3 text-[15px] font-semibold text-navy">{title}</h2>
            {children}
        </Card>
    );
}

function Bar({ value, strong }: { value: number; strong?: boolean }) {
    return (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/8">
            <div className={cn('h-full rounded-full', strong ? 'bg-brand' : 'bg-ink-faint')} style={{ width: `${value * 100}%` }} />
        </div>
    );
}
