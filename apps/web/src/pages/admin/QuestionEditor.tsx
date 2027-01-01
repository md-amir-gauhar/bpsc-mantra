import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import {
    DIFFICULTIES,
    DIFFICULTY_NAMES,
    MONTH_NAMES,
    OPTION_KEYS,
    QUESTION_TYPES,
    QUESTION_TYPE_NAMES,
    adminQuestionSchema,
    type AdminQuestionInput,
    type Difficulty,
    type QuestionType,
} from '@mantra/shared';
import { api } from '@/lib/api';
import type { AdminQuestion, LabelGroupNode } from '@/lib/types';
import { Button, Input, Label, Modal, Select, Switch, Textarea } from '@/components/ui';
import { SureButtons, useAdminAction } from './shared';

/** The groups practice and weak areas are built on are always offered. */
const USUAL_GROUPS = ['Subject', 'Topic'];

function startingLabels(question: AdminQuestion | null) {
    const labels = question?.labels.map(({ group, name }) => ({ group, name })) ?? [];
    const missing = USUAL_GROUPS.filter((usual) => !labels.some(({ group }) => group.toLowerCase() === usual.toLowerCase()));
    return [...labels, ...missing.map((group) => ({ group, name: '' }))];
}

export function QuestionEditor({
    question,
    groups,
    onClose,
}: {
    question: AdminQuestion | null;
    groups: LabelGroupNode[];
    onClose: () => void;
}) {
    const [stem, setStem] = useState(question?.stem ?? '');
    const [options, setOptions] = useState(question?.options.map((option) => option.text) ?? ['', '', '', '']);
    const [correct, setCorrect] = useState(question ? question.options.findIndex((option) => option.key === question.correctKey) : -1);
    const [explanation, setExplanation] = useState(question?.explanation ?? '');
    const [labels, setLabels] = useState(() => startingLabels(question));
    const [difficulty, setDifficulty] = useState<Difficulty | ''>(question?.difficulty ?? '');
    const [magazineId, setMagazineId] = useState(question?.magazineId ?? '');
    const [sourceRef, setSourceRef] = useState(question?.sourceRef ?? '');
    const [code, setCode] = useState(question?.code ?? '');
    const [questionType, setQuestionType] = useState<QuestionType | ''>(question?.questionType ?? '');
    const [pyqExam, setPyqExam] = useState(question?.pyqExam ?? '');
    const [pyqYear, setPyqYear] = useState(question?.pyqYear ? String(question.pyqYear) : '');
    const [keepOptionOrder, setKeepOptionOrder] = useState(question?.keepOptionOrder ?? false);
    const [problem, setProblem] = useState('');
    const [changed, setChanged] = useState(false);
    const [leaving, setLeaving] = useState(false);

    const magazines = useQuery({ queryKey: ['magazines'], queryFn: api.magazines.list });
    const save = useAdminAction(
        (input: AdminQuestionInput): Promise<unknown> => (question ? api.admin.updateQuestion(question.id, input) : api.admin.createQuestion(input)),
        () => (question ? 'Question saved' : 'Question added'),
        onClose,
    );

    const submit = () => {
        // Empty boxes at the end are just unused; one in the middle would shift the letters.
        const texts = options.map((text) => text.trim());
        while (texts.length && !texts.at(-1)) texts.pop();
        const gap = texts.indexOf('');
        const message =
            stem.trim().length < 3
                ? 'Write the question.'
                : gap >= 0
                    ? `Fill in option ${OPTION_KEYS[gap]}.`
                    : texts.length < 2
                        ? 'Fill in at least two options.'
                        : correct < 0
                            ? 'Mark the correct option.'
                            : correct >= texts.length
                                ? 'The option marked correct is empty.'
                                : '';
        if (message) return setProblem(message);

        const parsed = adminQuestionSchema.safeParse({
            stem,
            options: texts.map((text, index) => ({ key: OPTION_KEYS[index], text })),
            correctKey: OPTION_KEYS[correct],
            explanation: explanation.trim() || null,
            sourceRef: sourceRef.trim() || null,
            difficulty: difficulty || null,
            magazineId: magazineId || null,
            code: code.trim() || null,
            questionType: questionType || null,
            pyqExam: pyqExam.trim() || null,
            pyqYear: pyqYear ? Number(pyqYear) : null,
            keepOptionOrder,
            labels: labels.filter(({ group, name }) => group.trim() && name.trim()),
        });
        if (!parsed.success) return setProblem(parsed.error.issues[0]?.message ?? 'Check the question and try again.');
        setProblem('');
        save.mutate(parsed.data);
    };

    const close = () => {
        if (changed) setLeaving(true);
        else onClose();
    };

    if (leaving) {
        return (
            <Modal open onClose={() => setLeaving(false)} title="Close without saving?" description="Your changes to this question will be lost.">
                <SureButtons action="Close without saving" no="Keep editing" onYes={onClose} onNo={() => setLeaving(false)} />
            </Modal>
        );
    }

    return (
        <Modal
            open
            onClose={close}
            size="lg"
            title={question ? 'Edit question' : 'Add a question'}
            description={question?.learners ? 'Changes apply from now on. Past scores stay as they are.' : undefined}
        >
            <form
                className="space-y-5"
                onChange={() => setChanged(true)}
                onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                }}
            >
                <div>
                    <Label htmlFor="question-stem">Question</Label>
                    <Textarea id="question-stem" rows={4} value={stem} onChange={(event) => setStem(event.target.value)} />
                </div>

                <fieldset>
                    <legend className="mb-1.5 font-semibold">Options. Select the correct one.</legend>
                    <div className="space-y-2">
                        {options.map((text, index) => (
                            <div key={index} className="flex items-center gap-3">
                                <label className="flex h-12 items-center gap-2 font-semibold">
                                    <input
                                        type="radio"
                                        name="correct"
                                        className="h-5 w-5 accent-brand"
                                        aria-label={`Option ${OPTION_KEYS[index]} is correct`}
                                        checked={correct === index}
                                        onChange={() => setCorrect(index)}
                                    />
                                    <span className="w-3">{OPTION_KEYS[index]}</span>
                                </label>
                                <Input
                                    aria-label={`Option ${OPTION_KEYS[index]}`}
                                    value={text}
                                    onChange={(event) => setOptions(options.map((old, i) => (i === index ? event.target.value : old)))}
                                />
                            </div>
                        ))}
                    </div>
                    {options.length < OPTION_KEYS.length && (
                        <Button type="button" variant="ghost" size="sm" className="-ml-3 mt-1" onClick={() => setOptions([...options, ''])}>
                            Add option {OPTION_KEYS[options.length]}
                        </Button>
                    )}
                </fieldset>

                <div>
                    <Label htmlFor="question-explanation">Explanation</Label>
                    <Textarea id="question-explanation" rows={3} value={explanation} onChange={(event) => setExplanation(event.target.value)} />
                </div>

                <fieldset>
                    <legend className="mb-1.5 font-semibold">Labels</legend>
                    <div className="space-y-2">
                        {labels.map((label, index) => {
                            const update = (change: Partial<typeof label>) =>
                                setLabels(labels.map((old, i) => (i === index ? { ...old, ...change } : old)));
                            const group = groups.find(({ name }) => name.toLowerCase() === label.group.trim().toLowerCase());
                            return (
                                <div key={index} className="flex gap-2">
                                    <Input
                                        aria-label="Label group"
                                        className="w-2/5 shrink-0"
                                        list="label-groups"
                                        placeholder="Group"
                                        maxLength={60}
                                        value={label.group}
                                        onChange={(event) => update({ group: event.target.value })}
                                    />
                                    <Input
                                        aria-label={label.group || 'Label name'}
                                        list={`label-names-${index}`}
                                        placeholder="Choose or type a new one"
                                        maxLength={120}
                                        value={label.name}
                                        onChange={(event) => update({ name: event.target.value })}
                                    />
                                    <datalist id={`label-names-${index}`}>
                                        {group?.labels.map(({ id, name }) => <option key={id} value={name} />)}
                                    </datalist>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="shrink-0"
                                        aria-label={`Remove ${label.name || label.group || 'label'}`}
                                        onClick={() => {
                                            setLabels(labels.filter((_, i) => i !== index));
                                            setChanged(true);
                                        }}
                                    >
                                        <X className="h-5 w-5" />
                                    </Button>
                                </div>
                            );
                        })}
                    </div>
                    <datalist id="label-groups">
                        {groups.map(({ id, name }) => <option key={id} value={name} />)}
                    </datalist>
                    <Button type="button" variant="ghost" size="sm" className="-ml-3 mt-1" onClick={() => setLabels([...labels, { group: '', name: '' }])}>
                        Add a label
                    </Button>
                </fieldset>

                <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                        <Label htmlFor="question-difficulty">Difficulty</Label>
                        <Select id="question-difficulty" value={difficulty} onChange={(event) => setDifficulty(event.target.value as Difficulty | '')}>
                            <option value="">Not set</option>
                            {DIFFICULTIES.map((level) => (
                                <option key={level} value={level}>
                                    {DIFFICULTY_NAMES[level]}
                                </option>
                            ))}
                        </Select>
                    </div>
                    <div>
                        <Label htmlFor="question-month">Current affairs month</Label>
                        <Select id="question-month" value={magazineId} onChange={(event) => setMagazineId(event.target.value)}>
                            <option value="">None</option>
                            {magazines.data?.magazines.filter((magazine) => magazine.shared).map((magazine) => (
                                <option key={magazine.id} value={magazine.id}>
                                    {magazine.title}, {MONTH_NAMES[magazine.month - 1]} {magazine.year}
                                </option>
                            ))}
                        </Select>
                    </div>
                    <div>
                        <Label htmlFor="question-source">Source or page</Label>
                        <Input id="question-source" maxLength={200} value={sourceRef} onChange={(event) => setSourceRef(event.target.value)} />
                    </div>
                </div>

                <fieldset>
                    <legend className="mb-1.5 font-semibold">General Studies</legend>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                            <Label htmlFor="question-code">Question ID</Label>
                            <Input id="question-code" maxLength={60} value={code} onChange={(event) => setCode(event.target.value)} />
                        </div>
                        <div>
                            <Label htmlFor="question-type">Type</Label>
                            <Select
                                id="question-type"
                                value={questionType}
                                onChange={(event) => setQuestionType(event.target.value as QuestionType | '')}
                            >
                                <option value="">Not General Studies</option>
                                {QUESTION_TYPES.map((type) => (
                                    <option key={type} value={type}>
                                        {QUESTION_TYPE_NAMES[type]}
                                    </option>
                                ))}
                            </Select>
                        </div>
                        <div>
                            <Label htmlFor="question-pyq-exam">Asked in</Label>
                            <Input
                                id="question-pyq-exam"
                                maxLength={120}
                                placeholder="BPSC 70th CCE"
                                value={pyqExam}
                                onChange={(event) => setPyqExam(event.target.value)}
                            />
                        </div>
                        <div>
                            <Label htmlFor="question-pyq-year">Year</Label>
                            <Input
                                id="question-pyq-year"
                                type="number"
                                min={1950}
                                max={2100}
                                value={pyqYear}
                                onChange={(event) => setPyqYear(event.target.value)}
                            />
                        </div>
                    </div>
                    <Switch
                        checked={keepOptionOrder}
                        onChange={(on) => {
                            setKeepOptionOrder(on);
                            setChanged(true);
                        }}
                        label="Keep the options in this order, for example with “None of the above”"
                    />
                </fieldset>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
                    {problem && (
                        <p role="alert" className="w-full text-bad sm:mr-auto sm:w-auto">
                            {problem}
                        </p>
                    )}
                    <Button type="button" variant="ghost" onClick={close}>
                        Cancel
                    </Button>
                    <Button type="submit" loading={save.isPending}>
                        {question ? 'Save changes' : 'Add question'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
