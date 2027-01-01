import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
    CCE_PATTERN,
    DIFFICULTIES,
    DIFFICULTY_NAMES,
    examMinutes,
    PYQ_MIXES,
    QUESTION_TYPE_NAMES,
    QUESTION_TYPES,
    shortOf,
    shortText,
    splitByShare,
    type Difficulty,
    type TypeCounts,
} from '@mantra/shared';
import { api } from '@/lib/api';
import type { GsCount, GsOverview, GsSubjectNode } from '@/lib/types';
import { useMe } from '@/lib/useMe';
import { useStartAttempt } from '@/lib/useStartAttempt';
import { formatMarks, plural } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { PracticeTabs } from '@/components/PracticeTabs';
import { ProOnly } from '@/components/Pro';
import { ListSkeleton } from '@/components/Skeletons';
import { Button, EmptyState, Label, LoadError, Modal, Page, Section, Select, Tabs } from '@/components/ui';

export function GeneralStudiesPage() {
    return (
        <Page title="Practice" tabs={<PracticeTabs />}>
            <ProOnly feature="gs">
                <Subjects />
            </ProOnly>
        </Page>
    );
}

const totalOf = (counts: GsCount[]) => counts.reduce((sum, { total }) => sum + total, 0);

function Subjects() {
    const navigate = useNavigate();
    const isAdmin = useMe().data?.user.isAdmin;
    const [open, setOpen] = useState<GsSubjectNode | null>(null);
    const { data, error, isLoading, refetch } = useQuery({ queryKey: ['gs'], queryFn: api.gs, staleTime: 0 });

    if (isLoading) return <ListSkeleton rows={6} />;
    if (!data) return <LoadError title="Could not load the subjects" error={error} onRetry={() => void refetch()} />;
    if (!data.subjects.length) {
        return (
            <EmptyState
                title="No General Studies questions yet"
                description={
                    isAdmin
                        ? 'Upload a General Studies CSV and its subjects appear here.'
                        : 'When questions are added, you can take a timed test on each subject here.'
                }
                action={isAdmin && <Button onClick={() => navigate('/admin/uploads')}>Upload a CSV</Button>}
            />
        );
    }

    return (
        <>
            <Section rows title="Choose a subject" className="lg:max-w-3xl">
                {data.subjects.map((subject) => (
                    <DrillRow
                        key={subject.id}
                        title={subject.name}
                        detail={[
                            plural(totalOf(data.counts.filter(({ subjectId }) => subjectId === subject.id)), 'question'),
                            ...subject.sections.map(({ name }) => name),
                        ].join(', ')}
                        onClick={() => setOpen(subject)}
                    />
                ))}
            </Section>
            {open && <Setup key={open.id} subject={open} counts={data.counts} onClose={() => setOpen(null)} />}
        </>
    );
}

const SIZES = [10, 20, 50, 100];
const USUAL_SIZE = 20;

type Mix = 'any' | keyof typeof PYQ_MIXES | 'custom';

