import { isProOn } from '@mantra/shared';
import type { Me } from '@/lib/types';
import { dayName } from '@/lib/utils';
import { usePlansOnSale } from '@/lib/useBuyPlan';
import { useMe } from '@/lib/useMe';
import { BuyPlans, MyPayments } from '@/components/BuyPlans';
import { PlanCards } from '@/components/PlanCards';

export function PlansPage() {
    const user = useMe().data?.user;
    const onSale = usePlansOnSale().length > 0;
    return (
        <div className="space-y-6">
            <header>
                <h1 className="text-[26px] font-bold tracking-tight text-navy">Free and Pro</h1>
                {user && <p className="mt-1 max-w-2xl text-ink-muted">{planStatus(user, onSale)}</p>}
            </header>
            {user && <BuyPlans user={user} />}
            <PlanCards />
            <MyPayments />
            <p className="text-[13px] text-ink-muted">
                Daily limits reset at midnight. Your answers, progress and past results stay yours on either plan.
            </p>
        </div>
    );
}

export function planStatus(user: Me, onSale: boolean): string {
    if (user.earlyAccess) return 'Early access: everything in Pro is open to everyone, free of charge.';
    if (user.plan === 'pro') return 'You have Pro. There are no daily limits.';
    if (user.proUntil && isProOn(user.proUntil)) return `You have Pro until the end of ${dayName(user.proUntil)}. There are no daily limits.`;
    if (user.isAdmin) return 'Admins have everything in Pro.';
    const now = user.proUntil ? `Your Pro plan ended on ${dayName(user.proUntil)}. You are on Free.` : 'You are on Free.';
    return onSale ? now : `${now} Pro cannot be bought in the app yet. An admin can add it to your account.`;
}
