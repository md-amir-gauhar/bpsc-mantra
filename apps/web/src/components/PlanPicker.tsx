import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { perDay, perMonth, PLAN_PRODUCTS, planDays, planLength, PRODUCT_NAMES, rupees, savings, type PlanProduct } from '@mantra/shared';
import type { PlanOnSale } from '@/lib/types';
import { cn, dayName } from '@/lib/utils';
import { PlanPicture } from '@/components/PlanPicture';
import { Badge, Tabs } from '@/components/ui';

/** The length we suggest. Its name must stay an opinion: "most popular" needs sales to show it. */
const RECOMMENDED_MONTHS = 3;

/** Shown until the plans arrive, so the switch does not appear late. */
const USUAL_LENGTHS = [1, 3, 12];

const WHAT: Record<PlanProduct, string> = {
    current_affairs: 'Read each month, then practise it.',
    general_studies: 'Practise, then test on the clock.',
    both: 'Everything, in one plan.',
};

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

/**
 * The plans for one length of time. The length is in the address, so it is still chosen after signing in.
 * What a plan opens shows at once. Only the prices wait for the server, and `loading` keeps their place.
 */
export function PlanPicker({ plans = [], loading, action }: { plans?: PlanOnSale[]; loading?: boolean; action?: (plan: PlanOnSale) => ReactNode }) {
    const [query, setQuery] = useSearchParams();
    const lengths = loading ? USUAL_LENGTHS : [...new Set(plans.map((plan) => plan.months))].sort((a, b) => a - b);
    const asked = Number(query.get('months'));
    const months = lengths.includes(asked) ? asked : lengths.at(-1);
    const shown = plans.filter((plan) => plan.months === months);
    const products = shown.length ? shown.map((plan) => plan.product) : [...PLAN_PRODUCTS];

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
                {/* Both comes first on a phone, where the cards are one under the other, and stands last on a wide screen. */}
                {products
                    .sort((a, b) => Number(b === 'both') - Number(a === 'both'))
                    .map((product) => {
                        const plan = shown.find((one) => one.product === product);
                        return (
                            <PlanCard key={product} product={product} price={plan ? <Price plan={plan} plans={plans} /> : loading && <PriceBones />} best={plan && savings(plan, plans).separately > 0}>
                                {plan && action?.(plan)}
                            </PlanCard>
                        );
                    })}
            </div>
        </section>
    );
}

function PlanCard({ product, price, best, children }: { product: PlanProduct; price: ReactNode; best?: boolean; children: ReactNode }) {
    const both = product === 'both';
    return (
        <section
            aria-labelledby={`plan-${product}`}
            className={cn('flex flex-col overflow-hidden rounded-card border', both ? 'border-exam bg-exam text-on-exam lg:order-last' : 'bg-surface')}
        >
            <PlanPicture product={product} />
            <div className="flex flex-1 flex-col p-5 xl:p-6">
                <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3">
                    <h3 id={`plan-${product}`} className="text-xl font-bold">
                        {PRODUCT_NAMES[product]}
                    </h3>
                    {best && <Badge className="bg-paper text-on-paper">Best value</Badge>}
                </div>
                <p className={cn('mt-1', both ? 'opacity-90' : 'text-ink-muted')}>{WHAT[product]}</p>
                {price}
                <ul className={cn('mt-5 space-y-2.5 border-t pt-5', both && 'border-on-exam/25')}>
                    {FEATURES[product].map((feature) => (
                        <li key={feature} className="flex gap-2.5 leading-snug">
                            <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={2.5} /> {feature}
                        </li>
                    ))}
                </ul>
                {children && <div className="mt-auto pt-6">{children}</div>}
            </div>
        </section>
    );
}

function Price({ plan, plans }: { plan: PlanOnSale; plans: PlanOnSale[] }) {
    const { monthly, separately } = savings(plan, plans);
    const soft = plan.product === 'both' ? 'opacity-90' : 'text-ink-muted';
    return (
        <div className="mt-4">
            {/* A new length brings its price in, so the change is seen. */}
            <p key={plan.id} className="arrive flex flex-wrap items-baseline gap-x-2">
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
        </div>
    );
}

/** As tall as a price with one saving. */
function PriceBones() {
    return (
        <div aria-hidden="true" className="loading-light mt-4">
            <p className="text-figure">
                <span className="inline-block h-[0.7em] w-2/5 rounded-[4px] bg-current opacity-15" />
            </p>
            <p>
                <span className="inline-block h-[0.7em] w-4/5 rounded-[4px] bg-current opacity-15" />
            </p>
            <p className="mt-2">
                <span className="inline-block h-[0.7em] w-3/4 rounded-[4px] bg-current opacity-15" />
            </p>
        </div>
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
