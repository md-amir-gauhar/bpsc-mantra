import { useLayoutEffect } from 'react';
import { useNavigationType } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { isPaidOn, planDays, PRODUCT_NAMES, PRODUCTS, type PlanProduct } from '@mantra/shared';
import { api } from '@/lib/api';
import type { Me } from '@/lib/types';
import { cn, dayName } from '@/lib/utils';
import { usePlansOnSale } from '@/lib/useBuyPlan';
import { useMe } from '@/lib/useMe';
import { BuyPlans, MyPayments, PlansToSee } from '@/components/BuyPlans';
import { PlanCards } from '@/components/PlanCards';
import { Options, Reason, Stem } from '@/components/Question';
import { Answers, SITE_WIDTH, SiteFooter, SiteHeader } from '@/components/Site';
import { BackLink, Card, Page } from '@/components/ui';
import { SAMPLE } from '@/pages/LandingPage';

const HEADLINE = 'Revise daily. Remember more on exam day.';

/** What the plans cost and open. `visitor` has not signed in, and reads it without the rest of the app around it. */
export function PlansPage({ visitor }: { visitor?: boolean }) {
    return visitor ? <ForVisitor /> : <ForLearner />;
}

function ForLearner() {
    const user = useMe().data?.user;
    const onSale = usePlansOnSale();
    return (
        <Page back={<BackLink to="/profile">Profile</BackLink>} title={HEADLINE} note={user && planStatus(user, onSale)} className="space-y-6">
            {user && <BuyPlans user={user} />}
            <MyPayments />
            <About />
        </Page>
    );
}

function ForVisitor() {
    const { data } = useQuery({ queryKey: ['plans'], queryFn: api.plans });
    const arrived = useNavigationType();
    // From a link far down the start page. Going back keeps the browser's own place.
    useLayoutEffect(() => {
        if (arrived === 'PUSH') window.scrollTo(0, 0);
    }, []);
    return (
        <>
            <SiteHeader />
            <main className={cn(SITE_WIDTH, 'pb-16 pt-4 lg:pb-28 lg:pt-12')}>
                <h1 className="text-2xl font-bold">{HEADLINE}</h1>
                <p className="mt-1 min-h-6 text-ink-muted">
                    {data && (data.earlyAccess ? 'The app is in early access: everything is open to everyone, free of charge.' : 'Start free. Pay once, for the time you want.')}
                </p>
                <div className="mt-5 lg:mt-8">
                    <PlansToSee />
                </div>
                <About />
            </main>
            <SiteFooter />
        </>
    );
}

const ROW = 'grid-page gap-y-4 pt-10 lg:pt-16';

/** The same for everyone: how a solution looks, what is free, and what people ask. */
function About() {
    return (
        <>
            <section className={ROW}>
                <div className="lg:col-span-4">
                    <h2 className="text-xl font-bold">See how a solution looks</h2>
                    <p className="mt-2 max-w-[56ch] text-ink-muted">
                        In practice the right answer shows as soon as you choose, with the reason when the question has one. In a timed test you see it after you submit.
                    </p>
                </div>
                <Card className="p-4 lg:col-span-8 lg:p-6">
                    <p className="mb-2 text-sm text-ink-muted">A sample question with its solution</p>
                    <Stem as="div">{SAMPLE.stem}</Stem>
                    <Options options={SAMPLE.options} selected={null} correctKey={SAMPLE.correctKey} />
                    <Reason question={SAMPLE} />
                </Card>
            </section>
            <section className={ROW}>
                <div className="lg:col-span-4">
                    <h2 className="text-xl font-bold">Free and paid</h2>
                    <p className="mt-2 max-w-[56ch] text-ink-muted">
                        Daily limits reset at midnight. What is free once is yours to choose. Your answers, progress and past results stay yours on every plan.
                    </p>
                </div>
                <div className="lg:col-span-8">
                    <PlanCards />
                </div>
            </section>
            <section className={ROW}>
                <h2 className="text-xl font-bold lg:col-span-4">Before you buy</h2>
                <div className="lg:col-span-8">
                    <Answers of={QUESTIONS} />
                </div>
            </section>
        </>
    );
}

const QUESTIONS = [
    {
        q: 'How long does a plan last?',
        a: `The day you pay, and then ${planDays(1)} days for 1 month, ${planDays(3)} for 3 months or ${planDays(12)} for 1 year. After you buy, this page shows your last day. If you buy again early, the new time is added to the end.`,
    },
    {
        q: 'What happens when it ends?',
        a: 'You are back on the free questions, and nothing is charged. Your answers, progress and past results stay.',
    },
    {
        q: 'Can I add the other one later?',
        a: 'Yes, at any time. Current Affairs and General Studies each have their own last day. If you buy Both while one of them is running, its full time is added to each. The price is the same as for a new learner.',
    },
    {
        q: 'Which language are the questions in?',
        a: 'The one each question was written in, English or Hindi. Questions are not translated. The buttons and menus are in English.',
    },
    {
        q: 'How do I pay?',
        a: "In Razorpay's window, which lists the ways you can pay. Mantra never sees your card or bank details. You pay once, and nothing is charged by itself later.",
    },
    {
        q: 'Can I get a refund?',
        a: 'Not if you change your mind, so try the free part first. If you are charged twice, or you pay and your plan does not start, we return that money.',
    },
    {
        q: 'What if money leaves my account and my plan does not start?',
        a: 'Do not pay again. Your plan starts as soon as Razorpay confirms the payment. If it does not go through, your bank returns the money.',
    },
];

/** `onSale` is undefined while that is not known. */
export function planStatus(user: Me, onSale: boolean | undefined): string {
    if (user.earlyAccess) return 'Early access: everything is open to everyone, free of charge.';
    if (user.plan === 'pro') return 'You have everything, with no end date.';
    if (user.isAdmin) return 'Admins have everything.';

    const { current_affairs: ca, general_studies: gs } = user.until;
    const until = (product: PlanProduct, day: string) => `${PRODUCT_NAMES[product]} until the end of ${dayName(day)}`;
    if (isPaidOn(ca) && ca === gs) return `You have ${PRODUCT_NAMES.current_affairs} and ${until('general_studies', ca!)}.`;
    const running = PRODUCTS.filter((product) => isPaidOn(user.until[product])).map((product) => until(product, user.until[product]!));
    if (running.length) return `You have ${running.join(', and ')}.`;

    const ended = PRODUCTS.map((product) => user.until[product]).filter((day) => day !== null).sort().at(-1);
    const now = ended ? `Your plan ended on ${dayName(ended)}. You are on Free.` : 'You are on Free.';
    return onSale === false ? `${now} Plans cannot be bought in the app yet. An admin can give you access.` : now;
}
