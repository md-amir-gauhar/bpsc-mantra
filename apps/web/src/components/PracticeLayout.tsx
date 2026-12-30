import { NavLink, Outlet } from 'react-router-dom';
import { tabClass } from '@/components/ui';

const TABS = [
    { to: '/practice', label: 'Practise' },
    { to: '/practice/questions', label: 'Questions' },
    { to: '/practice/current-affairs', label: 'Current affairs' },
];

export function PracticeLayout() {
    return (
        <div className="space-y-6">
            <nav aria-label="Practice" className="-mt-3 flex gap-6 overflow-x-auto border-b border-line lg:mt-0">
                {TABS.map(({ to, label }) => (
                    <NavLink key={to} to={to} end className={({ isActive }) => tabClass(isActive)}>
                        {label}
                    </NavLink>
                ))}
            </nav>
            <Outlet />
        </div>
    );
}
