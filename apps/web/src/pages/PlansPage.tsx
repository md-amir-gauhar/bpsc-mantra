import type { Me } from '@/lib/types';
import { useMe } from '@/lib/useMe';
import { PlanCards } from '@/components/PlanCards';

export function PlansPage() {
    const user = useMe().data?.user;
    return (
        <div className="space-y-6">
            <header>
                <h1 className="text-[26px] font-bold tracking-tight text-navy">Free and Pro</h1>
                {user && <p className="mt-1 max-w-2xl text-ink-muted">{planStatus(user)}</p>}
            </header>
            <PlanCards />
            <p className="text-[13px] text-ink-muted">
                Daily limits reset at midnight. Your answers, progress and past results stay yours on either plan.
            </p>
        </div>
    );
}

export function planStatus(user: Me): string {
    if (user.earlyAccess) return 'Early access: everything in Pro is open to everyone, free of charge.';
    if (user.plan === 'pro') return 'You have Pro. There are no daily limits.';
    if (user.isAdmin) return 'Admins have everything in Pro.';
    return 'You are on Free. Pro cannot be bought in the app yet. An admin can add it to your account.';
}
