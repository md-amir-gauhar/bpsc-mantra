import { useCallback, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import Papa from 'papaparse';
import { toast } from 'sonner';
import {
    CSV_FIELDS,
    LIMITS,
    MONTH_NAMES,
    autoMapColumns,
    parseRows,
    type ColumnMapping,
    type CsvField,
    type ParseSummary,
} from '@mantra/shared';
import { api } from '@/lib/api';
import { cn, langOf, plural } from '@/lib/utils';
import { PastUploads } from '@/pages/admin/PastUploads';
import { AdminPage } from '@/pages/admin/shared';
import { Button, Card, inlineLinkClass, Input, Label, Ledger, Section, Select } from '@/components/ui';

type Step = 'upload' | 'map' | 'confirm';

const FIELD_LABELS: Record<CsvField, string> = {
    serial: 'Serial number',
    stem: 'Question *',
    optionA: 'Option A *',
    optionB: 'Option B *',
    optionC: 'Option C',
    optionD: 'Option D',
    optionE: 'Option E',
    optionF: 'Option F',
    correctKey: 'Correct option *',
    correctAnswerText: 'Correct answer text',
    explanation: 'Explanation',
    sourceRef: 'Source or page',
    difficulty: 'Difficulty',
};

export function ImportPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const fileInput = useRef<HTMLInputElement>(null);

    const [step, setStep] = useState<Step>('upload');
    const [fileName, setFileName] = useState('');
    const [headers, setHeaders] = useState<string[]>([]);
    const [rows, setRows] = useState<Record<string, string>[]>([]);
    const [mapping, setMapping] = useState<ColumnMapping>({});
    const [labelColumns, setLabelColumns] = useState<string[]>([]);
    const [testTitle, setTestTitle] = useState('');
    const [bulkLabels, setBulkLabels] = useState('');
    const [dragging, setDragging] = useState(false);
    const [magazineMode, setMagazineMode] = useState<'none' | 'existing' | 'new'>('none');
    const [magazineId, setMagazineId] = useState('');
    const now = new Date();
    const [newMagazineTitle, setNewMagazineTitle] = useState('');
    const [newMagazineMonth, setNewMagazineMonth] = useState(now.getMonth() + 1);
    const [newMagazineYear, setNewMagazineYear] = useState(now.getFullYear());

    const magazines = useQuery({ queryKey: ['magazines'], queryFn: api.magazines.list });

    const summary: ParseSummary | null = useMemo(() => {
        if (!rows.length || !mapping.stem) return null;
        return parseRows(rows, { mapping, labelColumns });
    }, [rows, mapping, labelColumns]);

    const handleFile = useCallback((file: File) => {
        if (file.size > LIMITS.csvMaxBytes) {
            toast.error(`That file is larger than ${LIMITS.csvMaxBytes / 1024 / 1024} MB`);
            return;
        }

        Papa.parse<Record<string, string>>(file, {
            header: true,
            skipEmptyLines: 'greedy',
            transformHeader: (header) => header.trim(),
            complete: ({ data, meta }) => {
                const parsedHeaders = (meta.fields ?? []).filter(Boolean);
                if (!parsedHeaders.length) {
                    toast.error('No header row found in that file');
                    return;
                }
                if (data.length > LIMITS.csvMaxRows) {
                    toast.error(`Files are limited to ${LIMITS.csvMaxRows} rows`);
                    return;
                }

                const detected = autoMapColumns(parsedHeaders);
                setFileName(file.name);
                setHeaders(parsedHeaders);
                setRows(data);
                setMapping(detected.mapping);
                setLabelColumns(detected.labelColumns);
                setTestTitle(file.name.replace(/\.(csv|tsv|txt)$/i, '').replace(/[_-]+/g, ' ').trim());
                setStep('map');

                if (!detected.mapping.stem) {
                    toast.warning('Choose which column holds the question.');
                }
            },
            error: (error) => toast.error(error.message),
        });
    }, []);

    const commit = useMutation({
        mutationFn: async () => {
            if (!summary?.valid.length) throw new Error('Nothing to import');
            return api.imports.commit({
                ...(magazineMode === 'existing' && magazineId ? { magazineId } : {}),
                ...(magazineMode === 'new'
                    ? {
                        newMagazine: {
                            title:
                                newMagazineTitle.trim() ||
                                `${MONTH_NAMES[newMagazineMonth - 1]} ${newMagazineYear}`,
                            month: newMagazineMonth,
                            year: newMagazineYear,
                        },
                    }
                    : {}),
                fileName,
                testTitle: testTitle.trim() || undefined,
                questions: summary.valid,
                labelGroups: labelColumns,
                applyLabels: bulkLabels
                    .split(',')
                    .map((entry) => entry.trim())
                    .filter((entry) => entry.includes(':')),
            });
        },
        onSuccess: (result) => {
            void queryClient.invalidateQueries();
            toast.success(
                `${plural(result.imported, 'question')} added${result.duplicates ? `, ${result.duplicates} already here` : ''
                }`,
            );
            if (result.test) navigate(`/tests/${result.test.id}`);
            else navigate('/library');
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not add the questions'),
    });

    const reset = () => {
        setStep('upload');
        setRows([]);
        setHeaders([]);
        setMapping({});
        setLabelColumns([]);
        setFileName('');
    };

    const labelChoices = headers.filter((header) => !Object.values(mapping).includes(header));

    return (
        <AdminPage
            title="Upload questions"
            note="A CSV with a question, its options and the right answer in each row."
            action={<Stepper step={step} />}
        >
            {step === 'upload' && (
                <>
                    <div
                        onDragOver={(event) => {
                            event.preventDefault();
                            setDragging(true);
                        }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(event) => {
                            event.preventDefault();
                            setDragging(false);
                            const file = event.dataTransfer.files[0];
                            if (file) handleFile(file);
                        }}
                        className={cn('rounded-card border border-dashed border-edge px-4 py-8 sm:px-8', dragging ? 'bg-pick' : 'bg-surface')}
                    >
                        <input
                            ref={fileInput}
                            type="file"
                            accept=".csv,.tsv,.txt,text/csv"
                            className="hidden"
                            onChange={(event) => {
                                const file = event.target.files?.[0];
                                if (file) handleFile(file);
                                event.target.value = '';
                            }}
                        />
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <Button onClick={() => fileInput.current?.click()}>Choose a CSV</Button>
                            <p className="text-ink-muted">or drop it here. Up to {LIMITS.csvMaxRows} rows.</p>
                        </div>
                        <p className="mt-5 text-ink-muted">The first row names the columns, for example:</p>
                        <p className="font-semibold">Question, Option A, Option B, Option C, Option D, Correct Option</p>
                    </div>
                    <PastUploads />
                </>
            )}

            {step === 'map' && (
                <>
                    <Section
                        onBand
                        title="Match your columns"
                        action={
                            <Button variant="ghost" size="sm" className="-mr-3 text-on-band outline-on-band hover:bg-band-well" onClick={reset}>
                                Start over
                            </Button>
                        }
                    >
                        <p className="mb-4 text-ink-muted">
                            <span className="break-all">{fileName}</span>, {plural(rows.length, 'row')}. Change anything that looks wrong.
                        </p>
                        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                            {CSV_FIELDS.map((field) => (
                                <div key={field}>
                                    <Label htmlFor={`column-${field}`}>{FIELD_LABELS[field]}</Label>
                                    <Select
                                        id={`column-${field}`}
                                        value={mapping[field] ?? ''}
                                        onChange={(event) =>
                                            setMapping((current) => {
                                                const next = { ...current };
                                                if (!event.target.value) delete next[field];
                                                else next[field] = event.target.value;
                                                return next;
                                            })
                                        }
                                    >
                                        <option value="">Not in the file</option>
                                        {headers.map((header) => (
                                            <option key={header} value={header}>
                                                {header}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                            ))}
                        </div>
                    </Section>

                    <Section title="Use columns as labels">
                        <p className="text-ink-muted">
                            {labelChoices.length
                                ? 'Learners can filter and practise by each column you tick, such as Subject or Topic.'
                                : 'Every column is already matched above. Set one to "Not in the file" to use it as a label.'}
                        </p>
                        <div className="mt-2 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
                            {labelChoices.map((header) => (
                                <label key={header} className="flex min-h-12 cursor-pointer items-center gap-3">
                                    <input
                                        type="checkbox"
                                        className="h-5 w-5 accent-brand"
                                        checked={labelColumns.includes(header)}
                                        onChange={(event) =>
                                            setLabelColumns((current) =>
                                                event.target.checked ? [...current, header] : current.filter((c) => c !== header),
                                            )
                                        }
                                    />
                                    {header}
                                </label>
                            ))}
                        </div>
                    </Section>

                    {summary && <Preview summary={summary} />}

                    <div className="flex justify-between gap-2">
                        <Button variant="secondary" onClick={reset}>
                            Back
                        </Button>
                        <Button disabled={!summary?.valid.length} onClick={() => setStep('confirm')}>
                            Continue
                        </Button>
                    </div>
                </>
            )}

            {step === 'confirm' && summary && (
                <div className="max-w-[640px] space-y-6">
                    <Card className="p-4">
                        <Ledger
                            rows={[
                            { label: 'Ready to add', value: summary.valid.length },
                            { label: 'Repeated in the file, left out', value: summary.duplicateCount },
                            { label: 'Rows with errors, left out', value: failedRows(summary), tone: failedRows(summary) ? 'bad' : undefined },
                        ]}
                        />
                    </Card>

                    <Section title="Make a test from them">
                        <Label htmlFor="test-name">Test name</Label>
                        <Input
                            id="test-name"
                            value={testTitle}
                            onChange={(event) => setTestTitle(event.target.value)}
                            placeholder="June 2026 Current Affairs"
                        />
                        <p className="mt-1.5 text-sm text-ink-muted">Leave it empty to add the questions without a test.</p>
                        {testTitle.trim() && summary.valid.length > LIMITS.maxQuestionsPerTest && (
                            <p className="mt-1.5 text-sm text-bad">
                                A test holds up to {LIMITS.maxQuestionsPerTest} questions, so this one gets the first{' '}
                                {LIMITS.maxQuestionsPerTest}. All {summary.valid.length} are added to the question bank.
                            </p>
                        )}
                    </Section>

                    <Section title="Labels">
                        {labelColumns.length > 0 && <p className="mb-4">From your file: {labelColumns.join(', ')}.</p>}
                        <Label htmlFor="bulk-labels">Add to every question</Label>
                        <Input
                            id="bulk-labels"
                            value={bulkLabels}
                            onChange={(event) => setBulkLabels(event.target.value)}
                            placeholder="Subject:Current Affairs, Exam:BPSC"
                        />
                        <p className="mt-1.5 text-sm text-ink-muted">Write each as Group:Label, with commas between them.</p>
                    </Section>

                    <Section title="Current affairs month">
                        <Label htmlFor="upload-month">Add them to a month</Label>
                        <Select
                            id="upload-month"
                            value={magazineMode === 'existing' ? magazineId : magazineMode}
                            onChange={(event) => {
                                const value = event.target.value;
                                if (value === 'none' || value === 'new') {
                                    setMagazineMode(value);
                                    setMagazineId('');
                                    return;
                                }
                                setMagazineMode('existing');
                                setMagazineId(value);
                            }}
                        >
                            <option value="none">No month</option>
                            <option value="new">A new month</option>
                            {(magazines.data?.magazines ?? []).filter((magazine) => magazine.shared).map((magazine) => (
                                <option key={magazine.id} value={magazine.id}>
                                    {magazine.title}, {MONTH_NAMES[magazine.month - 1]} {magazine.year}
                                </option>
                            ))}
                        </Select>
                        {magazines.isError && (
                            <p className="mt-1.5 text-sm text-ink-muted">
                                Could not load the months you have.{' '}
                                <button type="button" className={inlineLinkClass} onClick={() => void magazines.refetch()}>
                                    Try again
                                </button>
                            </p>
                        )}

                        {magazineMode === 'new' && (
                            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_0.8fr]">
                                <div className="col-span-2 sm:col-span-1">
                                    <Label htmlFor="new-month-title">Title</Label>
                                    <Input
                                        id="new-month-title"
                                        value={newMagazineTitle}
                                        onChange={(event) => setNewMagazineTitle(event.target.value)}
                                        placeholder={`${MONTH_NAMES[newMagazineMonth - 1]} Current Affairs`}
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="new-month-month">Month</Label>
                                    <Select
                                        id="new-month-month"
                                        value={String(newMagazineMonth)}
                                        onChange={(event) => setNewMagazineMonth(Number(event.target.value))}
                                    >
                                        {MONTH_NAMES.map((name, index) => (
                                            <option key={name} value={index + 1}>
                                                {name}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                                <div>
                                    <Label htmlFor="new-month-year">Year</Label>
                                    <Input
                                        id="new-month-year"
                                        type="number"
                                        min={2000}
                                        max={2100}
                                        value={newMagazineYear}
                                        onChange={(event) => setNewMagazineYear(Number(event.target.value))}
                                    />
                                </div>
                            </div>
                        )}
                    </Section>

                    <div className="flex justify-between gap-2">
                        <Button variant="secondary" onClick={() => setStep('map')}>
                            Back
                        </Button>
                        <Button loading={commit.isPending} disabled={!summary.valid.length} onClick={() => commit.mutate()}>
                            Add {plural(summary.valid.length, 'question')}
                        </Button>
                    </div>
                </div>
            )}
        </AdminPage>
    );
}

const failedRows = (summary: ParseSummary) => summary.rows.filter((row) => row.errors.length).length;

const STEPS: { id: Step; label: string }[] = [
    { id: 'upload', label: 'Choose' },
    { id: 'map', label: 'Match' },
    { id: 'confirm', label: 'Add' },
];

function Stepper({ step }: { step: Step }) {
    return (
        <ol className="num flex gap-6">
            {STEPS.map(({ id, label }, index) => (
                <li
                    key={id}
                    aria-current={id === step ? 'step' : undefined}
                    className={cn(id === step && 'font-semibold underline decoration-2 underline-offset-8')}
                >
                    {index + 1}. {label}
                </li>
            ))}
        </ol>
    );
}

function Preview({ summary }: { summary: ParseSummary }) {
    const issues = summary.rows.flatMap((row) => [
        ...row.errors.map((issue) => ({ ...issue, level: 'Error' as const })),
        ...row.warnings.map((issue) => ({ ...issue, level: 'Check' as const })),
    ]);

    return (
        <Section title="Preview">
            <p className="mb-3 text-ink-muted">
                {summary.valid.length} ready, {plural(summary.errorCount, 'error')}, {plural(summary.warningCount, 'warning')}. The first
                three questions:
            </p>
            <div className="grid gap-x-8 lg:grid-cols-3">
                {summary.rows.flatMap(({ question, rowNumber }) => (question ? [{ question, rowNumber }] : [])).slice(0, 3).map(({ question, rowNumber }) => (
                    <div key={rowNumber} className="py-3">
                        <p className="font-semibold leading-snug" lang={langOf(question.stem)}>
                            {question.stem}
                        </p>
                        <ul className="mt-1.5">
                            {question.options.map((option) => {
                                const right = option.key === question.correctKey;
                                return (
                                    <li key={option.key} className={cn('flex gap-2', right ? 'font-semibold text-good' : 'text-ink-muted')}>
                                        <span>{option.key}</span>
                                        <span lang={langOf(option.text)}>
                                            {option.text}
                                            {right && ' (right answer)'}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                ))}
            </div>

            {issues.length > 0 && (
                <ul tabIndex={0} aria-label="Problems in the file" className="max-h-72 divide-y overflow-y-auto border-t">
                    {issues.slice(0, 60).map((issue, index) => (
                        <li key={index} className="flex gap-3 py-2">
                            <span className={cn('w-12 shrink-0 font-semibold', issue.level === 'Error' ? 'text-bad' : 'text-ink')}>
                                {issue.level}
                            </span>
                            <span className="num shrink-0 text-ink-muted">Row {issue.rowNumber}</span>
                            <span>{issue.message}</span>
                        </li>
                    ))}
                </ul>
            )}
        </Section>
    );
}
