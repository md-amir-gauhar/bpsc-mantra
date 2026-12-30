import { Link } from 'react-router-dom';
import { MONTH_NAMES } from '@mantra/shared';
import type { MagazineSummary } from '@/lib/types';
import { useQuickTest } from '@/lib/useQuickTest';
import { plural } from '@/lib/utils';
import { Button, linkClass, Section } from '@/components/ui';

/** Current-affairs months whose own schedule says it is time to go through them again. */
export function DueMonths({ months }: { months: MagazineSummary[] }) {
    const quickTest = useQuickTest();
    const due = months.filter((magazine) => magazine.due && magazine.questionCount > 0).slice(0, 6);
    if (!due.length) return null;

    return (
        <Section
            title="Current affairs to go over again"
            action={
                <Link to="/practice/current-affairs" className={linkClass}>
                    All months
                </Link>
            }
        >
            <ul>
                {due.map((magazine) => (
                    <li key={magazine.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-2.5">
                        <div className="min-w-0">
                            <p className="font-semibold leading-snug">{magazine.title}</p>
                            <p className="text-sm text-ink-muted">
                                {MONTH_NAMES[magazine.month - 1]} {magazine.year}, {plural(magazine.questionCount, 'question')}
                            </p>
                        </div>
                        <div className="-ml-3 flex">
                            <Button
                                size="sm"
                                variant="ghost"
                                disabled={quickTest.isPending}
                                onClick={() =>
                                    quickTest.mutate({
                                        title: `${magazine.title} · Full`,
                                        filter: { magazineIds: [magazine.id], status: 'all', limit: 300 },
                                    })
                                }
                            >
                                Practise all
                            </Button>
                            {magazine.wrongCount > 0 && (
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={quickTest.isPending}
                                    onClick={() =>
                                        quickTest.mutate({
                                            title: `${magazine.title} · Missed`,
                                            filter: { magazineIds: [magazine.id], status: 'wrong', limit: 300 },
                                        })
                                    }
                                >
                                    Mistakes ({magazine.wrongCount})
                                </Button>
                            )}
                        </div>
                    </li>
                ))}
            </ul>
        </Section>
    );
}
