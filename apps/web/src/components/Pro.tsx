import type { ReactNode } from 'react';
import type { PlanLimits } from '@mantra/shared';
import { useNavigate } from 'react-router-dom';
import { useMe } from '@/lib/useMe';
import { GsSkeleton, MocksSkeleton, PanelSkeleton, SearchSkeleton } from '@/components/Skeletons';
import { Button, Card, LoadError } from '@/components/ui';

const FEATURES = {
    mocks: {
        Loading: MocksSkeleton,
        title: 'Mock tests are part of Pro',
        body: 'Full-length, subject and previous-year papers against the clock, with real marking and a report on where you lost marks.',
    },
    gs: {
        Loading: GsSkeleton,
        title: 'General Studies tests are part of Pro',
        body: 'Full-length and subject tests against the clock, with real marking and a solution for every question. On Free you can still practise by subject and topic.',
    },
    bank: {
        Loading: SearchSkeleton,
        title: 'Searching the question bank is part of Pro',
        body: 'Filter every question by subject, month or status and practise the result. On Free you can still practise by subject, topic and paper.',
    },
    analysis: {
        Loading: PanelSkeleton,
        title: 'Subject and topic analysis is part of Pro',
        body: 'See how your accuracy is changing in each subject and topic, and how much you still recall after a gap.',
    },
};

type Feature = keyof typeof FEATURES;

/** Shows the feature, or what it is to a learner whose plan does not include it. */
export function ProOnly({ feature, children }: { feature: Feature; children: ReactNode }) {
    const me = useMe();
    const { Loading, ...note } = FEATURES[feature];
    if (me.isPending) return <Loading />;
    if (!me.data) return <LoadError title="Could not load your account" error={me.error} onRetry={() => void me.refetch()} />;
    return me.data.user.limits ? <ProNote {...note} /> : children;
}

export function ProNote({ title, body }: { title: string; body: string }) {
    const navigate = useNavigate();
    return (
        <Card className="border-0 bg-raised p-5 lg:p-6">
            <h2 className="text-xl font-bold">{title}</h2>
            <p className="mt-1 max-w-[60ch] text-ink-muted">{body}</p>
            <Button className="mt-4 w-full sm:w-auto" onClick={() => navigate('/plans')}>
                See what Pro includes
            </Button>
        </Card>
    );
}

/** Beside a daily target that the free plan's practice cannot reach alone. */
export function FreeTargetNote({ limits, target }: { limits: PlanLimits | null | undefined; target: number }) {
    if (!limits || target <= limits.practicePerDay) return null;
    return (
        <p className="mt-1.5 text-sm text-ink-muted">
            Free includes {limits.practicePerDay} practice and {limits.revisionPerDay} revision questions a day.
        </p>
    );
}
