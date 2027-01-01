import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { DEFAULT_MEDIAN_MS, EXAM_IDS, formatDay, type ExamId } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Me } from '@/lib/types';
import { EXAM_CARDS } from '@/lib/exam';
import { useMe } from '@/lib/useMe';
import { plural } from '@/lib/utils';
import { PlainPage } from '@/components/AppShell';
import { FreeTargetNote } from '@/components/PlanOnly';
import { SetupSkeleton } from '@/components/Skeletons';
import { Button, Choices, Input, Label, LoadError } from '@/components/ui';

const TARGETS = [20, 30, 50, 100];

/** First visit: the three answers Home needs to make a daily plan. */
export function WelcomePage() {
    const me = useMe();

    return (
        <PlainPage title="Set up your plan" note="Three quick answers. You can change them later in Profile.">
            {me.data ? (
                <SetupForm user={me.data.user} />
            ) : me.isError ? (
                <LoadError title="Could not load your account" error={me.error} onRetry={() => void me.refetch()} />
            ) : (
                <SetupSkeleton />
            )}
        </PlainPage>
    );
}

function SetupForm({ user }: { user: Me }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [exam, setExam] = useState<ExamId | null>(user.targetExam);
    const [examDate, setExamDate] = useState(user.examDate ?? '');
    const [target, setTarget] = useState(user.dailyGoal);

    const save = useMutation({
        mutationFn: () => api.me.update({ targetExam: exam!, examDate: examDate || null, dailyGoal: target }),
        onSuccess: () => {
            // Removed, not refreshed: Home would read the old copy and send the learner back here.
            queryClient.removeQueries({ queryKey: ['dashboard'] });
            void queryClient.invalidateQueries({ queryKey: ['me'] });
            navigate('/', { replace: true });
        },
        onError: () => toast.error('Could not save your answers. Check your internet and try again.'),
    });

    return (
        <form
            className="space-y-9"
            onSubmit={(event) => {
                event.preventDefault();
                save.mutate();
            }}
        >
            <section>
                <h2 className="mb-3 text-xl font-bold">Which exam are you preparing for?</h2>
                <fieldset className="grid grid-cols-2 gap-2.5">
                    <legend className="sr-only">Which exam are you preparing for?</legend>
                    {EXAM_IDS.map((id) => (
                        <label
                            key={id}
                            data-exam={id}
                            className="relative flex min-h-28 cursor-pointer flex-col justify-between gap-3 rounded-card bg-exam p-4 text-on-exam outline-offset-3 outline-ink has-[:checked]:outline-3 has-[:focus-visible]:outline-2 last:col-span-2 last:min-h-24"
                        >
                            <span className="flex items-start justify-between gap-2 text-xl/tight font-bold">
                                {id === 'other' ? 'Another exam' : EXAM_CARDS[id].code}
                                <input
                                    type="radio"
                                    required
                                    name="exam"
                                    checked={exam === id}
                                    onChange={() => setExam(id)}
                                    className="peer sr-only"
                                />
                                <Check aria-hidden="true" className="hidden size-6 shrink-0 peer-checked:block" strokeWidth={3} />
                            </span>
                            <span className="text-sm">{id === 'other' ? 'Or not sure yet' : EXAM_CARDS[id].name}</span>
                        </label>
                    ))}
                </fieldset>
            </section>

            <section>
                <Label htmlFor="exam-date" className="mb-0 text-xl font-bold">
                    When is it?
                </Label>
                <p id="exam-date-help" className="mb-2 text-ink-muted">
                    Leave this empty if the date is not announced yet.
                </p>
                <Input
                    id="exam-date"
                    type="date"
                    aria-describedby="exam-date-help"
                    min={formatDay(new Date(), user.timezone)}
                    value={examDate}
                    onChange={(event) => setExamDate(event.target.value)}
                />
            </section>

            <section>
                <h2 className="text-xl font-bold">How many questions a day?</h2>
                <p className="mb-2 text-ink-muted">Revision that is due comes first, then new questions up to this number.</p>
                <Choices<`${number}`>
                    label="How many questions a day?"
                    value={`${target}`}
                    onChange={(next) => setTarget(Number(next))}
                    options={[...new Set([...TARGETS, user.dailyGoal])]
                        .sort((a, b) => a - b)
                        .map((count) => ({
                            value: `${count}` as const,
                            title: <span className="num">{count} questions</span>,
                            note: `About ${plural(Math.round((count * DEFAULT_MEDIAN_MS) / 60_000), 'minute')}`,
                        }))}
                />
                <FreeTargetNote limits={user.limits} target={target} />
            </section>

            <Button type="submit" className="w-full" loading={save.isPending}>
                Make my plan
            </Button>
        </form>
    );
}
