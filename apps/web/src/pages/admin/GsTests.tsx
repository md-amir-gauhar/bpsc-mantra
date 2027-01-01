import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CCE_PATTERN, LIMITS, spread, type GsSettings } from '@mantra/shared';
import { api } from '@/lib/api';
import type { GsOverview } from '@/lib/types';
import { formatMarks, plural } from '@/lib/utils';
import { totalOf } from '@/components/GsChoices';
import { PreparationSkeleton } from '@/components/Skeletons';
import { Button, Input, Label, LoadError, Section, Select, Switch } from '@/components/ui';
import { AdminPage, useAdminAction } from './shared';

export function AdminGsTests() {
    const settings = useQuery({ queryKey: ['admin', 'gs-settings'], queryFn: api.admin.gsSettings });
    const gs = useQuery({ queryKey: ['gs'], queryFn: api.gs });

    return (
        <AdminPage title="General Studies tests" note="Changes apply to tests started from now on. Papers already started keep their clock and marking.">
            {settings.data && gs.data ? (
                <Form saved={settings.data.settings} gs={gs.data} />
            ) : settings.error || gs.error ? (
                <LoadError
                    title="Could not load the settings"
                    error={settings.error ?? gs.error}
                    onRetry={() => void Promise.all([settings.refetch(), gs.refetch()])}
                />
            ) : (
                <PreparationSkeleton />
            )}
        </AdminPage>
    );
}

function Form({ saved, gs: { subjects, counts } }: { saved: GsSettings; gs: GsOverview }) {
    const [questions, setQuestions] = useState(String(saved.questions));
    const [minutes, setMinutes] = useState(String(saved.durationMinutes));
    const [negativeMarks, setNegativeMarks] = useState(saved.negativeMarks);
    const [blankMarks, setBlankMarks] = useState(saved.blankMarks);
    const [weights, setWeights] = useState(Object.fromEntries(subjects.map(({ id, weight }) => [id, String(weight)])));
    const save = useAdminAction(api.admin.saveGsSettings, () => 'Settings saved');

    const numbers = Object.fromEntries(Object.entries(weights).map(([id, weight]) => [id, Number(weight) || 0]));
    const size = Number(questions);
    const share = size > 0 ? spread(size, numbers) : {};
    const total = totalOf(counts);

    return (
        <form
            className="max-w-3xl space-y-8"
            onSubmit={(event) => {
                event.preventDefault();
                save.mutate({
                    questions: size,
                    durationMinutes: Number(minutes),
                    negativeMarks,
                    blankMarks,
                    // Subjects with no questions just now keep the weight they had.
                    weights: { ...saved.weights, ...numbers },
                });
            }}
        >
            <Section title="Full-length test">
                <div className="grid gap-4 sm:grid-cols-2">
                    <NumberField id="gs-questions" label="Questions" max={LIMITS.maxQuestionsPerTest} value={questions} onChange={setQuestions} />
                    <NumberField id="gs-minutes" label="Minutes" max={600} value={minutes} onChange={setMinutes} />
                </div>
                <p className="num mt-3 text-sm text-ink-muted">
                    {size > 0 && Number(minutes) > 0 && `That is ${Math.round((Number(minutes) * 60) / size)} seconds a question. `}
                    Subject tests use the same pace.
                </p>
                {size > total && (
                    <p className="num mt-2 text-bad">
                        There {total === 1 ? 'is' : 'are'} {plural(total, 'General Studies question')} so far. Learners cannot open this test until there are {size}.
                    </p>
                )}
            </Section>

            <Section title="Marking">
                <div className="space-y-4">
                    <div>
                        <Label htmlFor="gs-negative">A wrong answer loses</Label>
                        <MarksSelect id="gs-negative" value={negativeMarks} onChange={setNegativeMarks} zero />
                    </div>
                    <Switch
                        checked={blankMarks > 0}
                        onChange={(on) => setBlankMarks(on ? saved.blankMarks || CCE_PATTERN.blankMarks : 0)}
                        label="Option E, Not attempted"
                    />
                    {blankMarks > 0 ? (
                        <div>
                            <Label htmlFor="gs-blank">A question left blank loses</Label>
                            <MarksSelect id="gs-blank" value={blankMarks} onChange={setBlankMarks} />
                            <p className="mt-1.5 text-sm text-ink-muted">Choosing E loses nothing.</p>
                        </div>
                    ) : (
                        <p className="text-sm text-ink-muted">Learners see only A to D, and a blank loses nothing.</p>
                    )}
                </div>
            </Section>

            <Section title="Subject weights">
                <p className="text-ink-muted">
                    A subject with twice the weight gets twice the questions. Learners can still set their own counts. New subjects start at 10.
                </p>
                {subjects.length ? (
                    <ul className="mt-2 divide-y">
                        {subjects.map(({ id, name }) => (
                            <li key={id} className="flex min-h-16 items-center justify-between gap-4 py-2">
                                <label htmlFor={`weight-${id}`} className="min-w-0">
                                    <span className="block font-semibold leading-snug [overflow-wrap:anywhere]">{name}</span>
                                    <span className="num block text-sm text-ink-muted">
                                        {share[id] ?? 0} in the test, {totalOf(counts.filter(({ subjectId }) => subjectId === id))} available
                                    </span>
                                </label>
                                <Input
                                    id={`weight-${id}`}
                                    type="number"
                                    inputMode="numeric"
                                    required
                                    min={0}
                                    max={100}
                                    step={1}
                                    className="num w-24 shrink-0"
                                    value={weights[id]}
                                    onChange={(event) => setWeights({ ...weights, [id]: event.target.value })}
                                />
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="mt-2">Subjects appear here once they have General Studies questions.</p>
                )}
            </Section>

            <Button type="submit" className="w-full sm:w-auto" loading={save.isPending}>
                Save settings
            </Button>
        </form>
    );
}

function NumberField({ id, label, max, value, onChange }: { id: string; label: string; max: number; value: string; onChange: (value: string) => void }) {
    return (
        <div>
            <Label htmlFor={id}>{label}</Label>
            <Input
                id={id}
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={max}
                step={1}
                className="num"
                value={value}
                onChange={(event) => onChange(event.target.value)}
            />
        </div>
    );
}

const USUAL_MARKS = [1 / 4, 1 / 3, 1 / 2, 1];
const MARK_NAMES: Record<string, string> = { '0.25': '1/4 mark', '0.5': '1/2 mark', '1': '1 mark' };

function MarksSelect({ id, value, onChange, zero }: { id: string; value: number; onChange: (value: number) => void; zero?: boolean }) {
    const options = [...new Set([...(zero ? [0] : []), ...USUAL_MARKS, value])].sort((a, b) => a - b);
    return (
        <Select id={id} value={value} onChange={(event) => onChange(Number(event.target.value))}>
            {options.map((marks) => (
                <option key={marks} value={marks}>
                    {marks === 0 ? 'Nothing' : (MARK_NAMES[marks] ?? `${formatMarks(marks)} mark`)}
                </option>
            ))}
        </Select>
    );
}
