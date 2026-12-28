import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { DEFAULT_MEDIAN_MS, EXAM_IDS, EXAMS, formatDay, type ExamId } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Me } from '@/lib/types';
import { useMe } from '@/lib/useMe';
import { cn, plural } from '@/lib/utils';
import { Logo } from '@/components/AppShell';
import { FreeTargetNote } from '@/components/Pro';
import { Button, EmptyState, Input, Skeleton } from '@/components/ui';

const TARGETS = [20, 30, 50, 100];

/** First visit: the three answers Home needs to make a daily plan. */
export function WelcomePage() {
    const me = useMe();

    return (
        <div className="min-h-dvh">
            <header className="border-b border-line-soft bg-surface px-5 py-3">
                <Logo className="mx-auto max-w-xl" />
            </header>
            <main className="mx-auto max-w-xl px-5 py-8">
                {me.data ? (
                    <SetupForm user={me.data.user} />
                ) : me.isError ? (
                    <EmptyState title="Could not load your account" description={me.error.message} />
                ) : (
                    <Skeleton className="h-96" />
                )}
            </main>
        </div>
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
        onError: () => toast.error('Could not save your answers. Check your connection and try again.'),
    });

    return (
        <form
            className="space-y-9"
            onSubmit={(event) => {
                event.preventDefault();
                save.mutate();
            }}
        >
            <div>
                <h1 className="text-[26px] font-bold tracking-tight text-navy">Set up your plan</h1>
                <p className="mt-1 text-ink-muted">Three quick answers. You can change them later in Profile.</p>
            </div>

            <fieldset>
                <legend className="mb-3 font-semibold text-navy">Which exam are you preparing for?</legend>
                <div className="space-y-2.5">
                    {EXAM_IDS.map((id) => (
                        <Choice key={id} name="exam" checked={exam === id} onChange={() => setExam(id)}>
                            {EXAMS[id].name}
                        </Choice>
                    ))}
                </div>
            </fieldset>

            <div>
                <label htmlFor="exam-date" className="mb-1 block font-semibold text-navy">
                    When is it?
                </label>
                <p id="exam-date-help" className="mb-3 text-[13px] text-ink-muted">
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
            </div>

            <fieldset>
                <legend className="mb-1 font-semibold text-navy">How many questions a day?</legend>
                <p className="mb-3 text-[13px] text-ink-muted">Due revision comes first, then new questions up to this number.</p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {[...new Set([...TARGETS, user.dailyGoal])]
                        .sort((a, b) => a - b)
                        .map((count) => (
                            <Choice key={count} name="target" checked={target === count} onChange={() => setTarget(count)}>
                                <span className="num font-semibold">{count}</span>
                                <span className="block text-[12px] text-ink-muted">
                                    about {plural(Math.round((count * DEFAULT_MEDIAN_MS) / 60_000), 'minute')}
                                </span>
                            </Choice>
                        ))}
                </div>
                <FreeTargetNote limits={user.limits} target={target} />
            </fieldset>

            <Button type="submit" variant="accent" className="w-full" loading={save.isPending}>
                Create my plan
            </Button>
        </form>
    );
}

function Choice({
    name,
    checked,
    onChange,
    children,
}: {
    name: string;
    checked: boolean;
    onChange: () => void;
    children: ReactNode;
}) {
    return (
        <label
            className={cn(
                'flex cursor-pointer items-center gap-3 rounded-xl border bg-surface p-3.5 text-[15px] transition-colors hover:border-brand hover:bg-brand/5',
                checked ? 'border-brand bg-brand/5' : 'border-line',
            )}
        >
            <input type="radio" required name={name} checked={checked} onChange={onChange} className="h-4 w-4 shrink-0 accent-brand" />
            <span>{children}</span>
        </label>
    );
}
