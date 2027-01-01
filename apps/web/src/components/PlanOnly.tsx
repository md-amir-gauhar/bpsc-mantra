import type { ReactNode } from 'react';
import type { FreeTry, PlanLimits } from '@mantra/shared';
import { useNavigate } from 'react-router-dom';
import { freeTry, useMe } from '@/lib/useMe';
import { cn } from '@/lib/utils';
import { GsSkeleton, MocksSkeleton, PanelSkeleton, SearchSkeleton } from '@/components/Skeletons';
import { Button, Card, LoadError } from '@/components/ui';

const FEATURES = {
    mocks: {
        Loading: MocksSkeleton,
        title: 'Mock tests come with any paid plan',
        body: 'Full-length, subject and previous-year papers against the clock, with real marking and a report on where you lost marks.',
    },
    gs: {
        Loading: GsSkeleton,
        title: 'General Studies tests need the General Studies plan',
        body: 'Full-length and subject tests against the clock, with real marking and a solution for every question. Without it you can still practise a few questions a day, by subject and topic.',
    },
    bank: {
        Loading: SearchSkeleton,
        title: 'Searching the question bank comes with any paid plan',
        body: 'Filter every question by subject, month or status and practise the result. On Free you can still practise by subject, topic and paper.',
    },
    analysis: {
        Loading: PanelSkeleton,
        title: 'Subject and topic analysis comes with any paid plan',
        body: 'See how your accuracy is changing in each subject and topic, and how much you still recall after a gap.',
    },
};

type Feature = keyof typeof FEATURES;

/** Shows the feature, or what it is to a learner whose plan does not include it. Any of `tries` still free opens it too. */
export function PlanOnly({ feature, tries = [], children }: { feature: Feature; tries?: FreeTry[]; children: ReactNode }) {
    const me = useMe();
    const { Loading, ...note } = FEATURES[feature];
    if (me.isPending) return <Loading />;
    if (!me.data) return <LoadError title="Could not load your account" error={me.error} onRetry={() => void me.refetch()} />;
    const { limits, access } = me.data.user;
    const open = (feature === 'gs' ? access.general_studies : !limits) || tries.some((kind) => freeTry(me.data.user, kind) === 'free');
    return open ? children : <PlanNote {...note} />;
}

/** `quiet` is for a page that has something else to do first. */
export function PlanNote({ title, body, quiet }: { title: string; body: ReactNode; quiet?: boolean }) {
    const navigate = useNavigate();
    return (
        <Card className={cn('p-5 lg:p-6', !quiet && 'border-0 bg-raised')}>
            <h2 className="text-xl font-bold">{title}</h2>
            <p className="mt-1 max-w-[60ch] text-ink-muted">{body}</p>
            <Button variant={quiet ? 'secondary' : 'primary'} className="mt-4 w-full sm:w-auto" onClick={() => navigate('/plans')}>
                See the plans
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
