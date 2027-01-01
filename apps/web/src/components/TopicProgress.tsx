import { useState } from 'react';
import { compareAccuracy, WEAK_TOPIC } from '@mantra/shared';
import type { GsTopic, TopicProgress as Topic } from '@/lib/types';
import { useQuickTest } from '@/lib/useQuickTest';
import { cn, formatMs, langOf, pct, plural } from '@/lib/utils';
import { Badge, Button, Progress, Tabs } from '@/components/ui';

const SHOWN = 6;

const accuracy = (topic: Topic) => topic.correct / topic.answers;

export function TopicProgress<T extends Topic>({
    topics,
    narrow,
    onPractise,
}: {
    topics: T[];
    /** One column, when something stands beside it. */
    narrow?: boolean;
    /** Instead of an untimed set of 20. */
    onPractise?: (topic: T) => void;
}) {
    const kinds = (['subject', 'topic'] as const).filter((kind) => topics.some((topic) => topic.kind === kind));
    const [chosen, setChosen] = useState<Topic['kind'] | null>(null);
    const [all, setAll] = useState(false);

    // Topics say more than subjects, once there are enough answers to rank any.
    const kind =
        chosen ?? (topics.some((t) => t.kind === 'topic' && t.answers >= WEAK_TOPIC.minAnswers) ? 'topic' : (kinds[0] ?? 'topic'));
    const mine = topics.filter((topic) => topic.kind === kind);
    const ranked = mine
        .filter((topic) => topic.answers >= WEAK_TOPIC.minAnswers)
        .sort((a, b) => accuracy(a) - accuracy(b) || b.answers - a.answers);
    const waiting = mine.filter((topic) => topic.answers < WEAK_TOPIC.minAnswers).sort((a, b) => b.answers - a.answers);
    const shown = all ? ranked : ranked.slice(0, SHOWN);

    if (!topics.length) {
        return (
            <p className="text-ink-muted">
                The questions you have tried have no subject or topic yet, so they cannot be grouped here.
            </p>
        );
    }

    return (
        <div className="space-y-4">
            {kinds.length > 1 && (
                <Tabs label="Show"
                    value={kind}
                    onChange={(next) => {
                        setChosen(next);
                        setAll(false);
                    }}
                    options={[
                        { value: 'subject', label: 'Subjects' },
                        { value: 'topic', label: 'Topics' },
                    ]}
                />
            )}
            {shown.length > 0 && (
                <ul className={cn('grid gap-x-10', !narrow && 'lg:grid-cols-2')}>
                    {shown.map((topic) => (
                        <TopicRow
                            key={`${topic.name} ${topic.id}`}
                            topic={topic}
                            onPractise={onPractise && (() => onPractise(topic))}
                        />
                    ))}
                </ul>
            )}
            {ranked.length > SHOWN && (
                <Button variant="ghost" size="sm" className="-ml-3" onClick={() => setAll(!all)}>
                    {all ? 'Show fewer' : `Show all ${ranked.length}`}
                </Button>
            )}
            {waiting.length > 0 && (
                <p className="text-sm text-ink-muted">
                    Not enough answers yet to judge ({WEAK_TOPIC.minAnswers} needed):{' '}
                    {waiting.map((topic) => `${topic.name} (${topic.answers})`).join(', ')}.
                </p>
            )}
        </div>
    );
}

function TopicRow({ topic, onPractise }: { topic: Topic | GsTopic; onPractise?: () => void }) {
    const quickTest = useQuickTest();
    const change = changeText(topic);

    return (
        <li className="flex items-center gap-3 border-b py-3">
            <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                        <span lang={langOf(topic.name)} className="font-semibold">
                            {topic.name}
                        </span>
                        {accuracy(topic) < WEAK_TOPIC.maxAccuracy && <Badge tone="bad">Weak</Badge>}
                    </span>
                    <b className="num shrink-0">{pct(accuracy(topic))}</b>
                </div>
                <Progress value={accuracy(topic)} className="my-1.5" />
                <p className="text-sm text-ink-muted">
                    {topic.correct} of {plural(topic.answers, 'answer')} right
                    {'blank' in topic && topic.blank > 0 && `, ${topic.blank} not attempted`}
                    {'timeMs' in topic && `, ${formatMs(topic.timeMs / topic.answers)} a question`}
                    {change && `. ${change}`}
                </p>
            </div>
            <Button
                variant="ghost"
                size="sm"
                className="-mr-2 shrink-0"
                disabled={quickTest.isPending}
                aria-label={`Practise ${topic.name}`}
                onClick={
                    onPractise ??
                    (() =>
                        quickTest.mutate({
                            title: `${topic.name} practice`,
                            filter: { labelIds: [topic.id], order: 'accuracy', limit: 20 },
                        }))
                }
            >
                Practise
            </Button>
        </li>
    );
}

function changeText(topic: Topic): string | null {
    const recent = { answers: topic.recentAnswers, correct: topic.recentCorrect };
    const earlier = { answers: topic.answers - recent.answers, correct: topic.correct - recent.correct };
    const change = compareAccuracy(recent, earlier);
    if (change !== 'up' && change !== 'down') return null;
    return `${change === 'up' ? 'Up' : 'Down'} from ${pct(earlier.correct / earlier.answers)} to ${pct(recent.correct / recent.answers)} in the last 4 weeks`;
}
