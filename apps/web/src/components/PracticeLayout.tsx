import { NavLink, Outlet } from 'react-router-dom';
import { cn } from '@/lib/utils';

const TABS = [
    { to: '/practice', label: 'Practise' },
    { to: '/practice/questions', label: 'All questions' },
    { to: '/practice/current-affairs', label: 'Current affairs' },
];

export function PracticeLayout() {
    return (
        <div className="space-y-6">
            <nav aria-label="Practice" className="flex gap-5 border-b sm:gap-6 border-line-soft">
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
