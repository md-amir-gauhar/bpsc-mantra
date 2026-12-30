import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { disablePush, enablePush, getExistingSubscription, pushPermission } from '@/lib/push';
import type { Me } from '@/lib/types';
import { Button, Label, RowText, Section, Select, Skeleton, Switch } from '@/components/ui';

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
                : toast.error('Reminders are not on for any device yet'),
        onError: () => toast.error('Could not send a test. Check your internet and try again.'),
    });

    const unsupported = permission === 'unsupported';
    const serverReady = capability.data?.enabled ?? false;

    return (
        <Section title="Reminders">
            {unsupported ? (
                <p className="text-ink-muted">
                    This browser cannot show reminders. On an iPhone, add BPSC Mantra to your home screen first, then open it
                    from there.
                </p>
            ) : capability.isLoading ? (
                <Skeleton className="h-15" />
            ) : capability.isError ? (
                <p className="text-ink-muted">Could not check reminders on this device. Check your internet.</p>
            ) : !serverReady ? (
                <p className="text-ink-muted">
                    Reminders are not set up on the server yet.
                    {user.isAdmin && ' Add VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY to its settings.'}
                </p>
            ) : (
                <div className="flex min-h-15 items-center justify-between gap-4 border-t border-line py-2">
                    <RowText
                        title="On this device"
                        note={
                            permission === 'denied'
                                ? 'Blocked. Allow notifications for this site in your browser settings.'
                                : subscribed
                                  ? 'Reminders are on. Turn them on for each device you study on.'
                                  : 'Reminders are off.'
                        }
                    />
                    <div className="flex shrink-0">
                        {subscribed && (
                            <Button variant="ghost" size="sm" loading={sendTest.isPending} onClick={() => sendTest.mutate()}>
                                Send a test
                            </Button>
                        )}
                        <Button
                            size="sm"
                            variant="secondary"
                            loading={toggleDevice.isPending || (checking && permission === 'granted')}
                            disabled={permission === 'denied'}
                            onClick={() => toggleDevice.mutate(!subscribed)}
                        >
                            {subscribed ? 'Turn off' : 'Turn on'}
                        </Button>
                    </div>
                </div>
            )}

            <div className="mt-2 border-t border-line py-1">
                <Switch
                    checked={user.remindersEnabled}
                    onChange={(next) => savePrefs.mutate({ remindersEnabled: next })}
                    label="Remind me on days when revision is due"
                />
                {user.remindersEnabled && (
                    <div className="flex items-center justify-between gap-4 py-2">
                        <Label htmlFor="reminder-hour" className="mb-0 font-normal">
                            At <span className="text-sm text-ink-muted">({user.timezone} time)</span>
                        </Label>
                        <Select
                            id="reminder-hour"
                            value={user.reminderHour}
                            onChange={(event) => savePrefs.mutate({ reminderHour: Number(event.target.value) })}
                            className="w-32"
                        >
                            {HOURS.map((hour) => (
                                <option key={hour.value} value={hour.value}>
                                    {hour.label}
                                </option>
                            ))}
                        </Select>
                    </div>
                )}
            </div>
            <div className="border-t border-line py-1">
                <Switch
                    checked={user.streakNudgeEnabled}
                    onChange={(next) => savePrefs.mutate({ streakNudgeEnabled: next })}
                    label="Remind me at 9pm if my streak is about to end"
                />
            </div>
        </Section>
    );
}
