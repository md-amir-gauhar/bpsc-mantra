import { PageTabs } from '@/components/ui';

const TABS = [
    { to: '/practice', label: 'Practise' },
    { to: '/practice/general-studies', label: 'General Studies' },
    { to: '/practice/questions', label: 'Questions' },
    { to: '/practice/current-affairs', label: 'Current affairs' },
];

export const PracticeTabs = () => <PageTabs label="Practice" tabs={TABS} />;
