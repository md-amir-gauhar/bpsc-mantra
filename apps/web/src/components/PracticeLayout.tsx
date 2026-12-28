import { NavLink, Outlet } from 'react-router-dom';
import { cn } from '@/lib/utils';

const TABS = [
    { to: '/practice', label: 'Questions' },
    { to: '/practice/current-affairs', label: 'Current affairs by month' },
];

export function PracticeLayout() {
    return (
        <div className="space-y-6">
            <nav aria-label="Practice" className="flex gap-6 border-b border-line-soft">
                {TABS.map(({ to, label }) => (
                    <NavLink
                        key={to}
                        to={to}
                        end
                        className={({ isActive }) =>
                            cn(
                                '-mb-px whitespace-nowrap border-b-2 pb-3 text-sm transition-colors',
                                isActive
                                    ? 'border-brand font-semibold text-brand'
                                    : 'border-transparent font-medium text-ink-muted hover:border-line hover:text-ink',
                            )
                        }
                    >
                        {label}
                    </NavLink>
                ))}
            </nav>
            <Outlet />
        </div>
    );
}
