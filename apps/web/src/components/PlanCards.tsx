import { FREE_LIMITS } from '@mantra/shared';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui';

const ROWS: { name: string; free: string | null; paid: string }[] = [
    { name: 'Practice', free: `${FREE_LIMITS.practicePerDay} questions a day`, paid: 'No daily limit in what you bought' },
    {
        name: 'Revision',
        free: `${FREE_LIMITS.revisionPerDay} questions a day`,
        paid: 'Everything that is due in what you bought, up to the limit you set',
    },
    { name: 'Monthly current affairs', free: '1 section to read, once', paid: 'Every month to read, with Current Affairs or Both' },
    {
        name: 'Progress',
        free: 'Accuracy, days practised and revision waiting',
        paid: 'Also how each subject and topic is changing, and recall after a gap',
    },
    { name: 'Questions', free: 'Practise by subject, topic and paper', paid: 'Also search, filter and build your own sets' },
    { name: 'Daily plan', free: 'Within the free limits', paid: 'Sized to your own target, with a weekly mock' },
    { name: 'Mocks', free: null, paid: 'Timed papers with real marking, from what you bought' },
    { name: 'General Studies tests', free: '1 subject test and 1 full-length test, once', paid: 'Subject and full-length tests, with General Studies or Both' },
];

/** What each plan includes. `price` appears only when one has been decided. */
export function PlanCards({ price }: { price?: string }) {
    return (
        <Card className="overflow-hidden">
        <table className="block w-full text-left md:table">
            <thead className="block md:table-header-group">
                <tr className="grid grid-cols-2 gap-x-4 px-4 py-3 md:table-row">
                    <th scope="col" className="hidden md:table-cell md:px-5">
                        <span className="sr-only">Part of the app</span>
                    </th>
                    <th scope="col" className="text-lg font-semibold md:py-3">
                        Free
                    </th>
                    <th scope="col" className="text-lg font-semibold md:py-3">
                        Paid {price && <span className="num block text-sm font-normal text-ink-muted">{price}</span>}
                    </th>
                </tr>
            </thead>
            <tbody className="block md:table-row-group">
                {ROWS.map((row) => (
                    <tr key={row.name} className="grid grid-cols-2 gap-x-4 border-t px-4 py-3 md:table-row">
                        <th scope="row" className="col-span-2 text-sm font-normal text-ink-muted md:w-1/5 md:px-5 md:py-3 md:text-base">
                            {row.name}
                        </th>
                        <td className={cn('leading-snug md:w-2/5 md:py-3 md:pr-6', !row.free && 'text-ink-muted')}>
                            {row.free ?? 'Not included'}
                        </td>
                        <td className="leading-snug md:w-2/5 md:py-3 md:pr-5">{row.paid}</td>
                    </tr>
                ))}
            </tbody>
        </table>
        </Card>
    );
}
