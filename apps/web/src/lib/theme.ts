import { useSyncExternalStore } from 'react';

/** Light or dark follows the device unless the learner chose one here. Saved on this device only. */
export type ThemeChoice = 'device' | 'light' | 'dark';

const KEY = 'mantra.theme';
const device = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

export function themeChoice(): ThemeChoice {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'device';
}

function current(): 'light' | 'dark' {
    const choice = themeChoice();
    return choice === 'device' ? (device.matches ? 'dark' : 'light') : choice;
}

/** index.html does the same before the first paint. */
function apply() {
    const theme = current();
    document.documentElement.dataset.theme = theme;
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = theme === 'dark' ? '#1b3585' : '#1f4fd8';
    for (const listener of listeners) listener();
}

device.addEventListener('change', apply);

export function setThemeChoice(choice: ThemeChoice) {
    if (choice === 'device') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
    apply();
}

export function useTheme(): 'light' | 'dark' {
    return useSyncExternalStore((listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    }, current);
}
