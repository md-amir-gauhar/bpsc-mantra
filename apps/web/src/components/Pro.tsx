import type { ReactNode } from 'react';
import type { PlanLimits } from '@mantra/shared';
import { useNavigate } from 'react-router-dom';
import { useMe } from '@/lib/useMe';
import { Button, Card, EmptyState, Skeleton } from '@/components/ui';

const FEATURES = {
    mocks: {
        title: 'Mock tests are part of Pro',
        body: 'Full-length, subject and previous-year papers against the clock, with BPSC marking and a report on where you lost marks.',
    },
    bank: {
        title: 'Searching the question bank is part of Pro',
        body: 'Filter every question by subject, month or status and practise the result. On Free you can still practise by subject, topic and paper.',
    },
    analysis: {
        title: 'Subject and topic analysis is part of Pro',
        body: 'See how your accuracy is changing in each subject and topic, and how much you still recall after a gap.',
    },
};

type Feature = keyof typeof FEATURES;

/** Shows the feature, or what it is to a learner whose plan does not include it. */
export function ProOnly({ feature, children }: { feature: Feature; children: ReactNode }) {
    const me = useMe();
    if (me.isPending) return <Skeleton className="h-64" />;
    if (me.isError) return <EmptyState title="Could not load your account" description={me.error.message} />;
    return me.data.user.limits ? <ProNote {...FEATURES[feature]} /> : children;
}

export function ProNote({ title, body }: { title: string; body: string }) {
    const navigate = useNavigate();
    return (
        <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="max-w-xl">
                <h2 className="text-[15px] font-semibold text-navy">{title}</h2>
                <p className="mt-1 text-sm text-ink-muted">{body}</p>
            </div>
            <Button variant="secondary" className="shrink-0" onClick={() => navigate('/plans')}>
                See what Pro includes
            </Button>
        </Card>
    );
}

/** Beside a daily target that the free plan's practice cannot reach alone. */
export function FreeTargetNote({ limits, target }: { limits: PlanLimits | null | undefined; target: number }) {
    if (!limits || target <= limits.practicePerDay) return null;
    return (
        <p className="mt-2 text-[13px] text-ink-muted">
            Free includes {limits.practicePerDay} practice and {limits.revisionPerDay} revision questions a day.
        </p>
    );
}
