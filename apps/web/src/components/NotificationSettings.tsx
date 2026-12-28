import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, Send, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { disablePush, enablePush, getExistingSubscription, pushPermission } from '@/lib/push';
import type { Me } from '@/lib/types';
import { Button, Card, CardBody, CardHeader, CardTitle, Label, Select, Switch } from '@/components/ui';

const HOURS = Array.from({ length: 24 }, (_, hour) => ({
    value: hour,
    label: new Date(2026, 0, 1, hour).toLocaleTimeString(undefined, { hour: 'numeric', hour12: true }),
}));

export function NotificationSettings({ user }: { user: Me }) {
    const queryClient = useQueryClient();
    const [subscribed, setSubscribed] = useState(false);
    const [checking, setChecking] = useState(true);

    const permission = pushPermission();
    const capability = useQuery({ queryKey: ['push-key'], queryFn: api.push.key, staleTime: Infinity });

    useEffect(() => {
        void getExistingSubscription()
            .then((subscription) => setSubscribed(Boolean(subscription)))
            .finally(() => setChecking(false));
    }, []);

    const savePrefs = useMutation({
        mutationFn: (patch: Partial<Pick<Me, 'remindersEnabled' | 'reminderHour' | 'streakNudgeEnabled'>>) =>
            api.me.update(patch),
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['me'] }),
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not save'),
    });

    const toggleDevice = useMutation({
        mutationFn: async (next: boolean) => {
            if (!next) {
                await disablePush();
                return { ok: true as const };
            }
            return enablePush();
        },
        onSuccess: (result, next) => {
            if (!result.ok) {
                toast.error(result.reason ?? 'Could not enable notifications');
                return;
            }
            setSubscribed(next);
            toast.success(next ? 'This device will get reminders' : 'Reminders off for this device');
            void queryClient.invalidateQueries({ queryKey: ['push-subscriptions'] });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not update notifications'),
    });

    const sendTest = useMutation({
        mutationFn: api.push.test,
        onSuccess: (result) =>
            result.sent > 0
                ? toast.success(`Sent to ${result.sent} device${result.sent === 1 ? '' : 's'}`)
                : toast.error('No devices are subscribed yet'),
    });

    const unsupported = permission === 'unsupported';
    const serverReady = capability.data?.enabled ?? false;

    return (
        <Card>
            <CardHeader>
                <div>
                    <CardTitle>
                        <Bell className="mr-1.5 inline h-4 w-4" /> Reminders
                    </CardTitle>
                    <p className="mt-0.5 text-[13px] text-ink-muted">
                        A reminder on days when questions are due for revision.
                    </p>
                </div>
            </CardHeader>

            <CardBody className="space-y-5 pt-4">
                {unsupported ? (
                    <p className="rounded-xl border border-line-soft bg-elevated/60 px-3.5 py-3 text-[13px] text-ink-muted">
                        This browser can't do push notifications. On iPhone, add BPSC Mantra to your home screen
                        first — Safari only allows push for installed apps.
                    </p>
                ) : !serverReady ? (
                    <p className="rounded-xl border border-accent/25 bg-accent/8 px-3.5 py-3 text-[13px] text-warn">
                        Push isn't configured on the server. Add <span className="font-mono">VAPID_PUBLIC_KEY</span>{' '}
                        and <span className="font-mono">VAPID_PRIVATE_KEY</span> to the API environment.
                    </p>
                ) : (
                    <div className="flex items-center justify-between gap-4 rounded-xl border border-line-soft bg-elevated/60 px-4 py-3">
                        <div className="flex items-center gap-3">
                            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand/12 text-brand">
                                {subscribed ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
                            </span>
                            <div>
                                <p className="text-[13px] font-medium">This device</p>
                                <p className="text-[12px] text-ink-faint">
                                    {permission === 'denied'
                                        ? 'Blocked in browser settings'
                                        : subscribed
                                            ? 'Subscribed'
                                            : 'Not subscribed'}
                                </p>
                            </div>
                        </div>
                        <Button
                            size="sm"
                            variant={subscribed ? 'secondary' : 'primary'}
                            loading={toggleDevice.isPending || (checking && permission === 'granted')}
                            disabled={permission === 'denied'}
                            onClick={() => toggleDevice.mutate(!subscribed)}
                        >
                            {subscribed ? 'Turn off' : 'Enable'}
                        </Button>
                    </div>
                )}

                <div className="space-y-4">
                    <Switch
                        checked={user.remindersEnabled}
                        onChange={(next) => savePrefs.mutate({ remindersEnabled: next })}
                        label="Daily digest of everything due"
                    />

                    <div className={user.remindersEnabled ? '' : 'pointer-events-none opacity-45'}>
                        <Label>Send it at</Label>
                        <Select
                            value={user.reminderHour}
                            onChange={(event) => savePrefs.mutate({ reminderHour: Number(event.target.value) })}
                            className="max-w-[200px]"
                        >
                            {HOURS.map((hour) => (
                                <option key={hour.value} value={hour.value}>
                                    {hour.label}
                                </option>
                            ))}
                        </Select>
                        <p className="mt-1.5 text-[12px] text-ink-faint">
                            Your local time ({user.timezone}).
                        </p>
                    </div>

                    <Switch
                        checked={user.streakNudgeEnabled}
                        onChange={(next) => savePrefs.mutate({ streakNudgeEnabled: next })}
                        label="Warn me at 9pm if my streak is about to break"
                    />
                </div>

                {subscribed && (
                    <div className="flex items-center justify-between border-t border-line-soft pt-4">
                        <span className="flex items-center gap-2 text-[12px] text-ink-faint">
                            <Smartphone className="h-3.5 w-3.5" /> Enable this on every device you study on.
                        </span>
                        <Button variant="ghost" size="sm" loading={sendTest.isPending} onClick={() => sendTest.mutate()}>
                            <Send className="h-3.5 w-3.5" /> Send test
                        </Button>
                    </div>
                )}
            </CardBody>
        </Card>
    );
}
