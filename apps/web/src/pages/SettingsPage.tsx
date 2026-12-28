import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, Plus, Tags, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { EXAM_IDS, EXAMS, type ExamId } from '@mantra/shared';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/api';
import { NotificationSettings } from '@/components/NotificationSettings';
import { useMe } from '@/lib/useMe';
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Input, Label, Select, Skeleton } from '@/components/ui';

export function SettingsPage() {
    const { signOut } = useAuth();
    const queryClient = useQueryClient();

    const me = useMe();
    const labels = useQuery({ queryKey: ['labels'], queryFn: api.labels.tree });

    const [displayName, setDisplayName] = useState('');
    const [dailyGoal, setDailyGoal] = useState(30);
    const [reviewDailyCap, setReviewDailyCap] = useState(200);
    const [targetExam, setTargetExam] = useState<ExamId | ''>('');
    const [examDate, setExamDate] = useState('');
    const [newGroup, setNewGroup] = useState('');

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

    const createGroup = useMutation({
        mutationFn: () => api.labels.createGroup({ name: newGroup.trim() }),
        onSuccess: () => {
            setNewGroup('');
            void queryClient.invalidateQueries({ queryKey: ['labels'] });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not create group'),
    });

    const removeGroup = useMutation({
        mutationFn: (id: string) => api.labels.removeGroup(id),
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['labels'] }),
    });

    const removeLabel = useMutation({
        mutationFn: (id: string) => api.labels.remove(id),
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['labels'] }),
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
            {me.data?.user.isAdmin && <CatalogAdmins email={me.data.user.email} />}

            {me.data?.user.isAdmin && (
                <Card>
                    <CardHeader>
                        <div>
                            <CardTitle>
                                <Tags className="mr-1.5 inline h-4 w-4" /> Labels
                            </CardTitle>
                            <p className="mt-0.5 text-[13px] text-ink-muted">
                                Subject and Topic drive practice filters and the weakest-topics list.
                            </p>
                        </div>
                    </CardHeader>
                    <CardBody className="space-y-4 pt-4">
                        <form
                            className="flex gap-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (newGroup.trim()) createGroup.mutate();
                            }}
                        >
                            <Input
                                value={newGroup}
                                onChange={(event) => setNewGroup(event.target.value)}
                                placeholder="New group, e.g. Subject"
                            />
                            <Button type="submit" variant="secondary" loading={createGroup.isPending}>
                                <Plus className="h-4 w-4" /> Add
                            </Button>
                        </form>

                        {labels.data?.groups.length ? (
                            <div className="space-y-4">
                                {labels.data.groups.map((group) => (
                                    <div key={group.id}>
                                        <div className="mb-2 flex items-center gap-2">
                                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: group.color }} />
                                            <span className="text-[13px] font-medium">{group.name}</span>
                                            <span className="num text-[12px] text-ink-faint">{group.labels.length}</span>
                                            {!group.readOnly && <button
                                                type="button"
                                                onClick={() => {
                                                    if (confirm(`Delete "${group.name}" and all its labels?`)) removeGroup.mutate(group.id);
                                                }}
                                                className="ml-auto rounded p-1 text-ink-faint hover:bg-bad/10 hover:text-bad"
                                                aria-label="Delete group"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>}
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {group.labels.map((label) => (
                                                <span
                                                    key={label.id}
                                                    className="group inline-flex items-center gap-1.5 rounded-full border border-line-soft px-2.5 py-1 text-[12px] text-ink-muted"
                                                >
                                                    {label.name}
                                                    <span className="num text-[12px] text-ink-faint">{label.questionCount}</span>
                                                    {!group.readOnly && <button
                                                        type="button"
                                                        onClick={() => removeLabel.mutate(label.id)}
                                                        className="-my-1 -mr-1 rounded p-1 text-ink-faint transition-colors hover:bg-bad/10 hover:text-bad"
                                                        aria-label={`Delete ${label.name}`}
                                                    >
                                                        <Trash2 className="h-3 w-3" />
                                                    </button>}
                                                </span>
                                            ))}
                                            {!group.labels.length && (
                                                <span className="text-[12px] text-ink-faint">No labels in this group yet.</span>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-[13px] text-ink-faint">
                                No label groups yet. Promote a CSV column during import, or add one above.
                            </p>
                        )}
                    </CardBody>
                </Card>
            )}

            <Card>
                <CardBody className="flex items-center justify-between gap-4">
                    <div>
                        <p className="text-[13px] font-medium">Plan</p>
                        <p className="text-[12px] text-ink-faint">Everything is free during early access.</p>
                    </div>
                    <Badge tone="brand">{me.data?.user.plan ?? 'free'}</Badge>
                </CardBody>
            </Card>

            <Button variant="danger" className="w-full" onClick={signOut}>
                <LogOut className="h-4 w-4" /> Sign out
            </Button>
        </div>
    );
}

function CatalogAdmins({ email }: { email: string }) {
    const [newAdmin, setNewAdmin] = useState('');
    const queryClient = useQueryClient();
    const admins = useQuery({ queryKey: ['catalog-admins'], queryFn: api.admin.list });
    const changeRole = useMutation({
        mutationFn: ({ account, grant }: { account: string; grant: boolean }) => api.admin.update(account, grant),
        onSuccess: (_, { grant }) => {
            if (grant) setNewAdmin('');
            void queryClient.invalidateQueries({ queryKey: ['catalog-admins'] });
            toast.success(grant ? 'Admin access granted' : 'Admin access removed');
        },
        onError: (error) => toast.error(error.message),
    });

    return (
        <Card>
            <CardHeader><CardTitle>Catalog admins</CardTitle></CardHeader>
            <CardBody className="space-y-4 pt-4">
                <p className="text-[13px] text-ink-muted">Grant access by Google email after the user signs in.</p>
                <form className="flex gap-2" onSubmit={(event) => {
                    event.preventDefault();
                    if (newAdmin.trim()) changeRole.mutate({ account: newAdmin.trim(), grant: true });
                }}>
                    <Input type="email" aria-label="Google email" value={newAdmin}
                        onChange={(event) => setNewAdmin(event.target.value)} required />
                    <Button type="submit" loading={changeRole.isPending}>Grant access</Button>
                </form>
                {admins.isError && <p role="alert" className="text-sm text-bad">{admins.error.message}</p>}
                {admins.isPending && <Skeleton className="h-8" />}
                {admins.data?.admins.map((admin) => (
                    <div className="flex items-center justify-between gap-2 text-sm" key={admin.email}>
                        <span className="min-w-0 break-all">{admin.email}</span>
                        {admin.email !== email && <Button variant="ghost" size="sm" disabled={changeRole.isPending}
                            onClick={() => changeRole.mutate({ account: admin.email, grant: false })}>
                            Remove
                        </Button>}
                    </div>
                ))}
            </CardBody>
        </Card>
    );
}
