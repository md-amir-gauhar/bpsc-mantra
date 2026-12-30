import { FREE_LIMITS } from '@mantra/shared';
import { cn } from '@/lib/utils';

const ROWS: { name: string; free: string | null; pro: string }[] = [
    { name: 'Practice', free: `${FREE_LIMITS.practicePerDay} questions a day`, pro: 'No daily limit' },
    {
        name: 'Revision',
        free: `${FREE_LIMITS.revisionPerDay} questions a day`,
        pro: 'Everything that is due, up to the limit you set',
    },
    {
        name: 'Progress',
        free: 'Accuracy, days practised and revision waiting',
        pro: 'Also how each subject and topic is changing, and recall after a gap',
    },
    {
        name: 'Questions',
        free: 'Practise by subject, topic and paper',
        pro: 'Also search, filter and build your own sets',
    },
    { name: 'Daily plan', free: 'Within the free limits', pro: 'Sized to your own target, with a weekly mock' },
    { name: 'Mocks', free: null, pro: 'Full-length, subject and previous-year papers with BPSC marking' },
];

/** What each plan includes. `price` appears only when one has been decided. */
export function PlanCards({ price }: { price?: string }) {
    return (
        <table className="block w-full text-left md:table">
            <thead className="block md:table-header-group">
                <tr className="grid grid-cols-2 gap-x-4 border-b-2 border-ink py-2 md:table-row">
                    <th scope="col" className="hidden md:table-cell">
                        <span className="sr-only">Part of the app</span>
                    </th>
                    <th scope="col" className="text-[19px] font-semibold md:py-2">
                        Free
                    </th>
                    <th scope="col" className="text-[19px] font-semibold md:py-2">
                        Pro {price && <span className="num block text-sm font-normal text-ink-muted">{price}</span>}
                    </th>
                </tr>
            </thead>
            <tbody className="block md:table-row-group">
                {ROWS.map((row) => (
                    <tr key={row.name} className="grid grid-cols-2 gap-x-4 border-b border-line py-3 md:table-row">
                        <th scope="row" className="col-span-2 text-sm font-normal text-ink-muted md:w-1/5 md:py-3 md:text-base">
                            {row.name}
                        </th>
                        <td className={cn('leading-snug md:w-2/5 md:py-3 md:pr-6', !row.free && 'text-ink-muted')}>
                            {row.free ?? 'Not included'}
                        </td>
                        <td className="leading-snug md:w-2/5 md:py-3">{row.pro}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}
