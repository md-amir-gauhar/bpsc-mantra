import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Card, listClass, Page, rowClass, WithTicket } from '@/components/ui';

/*
 * What a page looks like before its words arrive. Each one is built from the same cards, rows and heights as the
 * page it stands for, so nothing jumps when the real one takes its place. Change a page and its skeleton together.
 */

function Loading({ className, children }: { className?: string; children: ReactNode }) {
    return (
        <div role="status" aria-label="Loading" className={cn('still', className)}>
            {children}
        </div>
    );
}

/** One block. Give it a size. */
function Bone({ className }: { className?: string }) {
    return <span className={cn('block shrink-0 rounded-control bg-bone', className)} />;
}

/** A line of text: as tall as the real line, with a bar for its words. `className` has the text size, `bar` the width. */
function Line({ className, bar = 'w-2/3' }: { className?: string; bar?: string }) {
    return (
        <span className={cn('block', className)}>
            <span className={cn('inline-block h-[0.7em] rounded-[4px] bg-bone', bar)} />
        </span>
    );
}

const heading = 'text-xl';

function BoneCard({ className, children }: { className?: string; children: ReactNode }) {
    return <Card className={cn('loading-light', className)}>{children}</Card>;
}

/** `rowClass`, with a name and a note. */
function Row({ icon, end, wide }: { icon?: boolean; end?: ReactNode; wide?: boolean }) {
    return (
        <div className={cn(rowClass, 'hover:bg-transparent')}>
            {icon && <Bone className="size-5 rounded-[6px]" />}
            <span className="min-w-0 flex-1">
                <Line className="leading-snug" bar={wide ? 'w-3/5' : 'w-2/5'} />
                <Line className="text-sm" bar={wide ? 'w-1/2' : 'w-3/4'} />
            </span>
            {end ?? <Bone className="size-4 rounded-[5px]" />}
        </div>
    );
}

function Rows({ count, icon, end }: { count: number; icon?: boolean; end?: ReactNode }) {
    return Array.from({ length: count }, (_, i) => <Row key={i} icon={icon} end={end} wide={i % 2 === 1} />);
}

/** `Section`: a heading, then a card. */
function Block({ rows, className, children }: { rows?: boolean; className?: string; children: ReactNode }) {
    return (
        <div className={className}>
            <Line className={cn('mb-3', heading)} bar="w-40" />
            {rows ? <div className={cn('loading-light', listClass)}>{children}</div> : <BoneCard className="p-4 lg:p-5">{children}</BoneCard>}
        </div>
    );
}

/** `Ledger` */
function Figures({ count }: { count: number }) {
    return (
        <div className="-my-2 divide-y">
            {Array.from({ length: count }, (_, i) => (
                <div key={i} className="flex min-h-12 items-center justify-between gap-4">
                    <Line className="flex-1" bar={i % 2 ? 'w-1/3' : 'w-1/2'} />
                    <Bone className="h-3 w-12 rounded-[4px]" />
                </div>
            ))}
        </div>
    );
}

/** `Tabs`, with the first part open. */
function Switcher({ parts, className }: { parts: number; className?: string }) {
    return (
        <div className={cn('grid auto-cols-fr grid-flow-col rounded-control bg-raised p-1', className)}>
            {Array.from({ length: parts }, (_, i) => (
                <span key={i} className={cn('grid h-12 place-items-center rounded-[10px]', i === 0 && 'bg-surface ring-1 ring-line')}>
                    <Bone className="h-3 w-10 rounded-[4px]" />
                </span>
            ))}
        </div>
    );
}

const Outline = ({ className }: { className?: string }) => (
    <span className={cn('grid h-14 place-items-center rounded-control bg-raised', className)}>
        <Bone className="h-3 w-1/2 max-w-24 rounded-[4px]" />
    </span>
);

/* ------------------------------------------------------------------ Home */

