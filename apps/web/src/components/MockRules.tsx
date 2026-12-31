import { CCE_PATTERN } from '@mantra/shared';
import { formatMarks, plural } from '@/lib/utils';
import { Button, Ledger, Modal } from '@/components/ui';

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
            <Ledger
                rows={[
                    { label: 'Right answer', value: `+${formatMarks(CCE_PATTERN.marksPerCorrect)}`, tone: 'good' },
                    { label: 'Wrong answer', value: `−${formatMarks(CCE_PATTERN.negativeMarks)}`, tone: 'bad' },
                    { label: 'Left blank', value: `−${formatMarks(CCE_PATTERN.blankMarks)}`, tone: 'bad' },
                    { label: 'E, Not attempted', value: '0' },
                ]}
            />
            <p className="mt-3 rounded-control bg-bad-soft px-3 py-2.5 text-bad">
                <b>A blank loses marks. E does not.</b> If you cannot answer a question, choose E.
            </p>
            <p className="mt-3 text-ink-muted">
                The clock keeps running if you leave. The paper is submitted when time is up.
            </p>
            <p className="mt-3 text-sm text-ink-muted">
                This is the BPSC CCE prelims pattern, with the option E rule BPSC announced in May 2026. Check the
                notification for your own exam.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
                <Button loading={starting} onClick={() => onStart(mock)}>
                    Start the clock
                </Button>
                <Button variant="secondary" onClick={onClose}>
                    Not now
                </Button>
            </div>
        </Modal>
    );
}
