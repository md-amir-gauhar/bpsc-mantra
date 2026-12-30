import { useState } from 'react';
import { Tabs } from '@/components/ui';

const SCREENS = {
    home: { tab: 'Home', alt: "Home: today's plan with revision due, new questions and a weekly mock, above late topics and the week so far." },
    revision: { tab: 'Revision', alt: 'Smart Revision: due questions grouped by topic, with when each was last practised and how late it is.' },
    question: { tab: 'Question', alt: 'A question after answering: the right option, why it is right, and a choice of guessed, unsure or sure.' },
    progress: { tab: 'Progress', alt: 'My Progress: accuracy week by week, days practised and accuracy by topic.' },
};
type Screen = keyof typeof SCREENS;

/** Real screens of the app, taken by `scripts/landing-screens.mjs`. */
export function ScreenTabs() {
    const [screen, setScreen] = useState<Screen>('home');
    return (
        <div>
            <Tabs<Screen> label="Screens"
                value={screen}
                onChange={setScreen}
                options={(Object.keys(SCREENS) as Screen[]).map((value) => ({ value, label: SCREENS[value].tab }))}
            />
            <picture>
                <source media="(min-width: 768px)" srcSet={`/landing/${screen}-desktop.webp`} width={1180} height={740} />
                <img
                    src={`/landing/${screen}-phone.webp`}
                    alt={SCREENS[screen].alt}
                    width={390}
                    height={760}
                    loading="lazy"
                    className="mx-auto mt-6 h-auto w-full max-w-[390px] rounded border border-line md:max-w-none"
                />
            </picture>
        </div>
    );
}
