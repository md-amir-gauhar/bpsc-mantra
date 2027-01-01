import type { LabelGroupNode } from '@/lib/types';

const labelsOf = (groups: LabelGroupNode[], name: string) =>
    groups.filter((group) => group.readOnly && group.name.toLowerCase() === name).flatMap(({ labels }) => labels);

/** The shared subjects, each with its sub-sections. */
export function subjectsIn(groups: LabelGroupNode[]) {
    const topics = labelsOf(groups, 'topic');
    return labelsOf(groups, 'subject').map((subject) => ({
        ...subject,
        sections: topics.filter(({ parentId }) => parentId === subject.id),
    }));
}
