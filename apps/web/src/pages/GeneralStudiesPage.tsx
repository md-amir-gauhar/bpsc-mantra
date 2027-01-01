import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { examMinutes, shortOf, shortText } from '@mantra/shared';
import { api } from '@/lib/api';
import type { GsOverview, GsSubjectNode } from '@/lib/types';
import { useMe } from '@/lib/useMe';
import { useStartAttempt } from '@/lib/useStartAttempt';
import { formatMarks, plural } from '@/lib/utils';
import { DrillRow } from '@/components/DrillRow';
import { Choice, inDifficulty, KindFields, markingText, mixOf, Problem, totalOf, typesOf, USUAL_KIND } from '@/components/GsChoices';
import { PracticeTabs } from '@/components/PracticeTabs';
import { PlanOnly } from '@/components/PlanOnly';
import { GsSkeleton } from '@/components/Skeletons';
import { Button, EmptyState, Label, LoadError, Modal, Page, Section, Select, Tabs, Ticket, WithTicket } from '@/components/ui';

export function GeneralStudiesPage() {
    return (
        <Page title="Practice" tabs={<PracticeTabs />}>
            <PlanOnly feature="gs">
                <Subjects />
            </PlanOnly>
        </Page>
    );
}

function Subjects() {
    const navigate = useNavigate();
    const isAdmin = useMe().data?.user.isAdmin;
    // In the address, so that the performance page can point at a weak subject.
    const [params, setParams] = useSearchParams();
    const { data, error, isLoading, refetch } = useQuery({ queryKey: ['gs'], queryFn: api.gs, staleTime: 0 });

    if (isLoading) return <GsSkeleton />;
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

    const open = data.subjects.find(({ id }) => id === params.get('subject'));
    return (
        <>
            <WithTicket ticket={<FullLength gs={data} />}>
                <Section rows title="One subject">
                    {data.subjects.map((subject) => (
                        <DrillRow
                            key={subject.id}
                            title={subject.name}
                            detail={[
                                plural(totalOf(data.counts.filter(({ subjectId }) => subjectId === subject.id)), 'question'),
                                ...subject.sections.map(({ name }) => name),
                            ].join(', ')}
                            onClick={() => setParams({ subject: subject.id }, { replace: true })}
                        />
                    ))}
                </Section>
                <Section rows title="How you are doing">
                    <DrillRow
                        title="Your performance"
                        detail="Accuracy and time in each subject, and your latest tests"
                        onClick={() => navigate('/practice/general-studies/performance')}
                    />
                </Section>
            </WithTicket>
            {open && (
                <Setup
                    key={open.id}
                    subject={open}
                    part={params.get('part')}
                    gs={data}
                    onClose={() => setParams({}, { replace: true })}
                />
            )}
        </>
    );
}

function FullLength({ gs: { settings, counts } }: { gs: GsOverview }) {
    const navigate = useNavigate();
    const { questions, durationMinutes, negativeMarks, blankMarks } = settings;
    const total = totalOf(counts);
    return (
        <Ticket
            title="Full-length test"
            note="Questions from every subject"
            count={questions}
            unit={
                <>
                    questions
                    <br />
                    {durationMinutes % 60 ? plural(durationMinutes, 'minute') : plural(durationMinutes / 60, 'hour')}
                </>
            }
            facts={[
                { label: 'Right', value: '+1' },
                { label: 'Wrong', value: negativeMarks ? `−${formatMarks(negativeMarks)}` : '0' },
                { label: 'Left blank', value: blankMarks ? `−${formatMarks(blankMarks)}` : '0' },
            ]}
        >
            {total >= questions ? (
                <Button variant="paper" className="mt-6 w-full" onClick={() => navigate('/practice/general-studies/full')}>
                    Set up the test
                </Button>
            ) : (
                <p className="num mt-5">
                    This opens once there are {questions} General Studies questions. There {total === 1 ? 'is' : 'are'} {total} now.
                </p>
            )}
        </Ticket>
    );
}

const SIZES = [10, 20, 50, 100];
const USUAL_SIZE = 20;

/** Everything has a sensible answer already, so a learner can press Start at once. */
function Setup({
    subject,
    part,
    gs: { counts, settings },
    onClose,
}: {
    subject: GsSubjectNode;
    /** The part to start with. */
    part: string | null;
    gs: GsOverview;
    onClose: () => void;
}) {
    const start = useStartAttempt();
    const inSubject = counts.filter(({ subjectId }) => subjectId === subject.id);

    const [sectionId, setSectionId] = useState(subject.sections.find(({ id }) => id === part)?.id ?? '');
    const [size, setSize] = useState(
        Math.min(USUAL_SIZE, totalOf(inSubject.filter((count) => !sectionId || count.sectionId === sectionId))),
    );
    const [kind, setKind] = useState(USUAL_KIND);

    const inSection = inSubject.filter((count) => !sectionId || count.sectionId === sectionId);
    const available = typesOf(inDifficulty(inSection, kind));
    const mix = mixOf(kind, size);
    const short = shortOf(available, size, mix);
    let fits = size;
    while (fits > 0 && shortOf(available, fits, mixOf(kind, fits)).length) fits -= 1;

    const most = Math.min(totalOf(inSection), SIZES.at(-1)!);
    const sizes = [...new Set([...SIZES.filter((option) => option < most), most, size])].filter(Boolean).sort((a, b) => a - b);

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
                <KindFields kind={kind} onChange={setKind} size={size} />

                <div role="status">
                    {short.length > 0 ? (
                        <Problem lines={short.map(shortText)}>
                            {fits > 0 ? (
                                <Button size="sm" variant="secondary" className="mt-3" onClick={() => setSize(fits)}>
                                    Make it {plural(fits, 'question')}
                                </Button>
                            ) : (
                                <p className="mt-1">Choose another difficulty or mix.</p>
                            )}
                        </Problem>
                    ) : (
                        <p>
                            <b className="num">{plural(examMinutes(size, settings), 'minute')}.</b> {markingText(settings)}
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
                                difficulty: kind.difficulty === 'mixed' ? null : kind.difficulty,
                                size,
                                mix,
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
