import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { perDay, perMonth, planDays, planLength, PRODUCT_NAMES, rupees, savings, type PlanProduct } from '@mantra/shared';
import type { PlanOnSale } from '@/lib/types';
import { cn, dayName } from '@/lib/utils';
import { Badge, Tabs } from '@/components/ui';

/** The length we suggest. Its name must stay an opinion: "most popular" needs sales to show it. */
const RECOMMENDED_MONTHS = 3;

const FEATURES: Record<PlanProduct, string[]> = {
    current_affairs: [
        'Every month of current affairs to read',
        'Current affairs practice with no daily limit',
        'Timed current affairs tests',
        'Revision of everything that is due',
        'Search, and progress by subject and topic',
    ],
    general_studies: [
        'General Studies practice with no daily limit',
        'Timed subject tests and full-length tests',
        'Revision of everything that is due',
        'Accuracy and time in each subject',
    ],
    both: [
        'Everything in Current Affairs',
        'Everything in General Studies',
        'Timed mocks that draw from both',
        'One revision list for both',
    ],
};

/** The plans on sale for one length of time. The length is in the address, so it is still chosen after signing in. */
export function PlanPicker({ plans, action }: { plans: PlanOnSale[]; action: (plan: PlanOnSale) => ReactNode }) {
    const [query, setQuery] = useSearchParams();
    const lengths = [...new Set(plans.map((plan) => plan.months))].sort((a, b) => a - b);
    const asked = Number(query.get('months'));
    const months = lengths.includes(asked) ? asked : lengths.at(-1)!;

    return (
        <section aria-label="Plans">
            {lengths.length > 1 && (
                <Tabs
                    label="How long"
                    className="max-w-[560px]"
                    value={String(months)}
                    onChange={(value) => setQuery({ months: value }, { replace: true })}
                    options={lengths.map((length) => ({
                        value: String(length),
                        label: (
                            <span className="block py-2">
                                {planLength(length)}
                                <span className={cn('block text-sm', length === RECOMMENDED_MONTHS ? 'text-brand max-sm:-mx-2 max-sm:tracking-[-0.02em]' : 'font-normal text-ink-muted')}>
                                    {length === RECOMMENDED_MONTHS ? 'Recommended' : `${planDays(length)} days`}
                                </span>
                            </span>
                        ),
                    }))}
                />
            )}
            <div className="mt-5 grid gap-4 lg:mt-7 lg:auto-cols-fr lg:grid-flow-col lg:gap-5">
                {plans
                    .filter((plan) => plan.months === months)
                    // Both comes first on a phone, where the cards are one under the other, and stands last on a wide screen.
                    .sort((a, b) => Number(b.product === 'both') - Number(a.product === 'both'))
                    .map((plan) => (
                        <PlanCard key={plan.product} plan={plan} plans={plans}>
                            {action(plan)}
                        </PlanCard>
                    ))}
            </div>
        </section>
    );
}

function PlanCard({ plan, plans, children }: { plan: PlanOnSale; plans: PlanOnSale[]; children: ReactNode }) {
    const both = plan.product === 'both';
    const { monthly, separately } = savings(plan, plans);
    const soft = both ? 'opacity-90' : 'text-ink-muted';
    return (
        <section
            aria-labelledby={`plan-${plan.product}`}
            className={cn('flex flex-col rounded-card border p-5 xl:p-6', both ? 'border-exam bg-exam text-on-exam lg:order-last' : 'bg-surface')}
        >
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3">
                <h2 id={`plan-${plan.product}`} className="text-xl font-bold">
                    {PRODUCT_NAMES[plan.product]}
                </h2>
                {separately > 0 && <Badge className="bg-paper text-on-paper">Best value</Badge>}
            </div>
            <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
                <span className="num text-figure font-bold tracking-[-0.03em]">{rupees(plan.pricePaise)}</span>
                <span className={soft}>for {planLength(plan.months)}</span>
            </p>
            <p className={cn('num', soft)}>
                {plan.months > 1 ? `About ${rupees(perMonth(plan))} a month, or ${rupees(perDay(plan))} a day` : `About ${rupees(perDay(plan))} a day`}
            </p>
            {monthly > 0 && <Saving percent={monthly}>paying monthly</Saving>}
            {separately > 0 && <Saving percent={separately}>buying the two separately</Saving>}
            {plan.offer?.until && (
                <p className="num mt-2">
                    {rupees(plan.pricePaise)} until the end of {dayName(plan.offer.until)}, then {rupees(plan.offer.thenPaise)}.
                </p>
            )}
            <ul className="mb-6 mt-5 space-y-2.5">
                {FEATURES[plan.product].map((feature) => (
                    <li key={feature} className="flex gap-2.5 leading-snug">
                        <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={2.5} /> {feature}
                    </li>
                ))}
            </ul>
            <div className="mt-auto">{children}</div>
        </section>
    );
}

/** Always says what it is less than. */
function Saving({ percent, children }: { percent: number; children: string }) {
    return (
        <p className="num mt-2">
            <b className="font-semibold">Save {percent}%</b> compared with {children}
        </p>
    );
}
