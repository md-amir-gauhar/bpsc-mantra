import type { ReactNode } from 'react';
import {
    DIFFICULTIES,
    DIFFICULTY_NAMES,
    PYQ_MIXES,
    QUESTION_TYPE_NAMES,
    QUESTION_TYPES,
    splitByShare,
    type Difficulty,
    type TypeCounts,
} from '@mantra/shared';
import type { GsCount, GsRules } from '@/lib/types';
import { formatMarks } from '@/lib/utils';
import { Label, Select, Tabs } from '@/components/ui';

/** What a learner can ask for in every General Studies test. */
export interface Kind {
    difficulty: Difficulty | 'mixed';
    mix: 'any' | keyof typeof PYQ_MIXES | 'custom';
    custom: TypeCounts;
}

export const USUAL_KIND: Kind = { difficulty: 'mixed', mix: 'any', custom: PYQ_MIXES.balanced.share };

/** How many of each type a test of this size needs, or null when any type will do. */
export const mixOf = ({ mix, custom }: Kind, size: number): TypeCounts | null =>
    mix === 'any' ? null : splitByShare(size, mix === 'custom' ? custom : PYQ_MIXES[mix].share);

export const inDifficulty = (counts: GsCount[], { difficulty }: Kind) =>
    difficulty === 'mixed' ? counts : counts.filter((count) => count.difficulty === difficulty);

export const totalOf = (counts: GsCount[]) => counts.reduce((sum, { total }) => sum + total, 0);

export const typesOf = (counts: GsCount[]) =>
    Object.fromEntries(QUESTION_TYPES.map((type) => [type, totalOf(counts.filter((count) => count.type === type))])) as TypeCounts;

export function KindFields({ kind, onChange, size }: { kind: Kind; onChange: (kind: Kind) => void; size: number }) {
    const { custom, mix } = kind;
    const wanted = mixOf(kind, size);
    const slide = (type: 'direct_pyq' | 'pyq_based', share: number) => {
        const other = type === 'direct_pyq' ? 'pyq_based' : 'direct_pyq';
        const rest = Math.min(custom[other], 100 - share);
        onChange({ ...kind, custom: { ...custom, [type]: share, [other]: rest, fresh: 100 - share - rest } });
    };

    return (
        <>
            <Choice title="Difficulty">
                <Tabs<Kind['difficulty']>
                    label="Difficulty"
                    value={kind.difficulty}
                    onChange={(difficulty) => onChange({ ...kind, difficulty })}
                    options={[{ value: 'mixed', label: 'Mixed' }, ...DIFFICULTIES.map((value) => ({ value, label: DIFFICULTY_NAMES[value] }))]}
                />
            </Choice>
            <div>
                <Label htmlFor="gs-mix">Previous-year questions (PYQ)</Label>
                <Select id="gs-mix" value={mix} onChange={(event) => onChange({ ...kind, mix: event.target.value as Kind['mix'] })}>
                    <option value="any">Any</option>
                    {Object.entries(PYQ_MIXES).map(([value, { name }]) => (
                        <option key={value} value={value}>
                            {name}
                        </option>
                    ))}
                    <option value="custom">Set my own</option>
                </Select>
                {mix === 'custom' &&
                    (['direct_pyq', 'pyq_based'] as const).map((type) => (
                        <div key={type} className="mt-3">
                            <Label htmlFor={`gs-${type}`} className="mb-0 flex justify-between">
                                {QUESTION_TYPE_NAMES[type]} <span className="num">{custom[type]}%</span>
                            </Label>
                            <input
                                id={`gs-${type}`}
                                type="range"
                                min={0}
                                max={100}
                                step={5}
                                value={custom[type]}
                                onChange={(event) => slide(type, Number(event.target.value))}
                                className="h-12 w-full accent-brand"
                            />
                        </div>
                    ))}
                <p className="num mt-1.5 text-sm text-ink-muted">{wanted ? mixText(wanted) : 'Ones you have not seen come first.'}</p>
            </div>
        </>
    );
}

export const mixText = (counts: TypeCounts) => QUESTION_TYPES.map((type) => `${counts[type]} ${QUESTION_TYPE_NAMES[type]}`).join(', ');

export function Choice({ title, children }: { title: string; children: ReactNode }) {
    return (
        <div>
            <p aria-hidden="true" className="mb-1.5 font-semibold">
                {title}
            </p>
            {children}
        </div>
    );
}

/** What is lost for a wrong answer and for a blank. */
export function markingText({ negativeMarks, blankMarks }: GsRules): string {
    const wrong = negativeMarks ? `costs ${formatMarks(negativeMarks)} mark` : 'costs nothing';
    if (!blankMarks) return `A wrong answer ${wrong}. A blank costs nothing.`;
    const both =
        negativeMarks === blankMarks
            ? `A wrong answer or a blank ${wrong}.`
            : `A wrong answer ${wrong}, and a blank costs ${formatMarks(blankMarks)}.`;
    return `${both} E, “Not attempted”, costs nothing.`;
}

/** What is missing, and a way out of it. */
export function Problem({ lines, children }: { lines: string[]; children?: ReactNode }) {
    return (
        <div className="rounded-control bg-bad-soft px-4 py-3">
            {lines.map((line) => (
                <p key={line} className="text-bad">
                    {line}
                </p>
            ))}
            {children}
        </div>
    );
}
