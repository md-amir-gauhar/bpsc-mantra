import { FREE_LIMITS } from '@mantra/shared';
import { Card } from '@/components/ui';

const ROWS: { name: string; free: string | null; pro: string }[] = [
    { name: 'Practice', free: `${FREE_LIMITS.practicePerDay} questions a day`, pro: 'No daily limit' },
    {
        name: 'Smart Revision',
        free: `${FREE_LIMITS.revisionPerDay} questions a day`,
        pro: 'Everything that is due, up to the limit you set',
    },
    {
        name: 'Progress',
        free: 'Accuracy, consistency and revision backlog',
        pro: 'Also how each subject and topic is changing, and recall after a gap',
    },
    {
        name: 'Question bank',
        free: 'Practise by subject, topic and paper',
        pro: 'Also search, filter and build your own sets',
    },
    { name: 'Daily plan', free: 'Within the free limits', pro: 'Sized to your own target, with a weekly mock' },
    { name: 'Mock tests', free: null, pro: 'Full-length, subject and previous-year papers with BPSC marking' },
];

/** What each plan includes. `price` appears only when one has been decided. */
export function PlanCards({ price }: { price?: string }) {
    return (
        <div className="grid gap-5 md:grid-cols-2">
            {(['free', 'pro'] as const).map((plan) => (
                <Card key={plan} className="p-5 sm:p-6">
                    <h2 className="text-lg font-semibold text-navy">{plan === 'free' ? 'Free' : 'Pro'}</h2>
                    {plan === 'pro' && price && <p className="mt-1 text-ink-muted">{price}</p>}
                    <dl className="mt-4 divide-y divide-line-soft">
                        {ROWS.map((row) => (
                            <div key={row.name} className="py-3 last:pb-0">
                                <dt className="text-[13px] text-ink-muted">{row.name}</dt>
                                <dd className={row[plan] ? 'mt-0.5 text-sm font-medium' : 'mt-0.5 text-sm text-ink-muted'}>
                                    {row[plan] ?? 'Not included'}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </Card>
            ))}
        </div>
    );
}
