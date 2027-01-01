import { isPaidOn, PRODUCT_NAMES, PRODUCTS, type PlanProduct } from '@mantra/shared';
import type { Me } from '@/lib/types';
import { dayName } from '@/lib/utils';
import { usePlansOnSale } from '@/lib/useBuyPlan';
import { useMe } from '@/lib/useMe';
import { BuyPlans, MyPayments } from '@/components/BuyPlans';
import { PlanCards } from '@/components/PlanCards';
import { BackLink, Page } from '@/components/ui';

export function PlansPage() {
    const user = useMe().data?.user;
    const onSale = usePlansOnSale();
    return (
        <Page
            back={
                <BackLink to="/profile">
                    Profile
                </BackLink>
            }
            title="Plans"
            note={user && planStatus(user, onSale)}
            className="space-y-6"
        >
            {user && <BuyPlans user={user} />}
            <PlanCards />
            <p className="text-ink-muted">
                Daily limits reset at midnight. Your answers, progress and past results stay yours on every plan.
            </p>
            <MyPayments />
        </Page>
    );
}

/** `onSale` is undefined while that is not known. */
export function planStatus(user: Me, onSale: boolean | undefined): string {
    if (user.earlyAccess) return 'Early access: everything is open to everyone, free of charge.';
    if (user.plan === 'pro') return 'You have everything, with no end date.';
    if (user.isAdmin) return 'Admins have everything.';

    const { current_affairs: ca, general_studies: gs } = user.until;
    const until = (product: PlanProduct, day: string) => `${PRODUCT_NAMES[product]} until the end of ${dayName(day)}`;
    if (isPaidOn(ca) && ca === gs) return `You have ${PRODUCT_NAMES.current_affairs} and ${until('general_studies', ca!)}.`;
    const running = PRODUCTS.filter((product) => isPaidOn(user.until[product])).map((product) => until(product, user.until[product]!));
    if (running.length) return `You have ${running.join(', and ')}.`;

    const ended = PRODUCTS.map((product) => user.until[product]).filter((day) => day !== null).sort().at(-1);
    const now = ended ? `Your plan ended on ${dayName(ended)}. You are on Free.` : 'You are on Free.';
    return onSale === false ? `${now} Plans cannot be bought in the app yet. An admin can give you access.` : now;
}