/** Everything has a sensible answer already, so a learner can press Start at once. */
function Setup({ subject, counts, onClose }: { subject: GsSubjectNode; counts: GsOverview['counts']; onClose: () => void }) {
    const start = useStartAttempt();
    const inSubject = counts.filter(({ subjectId }) => subjectId === subject.id);

    const [sectionId, setSectionId] = useState('');
    const [size, setSize] = useState(Math.min(USUAL_SIZE, totalOf(inSubject)));
    const [difficulty, setDifficulty] = useState<Difficulty | 'mixed'>('mixed');
    const [mix, setMix] = useState<Mix>('any');
    const [custom, setCustom] = useState<TypeCounts>(PYQ_MIXES.balanced.share);

    const inSection = inSubject.filter((count) => !sectionId || count.sectionId === sectionId);
    const matching = inSection.filter((count) => difficulty === 'mixed' || count.difficulty === difficulty);
    const available = Object.fromEntries(
        QUESTION_TYPES.map((type) => [type, totalOf(matching.filter((count) => count.type === type))]),
    ) as TypeCounts;

    const mixFor = (questions: number) =>
        mix === 'any' ? null : splitByShare(questions, mix === 'custom' ? custom : PYQ_MIXES[mix].share);
    const wanted = mixFor(size);
    const short = shortOf(available, size, wanted);
    let fits = size;
    while (fits > 0 && shortOf(available, fits, mixFor(fits)).length) fits -= 1;

    const most = Math.min(totalOf(inSection), SIZES.at(-1)!);
    const sizes = [...new Set([...SIZES.filter((option) => option < most), most, size])].filter(Boolean).sort((a, b) => a - b);

    const slide = (type: 'direct_pyq' | 'pyq_based', share: number) => {
        const other = type === 'direct_pyq' ? 'pyq_based' : 'direct_pyq';
        const rest = Math.min(custom[other], 100 - share);
        setCustom({ ...custom, [type]: share, [other]: rest, fresh: 100 - share - rest });
    };

    return (
        <Modal open onClose={onClose} title={subject.name}>
            <div className="space-y-5">
                {subject.sections.length > 0 && (
                    <div>
                        <Label htmlFor="gs-section">Part</Label>
                        <Select id="gs-section" value={sectionId} onChange={(event) => setSectionId(event.target.value)}>
                            <option value="">All of {subject.name}</option>
                            {subject.sections.map(({ id, name }) => (
                                <option key={id} value={id}>
                                    {name}
                                </option>
                            ))}
                        </Select>
                    </div>
                )}
                <Choice title="Questions">
                    <Tabs
                        label="Questions"
                        value={String(size)}
                        onChange={(next) => setSize(Number(next))}
                        options={sizes.map((option) => ({ value: String(option), label: <span className="num">{option}</span> }))}
                    />
                </Choice>
                <Choice title="Difficulty">
                    <Tabs<Difficulty | 'mixed'>
                        label="Difficulty"
                        value={difficulty}
                        onChange={setDifficulty}
                        options={[
                            { value: 'mixed', label: 'Mixed' },
                            ...DIFFICULTIES.map((value) => ({ value, label: DIFFICULTY_NAMES[value] })),
                        ]}
                    />
                </Choice>
                <div>
                    <Label htmlFor="gs-mix">Previous-year questions (PYQ)</Label>
                    <Select id="gs-mix" value={mix} onChange={(event) => setMix(event.target.value as Mix)}>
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
                    <p className="num mt-1.5 text-sm text-ink-muted">
                        {wanted
                            ? QUESTION_TYPES.map((type) => `${wanted[type]} ${QUESTION_TYPE_NAMES[type]}`).join(', ')
                            : 'Ones you have not seen come first.'}
                    </p>
                </div>

                <div role="status">
                    {short.length > 0 ? (
                        <div className="rounded-control bg-bad-soft px-4 py-3">
                            {short.map((part) => (
                                <p key={part.type} className="text-bad">
                                    {shortText(part)}
                                </p>
                            ))}
                            {fits > 0 ? (
                                <Button size="sm" variant="secondary" className="mt-3" onClick={() => setSize(fits)}>
                                    Make it {plural(fits, 'question')}
                                </Button>
                            ) : (
                                <p className="mt-1">Choose another difficulty or mix.</p>
                            )}
                        </div>
                    ) : (
                        <p>
                            <b className="num">{plural(examMinutes(size), 'minute')}.</b> A wrong answer or a blank costs{' '}
                            {formatMarks(CCE_PATTERN.negativeMarks)} mark. E, “Not attempted”, costs nothing.
                        </p>
                    )}
                </div>
                <Button
                    className="w-full"
                    disabled={short.length > 0}
                    loading={start.isPending}
                    onClick={() =>
                        start.mutate({
                            gs: {
                                subjectId: subject.id,
                                sectionId: sectionId || null,
                                difficulty: difficulty === 'mixed' ? null : difficulty,
                                size,
                                mix: wanted,
                            },
                        })
                    }
                >
                    Start the clock
                </Button>
            </div>
        </Modal>
    );
}

function Choice({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div>
            <p aria-hidden="true" className="mb-1.5 font-semibold">
                {title}
            </p>
            {children}
        </div>
    );
}
