import { useEffect } from 'react';
import { CCE_PATTERN, type ExamId } from '@mantra/shared';
import { useMe } from '@/lib/useMe';

/** What is printed on each exam's card. Its colour is one line in index.css, under the same id. */
export const EXAM_CARDS: Record<ExamId, { code: string; name?: string; paper?: { questions: number; time: string } }> = {
    bpsc_cce: {
        code: 'BPSC CCE',
        name: 'Combined Competitive Exam, prelims',
        paper: { questions: CCE_PATTERN.questions, time: `${CCE_PATTERN.durationMinutes / 60} hours` },
    },
    bpsc_tre: { code: 'BPSC TRE', name: 'Teacher Recruitment Exam' },
    bssc: { code: 'BSSC', name: 'Graduate or Inter Level' },
    bihar_police: { code: 'Bihar Police' },
    other: { code: 'Your exam' },
};

/** The whole app takes the colour of the exam the learner chose. */
export function useExamColour() {
    const exam = useMe().data?.user.targetExam;
    useEffect(() => {
        const root = document.documentElement;
        if (exam) root.dataset.exam = exam;
        return () => void delete root.dataset.exam;
    }, [exam]);
}