/** `Ticket`, without a colour until the exam is known. */
function TicketBone({ facts, button, className }: { facts?: boolean; button?: boolean; className?: string }) {
    return (
        <div className={cn('loading-light overflow-hidden rounded-card bg-raised', className)}>
            <div className="p-5">
                <Line className="text-xl" bar="w-32" />
                <Line bar="w-52" />
                <Bone className="mt-7 h-20 w-40 lg:h-[99px]" />
                {button && <Bone className="mt-6 h-14 w-full" />}
            </div>
            {facts && (
                <div className="mx-5 flex justify-between border-t-2 border-dashed pb-4 pt-3.5">
                    {[0, 1, 2].map((fact) => (
                        <span key={fact} className="w-16">
                            <Line className="text-sm" bar="w-12" />
                            <Line bar="w-16" />
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
}

export function HomeSkeleton() {
    return (
        <Page>
            <Loading className="grid-page">
                <div className="lg:col-span-5 lg:col-start-8">
                    <TicketBone facts />
                </div>
                <div className="loading-light lg:col-span-7 lg:col-start-1 lg:row-span-2 lg:row-start-1">
                    <Line className="text-2xl" bar="w-28" />
                    <Bone className="mt-3 h-2 w-full rounded-full" />
                    <div className="mb-2 mt-5 rounded-card bg-raised p-4 lg:p-6">
                        <Line className="text-xl" bar="w-1/2" />
                        <Line className="mt-1" bar="w-3/5" />
                        <Bone className="mt-4 h-14 w-full" />
                    </div>
                    <div className="divide-y">
                        {[0, 1].map((step) => (
                            <div key={step} className="flex items-center gap-3.5 py-3.5">
                                <span className="size-7 shrink-0 rounded-[9px] border-2" />
                                <span className="min-w-0 flex-1">
                                    <Line className="text-lg/snug" bar={step === 1 ? 'w-1/2' : 'w-3/5'} />
                                    <Line className="text-sm" bar={step === 1 ? 'w-3/5' : 'w-2/5'} />
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
                <div className="space-y-8 lg:col-span-5 lg:col-start-8">
                    <Block rows>
                        <Rows count={3} icon />
                    </Block>
                    <Block>
                        <Line className="leading-snug" bar="w-1/2" />
                        <Line className="text-sm" bar="w-1/4" />
                        <div className="mt-3 grid grid-cols-2 gap-2">
                            <Outline />
                            <Outline />
                        </div>
                    </Block>
                </div>
            </Loading>
        </Page>
    );
}

/* -------------------------------------------------------------- Practice */

export function PracticeSkeleton() {
    return (
        <Loading className="grid items-start gap-x-6 gap-y-8 lg:grid-cols-2">
            <BoneCard className="divide-y">
                <div className="p-4 lg:p-5">
                    <Line className="text-xl" bar="w-32" />
                    <Line className="mb-1.5 mt-3 text-sm" bar="w-28" />
                    <Switcher parts={3} />
                    <Bone className="mt-3 h-12 w-full" />
                    <Line className="mt-2 text-center text-sm" bar="w-40" />
                </div>
                <Rows count={4} icon />
            </BoneCard>
            <div className="space-y-8">
                <Block rows>
                    <Rows count={4} />
                </Block>
                <Block rows>
                    <Rows count={2} />
                </Block>
            </div>
        </Loading>
    );
}

/** A list of questions, two lines each. */
export function QuestionsSkeleton() {
    return (
        <Loading className="mt-4">
            <BoneCard className="divide-y">
                {Array.from({ length: 7 }, (_, i) => (
                    <div key={i} className="flex items-start gap-3 px-4 py-3">
                        <span className="min-w-0 flex-1">
                            <Line bar="w-11/12" />
                            <Line bar={i % 3 === 0 ? 'w-2/5' : 'w-3/5'} />
                            <Line className="mt-0.5 text-sm" bar="w-1/2" />
                        </span>
                        <Bone className="mt-1 size-4 rounded-[5px]" />
                    </div>
                ))}
            </BoneCard>
        </Loading>
    );
}

/** The search page: its box and filters too, for when it is not yet known whether the plan has them. */
export function SearchSkeleton() {
    return (
        <div className="still grid-page">
            <div className="lg:col-span-7 xl:col-span-8">
                <BoneCard className="p-4">
                    <div className="flex gap-2">
                        <span className="h-12 flex-1 rounded-control border" />
                        <Outline className="w-14 lg:hidden" />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <Line className="w-36" bar="w-full" />
                        <Bone className="h-12 w-full sm:w-40" />
                    </div>
                </BoneCard>
                <QuestionsSkeleton />
            </div>
            <BoneCard className="hidden p-4 lg:col-span-5 lg:block xl:col-span-4">
                <Fields count={3} />
                <div className="mt-6 divide-y">
                    {[0, 1, 2].map((group) => (
                        <div key={group} className="flex min-h-12 items-center">
                            <Line className="flex-1" bar={group % 2 ? 'w-1/4' : 'w-2/5'} />
                        </div>
                    ))}
                </div>
            </BoneCard>
        </div>
    );
}

export function MonthsSkeleton() {
    return (
        <Loading className="grid gap-4 lg:grid-cols-2">
            {[0, 1, 2, 3].map((month) => (
                <BoneCard key={month} className="p-4">
                    <Line className="leading-snug" bar={month % 2 ? 'w-2/5' : 'w-1/2'} />
                    <Line className="text-sm" bar="w-4/5" />
                    <div className="mt-3 grid grid-cols-2 gap-2">
                        <Outline />
                        <Outline />
                    </div>
                </BoneCard>
            ))}
        </Loading>
    );
}

/** The first page of a file, before it opens. */
export function PageSheet() {
    return (
        <div role="status" aria-label="Opening" className="absolute inset-0 overflow-hidden px-3 pt-3">
            <div className="loading-light mx-auto h-full max-w-[56rem] border bg-surface p-[9%]">
                <Bone className="h-6 w-3/5 rounded-[5px]" />
                <div className="mt-6">
                    {['w-full', 'w-11/12', 'w-full', 'w-3/4', 'w-0', 'w-full', 'w-10/12', 'w-full', 'w-1/2'].map((bar, i) => (
                        <Line key={i} className="text-lg" bar={bar} />
                    ))}
                </div>
            </div>
        </div>
    );
}

export function ReaderSkeleton() {
    return (
        <div className="flex h-dvh flex-col bg-raised">
            <div className="h-14 shrink-0 border-b bg-surface" />
            <div className="relative flex-1">
                <PageSheet />
            </div>
        </div>
    );
}

/* -------------------------------------------------------------- Revision */

export function RevisionSkeleton() {
    return (
        <Loading>
            <span className="mb-5 block h-14 rounded-control border lg:mb-6 lg:max-w-sm" />
            <WithTicket ticket={<TicketBone facts button />}>
            <BoneCard>
                <Switcher parts={3} className="rounded-b-none rounded-t-card border-b" />
                <div className="divide-y">
                    {[0, 1, 2, 3].map((topic) => (
                        <div key={topic} className="px-4 py-3">
                            <div className="flex items-start justify-between gap-3">
                                <span className="flex-1">
                                    <Line className="leading-snug" bar={topic % 2 ? 'w-1/3' : 'w-1/2'} />
                                    <Line className="text-sm" bar="w-3/4" />
                                </span>
                                <Bone className="h-6 w-20 rounded-full" />
                            </div>
                            <Bone className="mt-3 h-1.5 w-full rounded-full" />
                        </div>
                    ))}
                </div>
            </BoneCard>
            </WithTicket>
        </Loading>
    );
}

/** The days ahead, inside the card of Revision. */
export function DaysSkeleton() {
    return (
        <Loading className="loading-light divide-y rounded-b-card">
            {['w-11/12', 'w-1/2', 'w-1/4', 'w-2/3', 'w-1/3'].map((width) => (
                <div key={width} className="grid min-h-12 grid-cols-[6.5rem_1fr_3rem] items-center gap-3 px-4">
                    <Bone className="h-3 w-16 rounded-[4px]" />
                    <Bone className={cn('h-1.5 rounded-full', width)} />
                    <Bone className="ml-auto h-3 w-5 rounded-[4px]" />
                </div>
            ))}
        </Loading>
    );
}

/** The question screen, for a set or for revision. */
export function QuestionSkeleton() {
    return (
        <Loading className="flex min-h-dvh flex-col">
            <div>
                <div className="mx-auto flex h-14 max-w-[752px] items-center gap-2 px-1 md:px-4">
                    <Link to="/" aria-label="Leave" className="grid size-12 shrink-0 place-items-center rounded-control hover:bg-raised md:-ml-3">
                        <X className="size-6" />
                    </Link>
                    <Bone className="h-2 flex-1 rounded-full" />
                    <Bone className="mx-3 h-4 w-14 rounded-[4px]" />
                </div>
            </div>
            <div className="mx-auto w-full max-w-[752px] flex-1 px-4 pt-2 lg:pt-6">
                <div className="flex min-h-12 items-center">
                    <Line className="text-sm" bar="w-32" />
                </div>
                <Line className="text-stem" bar="w-full" />
                <Line className="text-stem" bar="w-3/5" />
                <div className="mt-5 space-y-2.5">
                    {['w-1/2', 'w-2/3', 'w-2/5', 'w-3/5'].map((bar) => (
                        <div key={bar} className="loading-light flex min-h-15 items-center gap-3.5 rounded-control border bg-surface pl-3 pr-4">
                            <Bone className="size-8 rounded-[10px]" />
                            <Line className="flex-1" bar={bar} />
                        </div>
                    ))}
                </div>
            </div>
            <div className="border-t">
                <div className="mx-auto flex max-w-[752px] gap-2 px-4 py-2.5">
                    <Bone className="size-12" />
                    <Bone className="h-14 flex-1 shrink" />
                </div>
            </div>
        </Loading>
    );
}

/* ----------------------------------------------------------------- Mocks */

export function MocksSkeleton() {
    return (
        <Loading>
            <WithTicket ticket={<TicketBone facts button />}>
                <Block rows>
                    <Rows count={2} />
                </Block>
                <Block rows>
                    <Rows count={2} />
                </Block>
            </WithTicket>
        </Loading>
    );
}

/** The full-length test, and the subjects. */
export function GsSkeleton() {
    return (
        <Loading>
            <WithTicket ticket={<TicketBone facts button />}>
                <Block rows>
                    <Rows count={6} />
                </Block>
            </WithTicket>
        </Loading>
    );
}

export function GsPerformanceSkeleton() {
    return (
        <Loading>
            <WithTicket ticket={<TicketBone facts />}>
                <Block>
                    <Line bar="w-11/12" />
                    <Line className="mb-4" bar="w-3/5" />
                    <Switcher parts={2} className="mb-5" />
                    <Bars count={4} />
                </Block>
                <Block rows>
                    <Rows count={3} />
                </Block>
            </WithTicket>
        </Loading>
    );
}

/** One step of setting up a test. */
export function TestSetupSkeleton() {
    return (
        <Loading className="max-w-2xl">
            <Line className="mb-2" bar="w-24" />
            <Bone className="h-2 w-full rounded-full" />
            <Line className="mb-3 mt-5 text-xl" bar="w-28" />
            <BoneCard className="rounded-none border-0 bg-transparent sm:rounded-card sm:border sm:bg-surface sm:p-4 lg:p-6">
                <Line className="mb-1.5" bar="w-24" />
                <Switcher parts={4} />
                <Fields count={1} />
                <Line className="mt-5" bar="w-44" />
                <Bone className="mt-5 h-14 w-full" />
            </BoneCard>
        </Loading>
    );
}

/** Results and saved papers. */
/** Where the plans on sale will be: the switch, then a card for each. */
export function PlansSkeleton() {
    return (
        <Loading>
            <Bone className="h-[66px] max-w-[560px]" />
            <div className="mt-5 grid gap-4 lg:mt-7 lg:grid-cols-3 lg:gap-5">
                {[0, 1, 2].map((i) => (
                    <BoneCard key={i} className="p-5 xl:p-6">
                        <Line className={heading} bar="w-1/2" />
                        <Line className="mt-3 text-figure" bar="w-2/5" />
                        <Line bar="w-4/5" />
                        <Line className="mt-2" />
                        <Line className="mt-2" bar="w-4/5" />
                        <div className="mb-6 mt-5 space-y-2.5">
                            <Line bar="w-5/6" />
                            <Line bar="w-3/5" />
                            <Line bar="w-3/4" />
                            <Line bar="w-2/3" />
                        </div>
                        <Bone className="h-14 w-full" />
                    </BoneCard>
                ))}
            </div>
        </Loading>
    );
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
    return (
        <Loading>
            <Block rows>
                <Rows count={rows} />
            </Block>
        </Loading>
    );
}

export function TestSkeleton() {
    return (
        <Loading className="grid-page">
            <BoneCard className="p-4 lg:col-span-7 lg:p-6">
                <Line className="mb-3 text-xl" bar="w-3/5" />
                <Picks count={2} />
                <Bone className="mt-4 h-12 w-full" />
            </BoneCard>
            <Block className="lg:col-span-5">
                <Figures count={6} />
            </Block>
        </Loading>
    );
}

/** `Choices` */
function Picks({ count, notes = true }: { count: number; notes?: boolean }) {
    return (
        <div className="space-y-2">
            {Array.from({ length: count }, (_, i) => (
                <div key={i} className="flex min-h-16 items-center gap-3 rounded-control border px-4 py-2">
                    <span className="size-5 shrink-0 rounded-full border-2 border-line" />
                    <span className="flex-1">
                        <Line className="leading-snug" bar={i % 2 ? 'w-2/5' : 'w-1/2'} />
                        {notes && <Line className="text-sm" bar="w-4/5" />}
                    </span>
                </div>
            ))}
        </div>
    );
}

export function ReportSkeleton() {
    return (
        <Loading className="space-y-8">
            <div className="grid-page">
                <TicketBone facts className="lg:col-span-5" />
                <div className="lg:col-span-7">
                    <Line className={heading} bar="w-32" />
                    <Line className="mt-1" bar="w-4/5" />
                    <Bone className="mt-4 h-14 w-full lg:max-w-sm" />
                    <Bone className="mt-2 h-14 w-full lg:max-w-sm" />
                </div>
            </div>
            <div className="grid gap-x-6 gap-y-8 lg:grid-cols-2">
                <Block>
                    <Bars count={3} />
                </Block>
                <Block>
                    <Figures count={4} />
                </Block>
            </div>
        </Loading>
    );
}

/* -------------------------------------------------------------- Progress */

function Bars({ count }: { count: number }) {
    return (
        <div className="space-y-4">
            {Array.from({ length: count }, (_, i) => (
                <div key={i}>
                    <div className="flex justify-between gap-3">
                        <Line className="flex-1" bar={i % 2 ? 'w-1/3' : 'w-1/2'} />
                        <Bone className="mt-1.5 h-3 w-10 rounded-[4px]" />
                    </div>
                    <Bone className="mt-1 h-1.5 w-full rounded-full" />
                </div>
            ))}
        </div>
    );
}

function PanelBones({ className, children }: { className?: string; children: ReactNode }) {
    return (
        <BoneCard className={cn('p-4 lg:p-6', className)}>
            <Line className={heading} bar="w-32" />
            <Line className="mt-0.5" bar="w-3/5" />
            <div className="mt-4">{children}</div>
        </BoneCard>
    );
}

/** The lines a chart is drawn on. */
export function ChartSkeleton({ bars }: { bars?: boolean }) {
    return (
        <div className="relative flex h-52 flex-col justify-between py-2 pl-10">
            {[0, 1, 2, 3, 4].map((line) => (
                <span key={line} className="relative border-t">
                    <Bone className="absolute -left-10 -top-1.5 h-3 w-7 rounded-[4px]" />
                </span>
            ))}
            {bars && (
                <span className="absolute inset-x-0 bottom-2 left-12 flex items-end gap-3">
                    {['h-36', 'h-8', 'h-4', 'h-12', 'h-6', 'h-3', 'h-8'].map((height, i) => (
                        <Bone key={i} className={cn('w-5 rounded-b-none rounded-t-[4px]', height)} />
                    ))}
                </span>
            )}
        </div>
    );
}

export function ProgressSkeleton() {
    return (
        <Loading className="space-y-8">
            <WithTicket ticket={<TicketBone facts />}>
                <PanelBones>
                    <ChartSkeleton />
                </PanelBones>
            </WithTicket>
            <PanelBones>
                <Switcher parts={2} className="mb-5" />
                <Bars count={4} />
            </PanelBones>
            <div className="grid grid-cols-1 items-start gap-x-6 gap-y-8 lg:grid-cols-2">
                <PanelBones>
                    <div className="flex justify-between">
                        {Array.from({ length: 7 }, (_, day) => (
                            <span key={day} className="grid justify-items-center gap-1">
                                <span className="size-8 rounded-full border-2 border-line" />
                                <Bone className="h-2.5 w-6 rounded-[4px]" />
                            </span>
                        ))}
                    </div>
                    <div className="mt-5 grid grid-flow-col grid-rows-7 justify-start gap-1 overflow-hidden border-t pt-5">
                        {Array.from({ length: 140 }, (_, day) => (
                            <Bone key={day} className="size-2.5 rounded-[2px]" />
                        ))}
                    </div>
                    <div className="mt-6">
                        <Figures count={4} />
                    </div>
                </PanelBones>
                <PanelBones>
                    <ChartSkeleton bars />
                </PanelBones>
            </div>
        </Loading>
    );
}

/** One panel of Progress that comes later than the rest. `inside` when the panel is already drawn. */
export function PanelSkeleton({ inside }: { inside?: boolean }) {
    return inside ? (
        <Loading className="loading-light">
            <Switcher parts={2} className="mb-5" />
            <Bars count={4} />
        </Loading>
    ) : (
        <Loading>
            <PanelBones>
                <ChartSkeleton bars />
            </PanelBones>
        </Loading>
    );
}

/* --------------------------------------------------------------- Account */

function Fields({ count }: { count: number }) {
    return Array.from({ length: count }, (_, i) => (
        <div key={i} className="mt-4">
            <Line className="mb-1.5" bar={i % 2 ? 'w-24' : 'w-36'} />
            <span className="block h-12 rounded-control border" />
        </div>
    ));
}

export function PreparationSkeleton() {
    return (
        <Loading>
            <BoneCard className="p-4 lg:p-5">
                <Line className="text-xl" bar="w-40" />
                <Fields count={5} />
                <Bone className="mt-4 h-12 w-full" />
            </BoneCard>
        </Loading>
    );
}

/** The plan and the reminders beside it. */
export function AccountSkeleton() {
    return (
        <>
            <Block rows>
                <Row wide />
            </Block>
            <Block rows>
                <Row end={<Bone className="h-7 w-12 rounded-full" />} />
                <Row wide end={<Bone className="h-7 w-12 rounded-full" />} />
            </Block>
        </>
    );
}

export function SetupSkeleton() {
    return (
        <Loading className="space-y-9">
            <div>
                <Line className={cn('mb-3', heading)} bar="w-3/4" />
                <div className="grid grid-cols-2 gap-2.5">
                    {[0, 1, 2, 3, 4].map((exam) => (
                        <div key={exam} className="loading-light flex min-h-28 flex-col justify-between rounded-card bg-raised p-4 last:col-span-2 last:min-h-24">
                            <Line className="text-xl/tight" bar="w-3/4" />
                            <Line className="text-sm" bar="w-full" />
                        </div>
                    ))}
                </div>
            </div>
            <div>
                <Line className={heading} bar="w-28" />
                <Line className="mb-2" bar="w-4/5" />
                <span className="block h-14 rounded-control border" />
            </div>
        </Loading>
    );
}

/* ----------------------------------------------------------------- Admin */

/** `Overview`: names and figures in two cards. */
export function OverviewSkeleton() {
    return (
        <Loading className="space-y-8">
            {['w-16', 'w-28'].map((title) => (
                <div key={title}>
                    <Line className={cn('mb-3', heading)} bar={title} />
                    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-6">
                        {[0, 1, 2, 3].map((figure) => (
                            <div key={figure} className="loading-light rounded-card bg-raised p-4 lg:p-5">
                                <Line bar="w-20" />
                                <Bone className="mt-6 h-[42px] w-16 lg:h-14" />
                            </div>
                        ))}
                    </div>
                </div>
            ))}
        </Loading>
    );
}

/** The admin area itself, before its tabs are known. */
export function AdminSkeleton() {
    return (
        <Page
            tabs={
                <div className="flex h-24 items-center gap-6">
                    {['w-20', 'w-12', 'w-12', 'w-20'].map((width, i) => (
                        <span key={i} className={cn('mb-12 h-4 rounded-[4px] bg-bone', width)} />
                    ))}
                </div>
            }
        >
            <TableSkeleton rows={4} />
        </Page>
    );
}

/** A list with columns and buttons at the end. `picks` when each row has a box to tick. */
export function TableSkeleton({ rows = 6, picks }: { rows?: number; picks?: boolean }) {
    return (
        <Loading>
            <BoneCard className="divide-y">
                {Array.from({ length: rows }, (_, i) => (
                    <div key={i} className="flex items-start gap-3 px-4 py-3">
                        {picks && <Bone className="mt-0.5 size-5 rounded-[5px]" />}
                        <span className="min-w-0 flex-1">
                            <Line className="leading-snug" bar={i % 2 ? 'w-3/5' : 'w-2/5'} />
                            <Line className="text-sm" bar={i % 2 ? 'w-1/3' : 'w-1/2'} />
                        </span>
                        <Bone className="mt-1.5 hidden h-3 w-40 rounded-[4px] lg:block" />
                        <Bone className="ml-6 mt-1.5 h-3 w-12 rounded-[4px]" />
                    </div>
                ))}
            </BoneCard>
        </Loading>
    );
}

/** Groups of labels, three to a line on a wide screen. */
export function LabelsSkeleton() {
    return (
        <Loading className="space-y-6">
            {[3, 6].map((count, i) => (
                <div key={count}>
                    <span className="flex min-h-12 items-center">
                        <span className={cn('h-4 w-32 rounded-[4px]', i === 0 ? 'bg-bone' : 'bg-bone')} />
                    </span>
                    <BoneCard className="grid sm:grid-cols-2 lg:grid-cols-3">
                        {Array.from({ length: count }, (_, item) => (
                            <span key={item} className="-mb-px flex min-h-12 items-center justify-between border-b px-4">
                                <Line className="flex-1" bar="w-1/2" />
                                <Bone className="h-3 w-6 rounded-[4px]" />
                            </span>
                        ))}
                    </BoneCard>
                </div>
            ))}
        </Loading>
    );
}
