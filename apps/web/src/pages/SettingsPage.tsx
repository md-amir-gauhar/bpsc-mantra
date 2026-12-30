import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { EXAM_IDS, EXAMS, type ExamId } from '@mantra/shared';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/api';
import { NotificationSettings } from '@/components/NotificationSettings';
import { usePlansOnSale } from '@/lib/useBuyPlan';
import { useMe } from '@/lib/useMe';
import { FreeTargetNote } from '@/components/Pro';
import { planStatus } from '@/pages/PlansPage';
import { Button, Card, CardBody, CardHeader, CardTitle, Input, Label, Select, Skeleton } from '@/components/ui';

export function SettingsPage() {
    const { signOut } = useAuth();
    const queryClient = useQueryClient();
    const navigate = useNavigate();

    const me = useMe();
    const onSale = usePlansOnSale().length > 0;

    const [displayName, setDisplayName] = useState('');
    const [dailyGoal, setDailyGoal] = useState(30);
    const [reviewDailyCap, setReviewDailyCap] = useState(200);
    const [targetExam, setTargetExam] = useState<ExamId | ''>('');
    const [examDate, setExamDate] = useState('');

    useEffect(() => {
        const user = me.data?.user;
        if (!user) return;
        setDisplayName(user.displayName ?? '');
        setDailyGoal(user.dailyGoal);
        setReviewDailyCap(user.reviewDailyCap);
        setTargetExam(user.targetExam ?? '');
        setExamDate(user.examDate ?? '');
    }, [me.data]);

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
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not save'),
    });

    if (me.isLoading) return <Skeleton className="h-96" />;

    return (
        <div className="mx-auto max-w-2xl space-y-6">
            <header>
                <h1 className="text-[26px] font-bold tracking-tight text-navy">Profile</h1>
                <p className="mt-1 text-sm text-ink-muted">{me.data?.user.email}</p>
            </header>

            <Card>
                <CardHeader>
                    <CardTitle>Preparation</CardTitle>
                </CardHeader>
                <CardBody className="space-y-4 pt-4">
                    <div>
                        <Label>Display name</Label>
                        <Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                            <Label>Daily target (questions)</Label>
                            <Input
                                type="number"
                                min={5}
                                max={500}
                                value={dailyGoal}
                                onChange={(event) => setDailyGoal(Number(event.target.value))}
                            />
                            <FreeTargetNote limits={me.data?.user.limits} target={dailyGoal} />
                        </div>
                        <div>
                            <Label>Most revision questions per day</Label>
                            <Input
                                type="number"
                                min={10}
                                max={1000}
                                value={reviewDailyCap}
                                onChange={(event) => setReviewDailyCap(Number(event.target.value))}
                            />
                        </div>
                    </div>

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
                            value={examDate}
                            onChange={(event) => setExamDate(event.target.value)}
                        />
                        <p className="mt-1.5 text-[12px] text-ink-faint">
                            With a date set, new revision dates fall before your exam.
                        </p>
                    </div>

                    <div className="flex justify-end">
                        <Button loading={save.isPending} onClick={() => save.mutate()}>
                            Save changes
                        </Button>
                    </div>
                </CardBody>
            </Card>

            {me.data && <NotificationSettings user={me.data.user} />}

            <Card>
                <CardBody className="flex items-center justify-between gap-4">
                    <div>
                        <p className="text-[13px] font-medium">Plan</p>
                        {me.data && <p className="mt-0.5 text-[13px] text-ink-muted">{planStatus(me.data.user, onSale)}</p>}
                    </div>
                    <Button variant="outline" size="sm" className="shrink-0" onClick={() => navigate('/plans')}>
                        Free and Pro
                    </Button>
                </CardBody>
            </Card>

            <Button variant="danger" className="w-full" onClick={signOut}>
                <LogOut className="h-4 w-4" /> Sign out
            </Button>
        </div>
    );
}
