import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { DEFAULT_MEDIAN_MS, EXAM_IDS, EXAMS, formatDay, type ExamId } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Me } from '@/lib/types';
import { useMe } from '@/lib/useMe';
import { plural } from '@/lib/utils';
import { Logo } from '@/components/AppShell';
import { FreeTargetNote } from '@/components/Pro';
import { Button, Choices, Input, Label, LoadError, PageTitle, Skeleton } from '@/components/ui';

const TARGETS = [20, 30, 50, 100];

/** First visit: the three answers Home needs to make a daily plan. */
export function WelcomePage() {
    const me = useMe();

    return (
        <div className="min-h-dvh">
            <header className="flex h-14 items-center border-b border-line px-4 lg:px-12">
                <Logo />
            </header>
            <main className="mx-auto max-w-[560px] px-4 py-6 lg:py-12">
                {me.data ? (
                    <SetupForm user={me.data.user} />
                ) : me.isError ? (
                    <LoadError title="Could not load your account" error={me.error} onRetry={() => void me.refetch()} />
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
        onError: () => toast.error('Could not save your answers. Check your internet and try again.'),
    });

    return (
        <form
            className="space-y-7"
            onSubmit={(event) => {
                event.preventDefault();
                save.mutate();
            }}
        >
            <PageTitle note="Three quick answers. You can change them later in Profile.">Set up your plan</PageTitle>

            <section>
                <h2 className="mb-2 text-[17px] font-semibold">Which exam are you preparing for?</h2>
                <Choices<ExamId>
                    label="Which exam are you preparing for?"
                    value={exam}
                    onChange={setExam}
                    options={EXAM_IDS.map((id) => ({ value: id, title: EXAMS[id].name }))}
                />
            </section>

            <section>
                <Label htmlFor="exam-date" className="mb-0 text-[17px]">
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
                <h2 className="text-[17px] font-semibold">How many questions a day?</h2>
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
