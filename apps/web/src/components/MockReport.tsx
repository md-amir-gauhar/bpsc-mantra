import { Link } from 'react-router-dom';
import { NOT_ATTEMPTED } from '@mantra/shared';
import type { AttemptRecord, EarlierAttempt, ResultQuestion } from '@/lib/types';
import { cn, formatMarks, formatMs, langOf, pct, plural } from '@/lib/utils';
import { relativeDay } from '@/components/Heatmap';
import { inlineLinkClass, Ledger, Progress, Section } from '@/components/ui';

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Where the marks went. Nothing to say when only right answers counted. */
export function MarksLost({ attempt, questions }: { attempt: AttemptRecord; questions: ResultQuestion[] }) {
    const { negativeMarks, blankMarks = 0, marksPerCorrect } = attempt.config;
    const blank = questions.filter((q) => q.selectedKey === null).length;
    const declined = questions.filter((q) => q.selectedKey === NOT_ATTEMPTED).length;
    if (!negativeMarks && !blankMarks) return null;

    return (
        <Section title="How the score adds up">
            <Ledger
                rows={[
                    {
                        label: `${attempt.correctCount} right`,
                        value: signed(attempt.correctCount * marksPerCorrect),
                        tone: attempt.correctCount ? 'good' : undefined,
                    },
                    {
                        label: `${attempt.wrongCount} wrong`,
                        value: signed(-attempt.wrongCount * negativeMarks),
                        tone: attempt.wrongCount ? 'bad' : undefined,
                    },
                    {
                        label: `${blank} left blank`,
                        value: signed(-blank * blankMarks),
                        tone: blank && blankMarks ? 'bad' : undefined,
                    },
                    ...(declined || blankMarks ? [{ label: `${declined} E, not attempted`, value: '0' }] : []),
                ]}
                total={{ label: 'Score', value: formatMarks(attempt.score) }}
            />
            {blank > 0 && blankMarks > 0 && (
                <p className="mt-1 text-sm text-ink-muted">
                    Choosing E on the {plural(blank, 'blank')} would have saved {marksText(blank * blankMarks)}.
                </p>
            )}
        </Section>
    );
}

/** This attempt beside the learner's own earlier ones. Never beside other people's. */
export function Comparison({ attempt, previous }: { attempt: AttemptRecord; previous: EarlierAttempt[] }) {
    if (!previous.length) return null;
    return (
        <Section title="Your attempts at this paper">
            <ul className="space-y-3">
                {[attempt, ...previous].map((entry) => (
                    <li key={entry.id}>
                        <div className="num flex justify-between gap-4">
                            {entry.id === attempt.id ? (
                                <b>This one</b>
                            ) : (
                                <Link to={`/attempt/${entry.id}/result`} className={cn(inlineLinkClass, 'py-2.5 lg:py-0')}>
                                    {relativeDay(entry.submittedAt)}
                                </Link>
                            )}
                            <span className={cn('text-right', entry.id !== attempt.id && 'py-2.5 lg:py-0')}>
                                <b>{formatMarks(entry.score)}</b>
                                <span className="text-ink-muted">
                                    {' '}
                                    of {formatMarks(entry.maxScore)}, {pct(entry.accuracy)} right
                                </span>
                            </span>
                        </div>
                        <Progress value={entry.percentage / 100} className="mt-1" />
                    </li>
                ))}
            </ul>
        </Section>
    );
}

/** Right answers and pace by subject, or by topic when the paper covers one subject. Weakest first. */
export function Breakdown({ questions }: { questions: ResultQuestion[] }) {
    const bySubject = groupBy(questions, (q) => q.subject);
    const groups = bySubject.length > 1 ? bySubject : groupBy(questions, (q) => q.topic);
    if (groups.length < 2) return null;
    return (
        <Section title={bySubject.length > 1 ? 'By subject, weakest first' : 'By topic, weakest first'}>
            <ul className="space-y-3">
                {groups.map(({ name, items, share }) => {
                    const opened = items.filter((q) => q.timeSpentMs > 0);
                    return (
                        <li key={name}>
                            <div className="num flex justify-between gap-4">
                                <span lang={langOf(name)}>{name}</span>
                                <b className="shrink-0">
                                    {Math.round(share * items.length)} of {items.length}
                                </b>
                            </div>
                            <Progress value={share} className="mt-1" />
                            {opened.length > 0 && (
                                <p className="mt-0.5 text-sm text-ink-muted">
                                    {formatMs(sum(opened.map((q) => q.timeSpentMs)) / opened.length)} a question
                                </p>
                            )}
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
        { label: 'Average for a question', value: formatMs(average(opened)) },
        ...(durationMinutes
            ? [{ label: 'The paper allows', value: formatMs((durationMinutes * 60_000) / questions.length) }]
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
            <Ledger rows={rows} />
            {opened.length > 3 && (
                <>
                    <h3 className="mt-3 font-semibold">Took you longest</h3>
                    <Ledger
                        className="mt-1"
                        rows={slowest.map((q) => ({
                            label: (
                                <span lang={langOf(q.stem)} className="line-clamp-2">
                                    {q.stem}
                                </span>
                            ),
                            value: `${formatMs(q.timeSpentMs)}, ${q.isCorrect ? 'right' : q.isCorrect === false ? 'wrong' : 'no answer'}`,
                        }))}
                    />
                </>
            )}
        </Section>
    );
}

const UNLABELLED = 'Other questions';
/** Fewer questions than this say nothing about a subject. */
const MIN_FOR_WEAK = 5;

/** The one or two subjects, or topics, with the lowest share right. */
export function weakest(questions: ResultQuestion[], of: 'subject' | 'topic' = 'subject') {
    const groups = groupBy(questions, (q) => q[of]).filter(({ name }) => name !== UNLABELLED);
    if (groups.length < 2) return [];
    return groups
        .filter(({ items, share }) => items.length >= MIN_FOR_WEAK && share < 1)
        .slice(0, Math.min(2, groups.length - 1))
        .map(({ name, items, share }) => ({ name, right: Math.round(share * items.length), total: items.length }));
}

function groupBy(questions: ResultQuestion[], nameOf: (question: ResultQuestion) => string | null) {
    const groups = new Map<string, ResultQuestion[]>();
    for (const question of questions) {
        const name = nameOf(question) ?? UNLABELLED;
        groups.set(name, [...(groups.get(name) ?? []), question]);
    }
    return [...groups]
        .map(([name, items]) => ({ name, items, share: items.filter((q) => q.isCorrect).length / items.length }))
        .sort(
            (a, b) =>
                Number(a.name === UNLABELLED) - Number(b.name === UNLABELLED) ||
                a.share - b.share ||
                b.items.length - a.items.length ||
                a.name.localeCompare(b.name),
        );
}

const signed = (marks: number) => (marks > 0 ? `+${formatMarks(marks)}` : formatMarks(marks));

/** "1 mark", "2 marks", "1/3 mark". */
export const marksText = (marks: number) => `${formatMarks(marks)} mark${marks <= 1.001 ? '' : 's'}`;
