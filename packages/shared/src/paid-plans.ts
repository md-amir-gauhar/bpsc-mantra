import { PLAN_PRODUCTS, PRODUCTS, type PlanProduct, type Product } from './constants.ts';
import { formatDay, shiftDay } from './days.ts';

/** Plans run on Indian days, wherever the learner is. */
const PLAN_TIMEZONE = 'Asia/Kolkata';

export const PRODUCT_NAMES: Record<PlanProduct, string> = {
    current_affairs: 'Current Affairs',
    general_studies: 'General Studies',
    both: 'Both',
};

/** The date now, as plans count it. */
export const planDay = (now = new Date()) => formatDay(now, PLAN_TIMEZONE);

/** A month is 30 days and a year 365. */
export const planDays = (months: number) => Math.floor(months / 12) * 365 + (months % 12) * 30;

/**
 * The last day these payments open a product. Each starts when it was paid, or after the time already bought.
 * Always worked out from all of them, so hearing about one twice adds nothing and a refund takes away only its own time.
 */
export function lastPaidDay(paid: { paidAt: Date; months: number; product: PlanProduct }[], product: Product): string | null {
    let last: string | null = null;
    for (const { paidAt, months, product: bought } of [...paid].sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime())) {
        if (bought !== product && bought !== 'both') continue;
        const day = planDay(paidAt);
        last = shiftDay(last && last > day ? last : day, planDays(months));
    }
    return last;
}

/** Whether paid time is still running. Its last day counts. */
export function isPaidOn(until: string | null, now = new Date()): boolean {
    return until !== null && planDay(now) <= until;
}

export interface PlanPrice {
    pricePaise: number;
    /** Charged instead of the price while the offer runs. */
    offerPaise: number | null;
    /** The offer's last day, or null when it runs until an admin ends it. */
    offerUntil: string | null;
}

export const isOfferOn = ({ offerPaise, offerUntil }: PlanPrice, now = new Date()) =>
    offerPaise !== null && (offerUntil === null || planDay(now) <= offerUntil);

/** What a buyer pays today. */
export const priceNow = (plan: PlanPrice, now = new Date()) => (isOfferOn(plan, now) ? plan.offerPaise! : plan.pricePaise);

/** Products in the order they are listed, then shortest first. */
export const byPlan = (a: { product: PlanProduct; months: number }, b: { product: PlanProduct; months: number }) =>
    PLAN_PRODUCTS.indexOf(a.product) - PLAN_PRODUCTS.indexOf(b.product) || a.months - b.months;

interface Sold {
    product: PlanProduct;
    months: number;
    /** What it costs today. */
    pricePaise: number;
}

export const perMonth = ({ pricePaise, months }: Sold) => Math.round(pricePaise / months / 100) * 100;
export const perDay = ({ pricePaise, months }: Sold) => Math.round(pricePaise / planDays(months) / 5) * 5;

/** How many percent less this plan costs than each other way to buy the same. 0 when it is not less, or that cannot be bought. */
export function savings(plan: Sold, plans: Sold[]): { monthly: number; separately: number } {
    const cost = (product: PlanProduct, months: number) => plans.find((other) => other.product === product && other.months === months)?.pricePaise;
    const less = (other: number) => (other > plan.pricePaise ? Math.floor(((other - plan.pricePaise) * 100) / other) : 0);
    const singles = PRODUCTS.map((product) => cost(product, plan.months));
    return {
        monthly: less((cost(plan.product, 1) ?? 0) * plan.months),
        separately: plan.product === 'both' && singles.every((single) => single !== undefined) ? less(singles[0]! + singles[1]!) : 0,
    };
}

export function planLength(months: number): string {
    const [count, unit] = months % 12 === 0 ? [months / 12, 'year'] : [months, 'month'];
    return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

export function rupees(paise: number): string {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: paise % 100 ? 2 : 0,
    }).format(paise / 100);
}
