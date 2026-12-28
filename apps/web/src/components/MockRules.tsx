import { CCE_PATTERN } from '@mantra/shared';
import { formatMarks, plural } from '@/lib/utils';
import { Button, Modal } from '@/components/ui';

export interface Mock {
    title: string;
    labelIds: string[];
    questions: number;
    minutes: number;
}

/** What the learner agrees to before the clock starts. */
export function MockRules({
    mock,
    starting,
    onStart,
    onClose,
}: {
    mock: Mock | null;
    starting: boolean;
    onStart: (mock: Mock) => void;
    onClose: () => void;
}) {
    if (!mock) return null;
    return (
        <Modal
            open
            onClose={onClose}
            title={mock.title}
            description={`${plural(mock.questions, 'question')} in ${plural(mock.minutes, 'minute')}`}
        >
            <dl className="divide-y divide-line-soft text-sm">
                <Rule term="Right answer" value={`+${formatMarks(CCE_PATTERN.marksPerCorrect)}`} />
                <Rule term="Wrong answer" value={`−${formatMarks(CCE_PATTERN.negativeMarks)}`} />
                <Rule term="Left blank" value={`−${formatMarks(CCE_PATTERN.blankMarks)}`} />
                <Rule term="E. Not attempted" value="0" />
            </dl>
            <p className="mt-4 text-sm leading-relaxed text-ink-muted">
                To skip a question without losing marks, choose E. The clock keeps running if you leave, and the paper
                is submitted when time is up.
            </p>
            <p className="mt-3 text-[13px] leading-relaxed text-ink-muted">
                This is the BPSC CCE prelims pattern, with the option E rule BPSC announced in May 2026. Check the
                notification for your own exam.
            </p>
            <div className="mt-6 flex justify-end gap-2">
                <Button variant="ghost" onClick={onClose}>
                    Not now
                </Button>
                <Button variant="accent" loading={starting} onClick={() => onStart(mock)}>
                    Start the clock
                </Button>
            </div>
        </Modal>
    );
}

function Rule({ term, value }: { term: string; value: string }) {
    return (
        <div className="flex justify-between gap-4 py-2.5">
            <dt className="text-ink-muted">{term}</dt>
            <dd className="num font-semibold">{value}</dd>
        </div>
    );
}
