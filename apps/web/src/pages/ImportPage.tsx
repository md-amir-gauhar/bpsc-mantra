import { useCallback, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import Papa from 'papaparse';
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    Check,
    CheckCircle2,
    FileSpreadsheet,
    Tag,
    Trash2,
    TriangleAlert,
    Upload,
} from 'lucide-react';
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
import { cn } from '@/lib/utils';
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Input, Label, Select } from '@/components/ui';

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
    sourceRef: 'Source / page',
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

    const history = useQuery({ queryKey: ['imports'], queryFn: api.imports.list });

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
                    toast.warning('Could not detect the question column — pick it below.');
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
                `Imported ${result.imported} question${result.imported === 1 ? '' : 's'}${result.duplicates ? ` · ${result.duplicates} already in your bank` : ''
                }`,
            );
            if (result.test) navigate(`/tests/${result.test.id}`);
            else navigate('/library');
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'Import failed'),
    });

    const reset = () => {
        setStep('upload');
        setRows([]);
        setHeaders([]);
        setMapping({});
        setLabelColumns([]);
        setFileName('');
    };

    return (
        <div className="space-y-6">
            <header>
                <h1 className="text-[26px] font-bold tracking-tight">Import questions</h1>
                <p className="mt-1 text-sm text-ink-muted">
                    Any CSV with a question, its options and an answer key. Mantra figures out the rest.
                </p>
            </header>

            <Stepper step={step} />

            <AnimatePresence mode="wait">
                {step === 'upload' && (
                    <motion.div key="upload" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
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
                            onClick={() => fileInput.current?.click()}
                            className={cn(
                                'grid cursor-pointer place-items-center rounded-card border-2 border-dashed px-6 py-20 text-center transition-all',
                                dragging
                                    ? 'border-brand-500 bg-brand-500/8 scale-[1.01]'
                                    : 'border-line hover:border-brand-500/50 hover:bg-white/2',
                            )}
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
                            <div className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-500/12 text-brand-300">
                                <Upload className="h-6 w-6" />
                            </div>
                            <p className="mt-4 text-[15px] font-semibold">Drop your CSV here</p>
                            <p className="mt-1 text-sm text-ink-muted">or click to browse · up to {LIMITS.csvMaxRows} rows</p>
                            <code className="mt-5 rounded-lg border border-line-soft bg-elevated px-3 py-2 text-[11px] text-ink-faint">
                                Question, Option A, Option B, Option C, Option D, Correct Option
                            </code>
                        </div>

                        {history.data?.imports.length ? (
                            <Card className="mt-5">
                                <CardHeader>
                                    <CardTitle>Previous imports</CardTitle>
                                </CardHeader>
                                <CardBody className="space-y-1 pt-3">
                                    {history.data.imports.slice(0, 6).map((record) => (
                                        <div key={record.id} className="flex items-center gap-3 rounded-lg px-2 py-2">
                                            <FileSpreadsheet className="h-4 w-4 shrink-0 text-ink-faint" />
                                            <span className="min-w-0 flex-1 truncate text-[13px]">{record.fileName}</span>
                                            <Badge tone={record.status === 'completed' ? 'good' : 'warn'}>
                                                {record.importedCount} added
                                            </Badge>
                                            {record.duplicateCount > 0 && (
                                                <span className="text-[11px] text-ink-faint">{record.duplicateCount} dupes</span>
                                            )}
                                        </div>
                                    ))}
                                </CardBody>
                            </Card>
                        ) : null}
                    </motion.div>
                )}

                {step === 'map' && (
                    <motion.div
                        key="map"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="space-y-5"
                    >
                        <Card>
                            <CardHeader>
                                <div>
                                    <CardTitle>Match your columns</CardTitle>
                                    <p className="mt-0.5 text-[13px] text-ink-muted">
                                        {fileName} · {rows.length} rows · auto-detected, change anything that looks wrong
                                    </p>
                                </div>
                                <Button variant="ghost" size="sm" onClick={reset}>
                                    <Trash2 className="h-4 w-4" /> Start over
                                </Button>
                            </CardHeader>
                            <CardBody className="grid gap-4 pt-4 sm:grid-cols-2 lg:grid-cols-3">
                                {CSV_FIELDS.map((field) => (
                                    <div key={field}>
                                        <Label>{FIELD_LABELS[field]}</Label>
                                        <Select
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
                                            <option value="">— not in file —</option>
                                            {headers.map((header) => (
                                                <option key={header} value={header}>
                                                    {header}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>
                                ))}
                            </CardBody>
                        </Card>

                        <Card>
                            <CardHeader>
                                <div>
                                    <CardTitle>Turn columns into labels</CardTitle>
                                    <p className="mt-0.5 text-[13px] text-ink-muted">
                                        Each selected column becomes a filter group you can build smart tests from.
                                    </p>
                                </div>
                            </CardHeader>
                            <CardBody className="flex flex-wrap gap-2 pt-4">
                                {headers
                                    .filter((header) => !Object.values(mapping).includes(header))
                                    .map((header) => {
                                        const active = labelColumns.includes(header);
                                        return (
                                            <button
                                                key={header}
                                                type="button"
                                                onClick={() =>
                                                    setLabelColumns((current) =>
                                                        active ? current.filter((c) => c !== header) : [...current, header],
                                                    )
                                                }
                                                className={cn(
                                                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition-colors',
                                                    active
                                                        ? 'border-brand-500/40 bg-brand-500/12 text-brand-200'
                                                        : 'border-line-soft text-ink-muted hover:border-line hover:text-ink',
                                                )}
                                            >
                                                {active ? <Check className="h-3.5 w-3.5" /> : <Tag className="h-3.5 w-3.5" />}
                                                {header}
                                            </button>
                                        );
                                    })}
                                {headers.filter((h) => !Object.values(mapping).includes(h)).length === 0 && (
                                    <p className="text-[13px] text-ink-faint">
                                        Every column is mapped to a field. Unmap one to use it as a label.
                                    </p>
                                )}
                            </CardBody>
                        </Card>

                        {summary && <PreviewTable summary={summary} />}

                        <div className="flex justify-end gap-2">
                            <Button variant="ghost" onClick={reset}>
                                <ArrowLeft className="h-4 w-4" /> Back
                            </Button>
                            <Button disabled={!summary?.valid.length} onClick={() => setStep('confirm')}>
                                Continue <ArrowRight className="h-4 w-4" />
                            </Button>
                        </div>
                    </motion.div>
                )}

                {step === 'confirm' && summary && (
                    <motion.div
                        key="confirm"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="space-y-5"
                    >
                        <div className="grid gap-4 sm:grid-cols-3">
                            <SummaryTile tone="good" value={summary.valid.length} label="Ready to import" />
                            <SummaryTile tone="warn" value={summary.duplicateCount} label="Duplicates skipped" />
                            <SummaryTile tone="bad" value={summary.errorCount} label="Rows with errors" />
                        </div>

                        <Card>
                            <CardHeader>
                                <CardTitle>Name your test</CardTitle>
                            </CardHeader>
                            <CardBody className="space-y-4 pt-4">
                                <div>
                                    <Label>Test name</Label>
                                    <Input
                                        value={testTitle}
                                        onChange={(event) => setTestTitle(event.target.value)}
                                        placeholder="June 2026 Current Affairs"
                                    />
                                    <p className="mt-1.5 text-[12px] text-ink-faint">
                                        Leave blank to add the questions to your library without creating a test.
                                    </p>
                                    {testTitle.trim() && summary.valid.length > LIMITS.maxQuestionsPerTest && (
                                        <p className="mt-1.5 text-[12px] text-warn">
                                            A test holds up to {LIMITS.maxQuestionsPerTest} questions, so this one gets the first{' '}
                                            {LIMITS.maxQuestionsPerTest}. All {summary.valid.length} are added to the library.
                                        </p>
                                    )}
                                </div>

                                <div>
                                    <Label>Apply labels to every question</Label>
                                    <Input
                                        value={bulkLabels}
                                        onChange={(event) => setBulkLabels(event.target.value)}
                                        placeholder="Subject:Current Affairs, Exam:BPSC, Month:June 2026"
                                    />
                                    <p className="mt-1.5 text-[12px] text-ink-faint">
                                        Comma separated, each as <span className="font-mono">Group:Label</span>.
                                    </p>
                                </div>

                                {labelColumns.length > 0 && (
                                    <div className="rounded-xl border border-line-soft bg-elevated/60 p-3">
                                        <p className="text-[12px] text-ink-muted">
                                            Label groups from your file:{' '}
                                            {labelColumns.map((column) => (
                                                <span key={column} className="mr-1.5 font-medium text-brand-300">
                                                    {column}
                                                </span>
                                            ))}
                                        </p>
                                    </div>
                                )}
                            </CardBody>
                        </Card>

                        <Card>
                            <CardHeader>
                                <div>
                                    <CardTitle>Attach to a magazine</CardTitle>
                                    <p className="mt-0.5 text-[13px] text-ink-muted">
                                        Optional. Pick an existing month or create one — not both.
                                    </p>
                                </div>
                            </CardHeader>
                            <CardBody className="space-y-4 pt-4">
                                <div>
                                    <Label>Magazine</Label>
                                    <Select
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
                                        <option value="none">Skip — library only</option>
                                        <option value="new">Create a new magazine</option>
                                        {(magazines.data?.magazines ?? []).filter((magazine) => magazine.shared).map((magazine) => (
                                            <option key={magazine.id} value={magazine.id}>
                                                {magazine.title} · {MONTH_NAMES[magazine.month - 1]} {magazine.year}
                                            </option>
                                        ))}
                                    </Select>
                                </div>

                                {magazineMode === 'new' && (
                                    <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_0.8fr]">
                                        <div>
                                            <Label>Title</Label>
                                            <Input
                                                value={newMagazineTitle}
                                                onChange={(event) => setNewMagazineTitle(event.target.value)}
                                                placeholder={`${MONTH_NAMES[newMagazineMonth - 1]} Current Affairs`}
                                            />
                                        </div>
                                        <div>
                                            <Label>Month</Label>
                                            <Select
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
                                            <Label>Year</Label>
                                            <Input
                                                type="number"
                                                min={2000}
                                                max={2100}
                                                value={newMagazineYear}
                                                onChange={(event) => setNewMagazineYear(Number(event.target.value))}
                                            />
                                        </div>
                                    </div>
                                )}
                            </CardBody>
                        </Card>

                        <div className="flex justify-end gap-2">
                            <Button variant="ghost" onClick={() => setStep('map')}>
                                <ArrowLeft className="h-4 w-4" /> Back
                            </Button>
                            <Button
                                loading={commit.isPending}
                                disabled={!summary.valid.length}
                                onClick={() => commit.mutate()}
                            >
                                Import {summary.valid.length} questions <ArrowRight className="h-4 w-4" />
                            </Button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

function Stepper({ step }: { step: Step }) {
    const steps: { id: Step; label: string }[] = [
        { id: 'upload', label: 'Upload' },
        { id: 'map', label: 'Map columns' },
        { id: 'confirm', label: 'Confirm' },
    ];
    const activeIndex = steps.findIndex((s) => s.id === step);

    return (
        <div className="flex items-center gap-3">
            {steps.map((item, index) => (
                <div key={item.id} className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                        <span
                            className={cn(
                                'grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold transition-colors',
                                index < activeIndex && 'bg-good/15 text-good',
                                index === activeIndex && 'bg-brand-600 text-white',
                                index > activeIndex && 'bg-white/5 text-ink-faint',
                            )}
                        >
                            {index < activeIndex ? <Check className="h-3 w-3" /> : index + 1}
                        </span>
                        <span className={cn('text-[13px]', index === activeIndex ? 'font-medium text-ink' : 'text-ink-faint')}>
                            {item.label}
                        </span>
                    </div>
                    {index < steps.length - 1 && <span className="h-px w-8 bg-line" />}
                </div>
            ))}
        </div>
    );
}

function SummaryTile({ tone, value, label }: { tone: 'good' | 'warn' | 'bad'; value: number; label: string }) {
    const tones = {
        good: 'bg-good/10 text-good border-good/25',
        warn: 'bg-warn/10 text-warn border-warn/25',
        bad: 'bg-bad/10 text-bad border-bad/25',
    } as const;
    return (
        <div className={cn('rounded-card border p-4', tones[tone])}>
            <p className="num text-[28px] font-bold leading-none">{value}</p>
            <p className="mt-1.5 text-[13px] opacity-80">{label}</p>
        </div>
    );
}

function PreviewTable({ summary }: { summary: ParseSummary }) {
    const problemRows = summary.rows.filter((row) => row.errors.length || row.warnings.length);

    return (
        <Card>
            <CardHeader>
                <div>
                    <CardTitle>Preview</CardTitle>
                    <p className="mt-0.5 text-[13px] text-ink-muted">
                        {summary.valid.length} valid · {summary.errorCount} errors · {summary.warningCount} warnings
                    </p>
                </div>
            </CardHeader>
            <CardBody className="space-y-4 pt-4">
                <div className="space-y-2">
                    {summary.rows
                        .filter((row) => row.question)
                        .slice(0, 3)
                        .map((row) => (
                            <div key={row.rowNumber} className="rounded-xl border border-line-soft bg-elevated/50 p-3.5">
                                <p className="text-[13px] font-medium leading-relaxed">{row.question!.stem}</p>
                                <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                                    {row.question!.options.map((option) => (
                                        <div
                                            key={option.key}
                                            className={cn(
                                                'flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-[12px]',
                                                option.key === row.question!.correctKey
                                                    ? 'bg-good/10 text-good'
                                                    : 'text-ink-muted',
                                            )}
                                        >
                                            <span className="font-semibold">{option.key}</span>
                                            <span className="min-w-0 flex-1">{option.text}</span>
                                            {option.key === row.question!.correctKey && (
                                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                </div>

                {problemRows.length > 0 && (
                    <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-xl border border-line-soft bg-elevated/40 p-3">
                        {problemRows.slice(0, 60).map((row) =>
                            [...row.errors.map((e) => ({ ...e, level: 'error' as const })), ...row.warnings.map((w) => ({ ...w, level: 'warning' as const }))].map(
                                (issue, index) => (
                                    <div key={`${row.rowNumber}-${index}`} className="flex items-start gap-2 text-[12px]">
                                        {issue.level === 'error' ? (
                                            <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0 text-bad" />
                                        ) : (
                                            <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0 text-warn" />
                                        )}
                                        <span className="num shrink-0 text-ink-faint">Row {issue.rowNumber}</span>
                                        <span className="text-ink-muted">{issue.message}</span>
                                    </div>
                                ),
                            ),
                        )}
                    </div>
                )}
            </CardBody>
        </Card>
    );
}
