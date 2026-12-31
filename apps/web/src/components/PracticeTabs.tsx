import { BandTabs } from '@/components/ui';

const TABS = [
    { to: '/practice', label: 'Practise' },
    { to: '/practice/questions', label: 'Questions' },
    { to: '/practice/current-affairs', label: 'Current affairs' },
];

export const PracticeTabs = () => <BandTabs label="Practice" tabs={TABS} />;
