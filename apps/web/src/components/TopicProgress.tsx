import { useState } from 'react';
import { compareAccuracy, WEAK_TOPIC } from '@mantra/shared';
import type { TopicProgress as Topic } from '@/lib/types';
import { useQuickTest } from '@/lib/useQuickTest';
import { pct, plural } from '@/lib/utils';
import { Badge, Button, Progress, Segmented } from '@/components/ui';

const SHOWN = 6;

const accuracy = (topic: Topic) => topic.correct / topic.answers;

export function TopicProgress({ topics }: { topics: Topic[] }) {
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
            <p className="text-[13px] text-ink-muted">
                The questions you have tried have no subject or topic yet, so they cannot be grouped here.
            </p>
        );
    }

    return (
        <div className="space-y-4">
            {kinds.length > 1 && (
                <Segmented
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
                <ul className="divide-y divide-line-soft">
                    {shown.map((topic) => (
                        <TopicRow key={topic.id} topic={topic} />
                    ))}
                </ul>
            )}
            {ranked.length > SHOWN && (
                <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>
                    {all ? 'Show fewer' : `Show all ${ranked.length}`}
                </Button>
            )}
            {waiting.length > 0 && (
                <p className="text-[13px] text-ink-muted">
                    Not enough answers yet to judge ({WEAK_TOPIC.minAnswers} needed):{' '}
                    {waiting.map((topic) => `${topic.name} (${topic.answers})`).join(', ')}.
                </p>
            )}
        </div>
    );
}

function TopicRow({ topic }: { topic: Topic }) {
    const quickTest = useQuickTest();
    const change = changeText(topic);

    return (
        <li className="flex items-center gap-4 py-3.5 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center sm:gap-6">
                <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold">{topic.name}</span>
                    {accuracy(topic) < WEAK_TOPIC.maxAccuracy && <Badge tone="warn">Weak</Badge>}
                </div>
                <div>
                    <div className="my-1.5 flex items-center gap-3 sm:mt-0">
                        <Progress value={accuracy(topic)} />
                        <span className="num w-10 shrink-0 text-right text-[13px] font-semibold">{pct(accuracy(topic))}</span>
                    </div>
                    <p className="text-[13px] text-ink-muted">
                        {topic.correct} of {plural(topic.answers, 'answer')} right{change && `. ${change}`}
                    </p>
                </div>
            </div>
            <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                disabled={quickTest.isPending}
                aria-label={`Practise ${topic.name}`}
                onClick={() =>
                    quickTest.mutate({
                        title: `${topic.name} practice`,
                        filter: { labelIds: [topic.id], order: 'accuracy', limit: 20 },
                    })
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
