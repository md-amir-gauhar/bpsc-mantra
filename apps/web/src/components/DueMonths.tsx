import { Link } from 'react-router-dom';
import { MONTH_NAMES } from '@mantra/shared';
import type { MagazineSummary } from '@/lib/types';
import { useQuickTest } from '@/lib/useQuickTest';
import { plural } from '@/lib/utils';
import { Badge, Button, Card } from '@/components/ui';

/** Current-affairs months whose own schedule says it is time to go through them again. */
export function DueMonths({ months }: { months: MagazineSummary[] }) {
    const quickTest = useQuickTest();
    const due = months.filter((magazine) => magazine.due && magazine.questionCount > 0).slice(0, 6);
    if (!due.length) return null;

    return (
        <section>
            <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-navy">Current affairs to revisit</h2>
                <Link
                    to="/practice/current-affairs"
                    className="text-[13px] font-semibold text-brand underline-offset-4 hover:text-brand-strong hover:underline"
                >
                    All months
                </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {due.map((magazine) => (
                    <Card key={magazine.id} className="flex flex-col p-4">
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <p className="truncate text-[14px] font-semibold">{magazine.title}</p>
                                <p className="mt-0.5 text-[12px] text-ink-faint">
                                    {MONTH_NAMES[magazine.month - 1]} {magazine.year},{' '}
                                    {plural(magazine.questionCount, 'question')}
                                </p>
                            </div>
                            <Badge tone="warn">Due</Badge>
                        </div>
                        <div className="mt-3 flex justify-end gap-2">
                            {magazine.wrongCount > 0 && (
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={quickTest.isPending}
                                    onClick={() =>
                                        quickTest.mutate({
                                            title: `${magazine.title} · Missed`,
                                            filter: { magazineIds: [magazine.id], status: 'wrong', limit: 300 },
                                        })
                                    }
                                >
                                    Missed only
                                </Button>
                            )}
                            <Button
                                size="sm"
                                variant="secondary"
                                disabled={quickTest.isPending}
                                onClick={() =>
                                    quickTest.mutate({
                                        title: `${magazine.title} · Full`,
                                        filter: { magazineIds: [magazine.id], status: 'all', limit: 300 },
                                    })
                                }
                            >
                                Full month
                            </Button>
                        </div>
                    </Card>
                ))}
            </div>
        </section>
    );
}
