import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { EXAM_IDS, EXAMS, type ExamId } from '@mantra/shared';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/api';
import { setThemeChoice, themeChoice, type ThemeChoice } from '@/lib/theme';
import type { Me } from '@/lib/types';
import { POLICY_PAGES } from '@/components/Site';
import { NotificationSettings } from '@/components/NotificationSettings';
import { usePlansOnSale } from '@/lib/useBuyPlan';
import { useMe } from '@/lib/useMe';
import { FreeTargetNote } from '@/components/PlanOnly';
import { planStatus } from '@/pages/PlansPage';
import { AccountSkeleton, PreparationSkeleton } from '@/components/Skeletons';
import {
    Button,
    Card,
    Input,
    Label,
    LoadError,
    Page,
    rowClass,
    RowText,
    Section,
    Select,
    Tabs,
} from '@/components/ui';

export function SettingsPage() {
    const { signOut } = useAuth();
    const me = useMe();
    const user = me.data?.user;
    const onSale = usePlansOnSale();

    return (
        <Page title={user?.displayName || 'Profile'} note={user?.email ?? (me.isLoading && <span className="block h-6 py-1.5"><span className="block h-3 w-44 rounded-[4px] bg-bone" /></span>)}>
            <div className="grid items-start gap-x-6 gap-y-8 lg:grid-cols-2 stagger">
                {me.isLoading ? (
                    <PreparationSkeleton />
                ) : !user ? (
                    // Never the form without the saved answers: saving it would replace them with its starting values.
                    <LoadError title="Could not load your profile" error={me.error} onRetry={() => void me.refetch()} />
                ) : (
                    <Preparation user={user} />
                )}
                <div className="stagger space-y-8">
                    {me.isLoading && <AccountSkeleton />}
                    {user && (
                        <>
                            <Section rows title="Your plan">
                                <Link to="/plans" className={rowClass}>
                                    <RowText title="Plans" note={planStatus(user, onSale)} />
                                    <ChevronRight className="size-5 shrink-0 text-ink-muted" />
                                </Link>
                            </Section>
                            <NotificationSettings user={user} />
                        </>
                    )}
                    <Appearance />
                    <Section rows title="Help and rules">
                        {POLICY_PAGES.map(({ to, name }) => (
                            <Link key={to} to={to} className={rowClass}>
                                <RowText title={name} />
                                <ChevronRight className="size-5 shrink-0 text-ink-muted" />
                            </Link>
                        ))}
                    </Section>
                    <Button variant="secondary" className="w-full" onClick={signOut}>
                        Sign out
                    </Button>
                </div>
            </div>
        </Page>
    );
}

function Preparation({ user }: { user: Me }) {
    const queryClient = useQueryClient();
    const [displayName, setDisplayName] = useState(user.displayName ?? '');
    const [dailyGoal, setDailyGoal] = useState(user.dailyGoal);
    const [reviewDailyCap, setReviewDailyCap] = useState(user.reviewDailyCap);
    const [targetExam, setTargetExam] = useState<ExamId | ''>(user.targetExam ?? '');
    const [examDate, setExamDate] = useState(user.examDate ?? '');

    const save = useMutation({
        mutationFn: () =>
            api.me.update({
                displayName: displayName.trim() || undefined,
                dailyGoal,
                reviewDailyCap,
                targetExam: targetExam || undefined,
                examDate: examDate || null,
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries();
            toast.success('Changes saved');
        },
        onError: () => toast.error('Could not save your changes. Check your internet and try again.'),
    });

    return (
        <Card className="p-4 lg:p-6">
            <h2 className="mb-4 text-xl font-bold">Your preparation</h2>
            <form
                className="space-y-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    save.mutate();
                }}
            >
                <div>
                    <Label htmlFor="target-exam">Exam</Label>
                    <Select
                        id="target-exam"
                        value={targetExam}
                        onChange={(event) => setTargetExam(event.target.value as ExamId)}
                    >
                        {!targetExam && <option value="">Choose an exam</option>}
                        {EXAM_IDS.map((id) => (
                            <option key={id} value={id}>
                                {EXAMS[id].name}
                            </option>
                        ))}
                    </Select>
                </div>
                <div>
                    <Label htmlFor="exam-date">Exam date</Label>
                    <Input
                        id="exam-date"
                        type="date"
                        aria-describedby="exam-date-help"
                        value={examDate}
                        onChange={(event) => setExamDate(event.target.value)}
                    />
                    <p id="exam-date-help" className="mt-1.5 text-sm text-ink-muted">
                        With a date set, new revision dates fall before your exam.
                    </p>
                </div>
                <div>
                    <Label htmlFor="daily-goal">Questions a day</Label>
                    <Input
                        id="daily-goal"
                        type="number"
                        inputMode="numeric"
                        required
                        min={5}
                        max={500}
                        value={dailyGoal || ''}
                        onChange={(event) => setDailyGoal(Number(event.target.value))}
                    />
                    <FreeTargetNote limits={user.limits} target={dailyGoal} />
                </div>
                <div>
                    <Label htmlFor="review-cap">Most revision questions a day</Label>
                    <Input
                        id="review-cap"
                        type="number"
                        inputMode="numeric"
                        required
                        min={10}
                        max={1000}
                        value={reviewDailyCap || ''}
                        onChange={(event) => setReviewDailyCap(Number(event.target.value))}
                    />
                </div>
                <div>
                    <Label htmlFor="display-name">Your name</Label>
                    <Input
                        id="display-name"
                        autoComplete="name"
                        value={displayName}
                        onChange={(event) => setDisplayName(event.target.value)}
                    />
                </div>
                <Button type="submit" className="w-full" loading={save.isPending}>
                    Save changes
                </Button>
            </form>
        </Card>
    );
}

function Appearance() {
    const [choice, setChoice] = useState(themeChoice);
    return (
        <Section title="Light or dark">
            <Tabs<ThemeChoice>
                label="Light or dark"
                value={choice}
                onChange={(next) => {
                    setThemeChoice(next);
                    setChoice(next);
                }}
                options={[
                    { value: 'device', label: 'Device' },
                    { value: 'light', label: 'Light' },
                    { value: 'dark', label: 'Dark' },
                ]}
            />
            <p className="mt-2 text-sm text-ink-muted">Saved on this device only.</p>
        </Section>
    );
}
