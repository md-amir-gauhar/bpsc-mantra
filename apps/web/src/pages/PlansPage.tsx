import { isProOn } from '@mantra/shared';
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
                <BackLink onBand to="/profile">
                    Profile
                </BackLink>
            }
            title="Free and Pro"
            note={user && planStatus(user, onSale)}
            className="space-y-6"
        >
            {user && <BuyPlans user={user} />}
            <PlanCards />
            <p className="text-ink-muted">
                Daily limits reset at midnight. Your answers, progress and past results stay yours on either plan.
            </p>
            <MyPayments />
        </Page>
    );
}

/** `onSale` is undefined while that is not known. */
export function planStatus(user: Me, onSale: boolean | undefined): string {
    if (user.earlyAccess) return 'Early access: everything in Pro is open to everyone, free of charge.';
    if (user.plan === 'pro') return 'You have Pro. There are no daily limits.';
    if (user.proUntil && isProOn(user.proUntil)) return `You have Pro until the end of ${dayName(user.proUntil)}. There are no daily limits.`;
    if (user.isAdmin) return 'Admins have everything in Pro.';
    const now = user.proUntil ? `Your Pro plan ended on ${dayName(user.proUntil)}. You are on Free.` : 'You are on Free.';
    return onSale === false ? `${now} Pro cannot be bought in the app yet. An admin can add it to your account.` : now;
}
