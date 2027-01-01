import { useLayoutEffect, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { OWNER } from '@/lib/owner';
import { cn } from '@/lib/utils';
import { POLICY_PAGES, SITE_WIDTH, SiteFooter, SiteHeader } from '@/components/Site';
import { inlineLinkClass, linkClass } from '@/components/ui';

/** Change it with the words of any page below. */
const UPDATED = '1 January 2027';

/** `short` is the whole page in a few lines, for someone who reads nothing else. */
function Policy({ title, short, children }: { title: string; short: ReactNode; children: ReactNode }) {
    const { pathname } = useLocation();
    // The braces matter: in newer browsers scrollTo returns a promise, which React would take for a clean-up.
    useLayoutEffect(() => {
        window.scrollTo(0, 0);
    }, [pathname]);
    return (
        <>
            <SiteHeader />
            <main className={cn(SITE_WIDTH, 'grid-page gap-y-8 pb-16 pt-4 lg:pb-28 lg:pt-12')}>
                <div className="lg:col-span-8">
                    <h1 className="text-2xl font-bold">{title}</h1>
                    <div className="mt-4 max-w-[60ch] space-y-3 text-stem">{short}</div>
                    <div className="mt-8 divide-y border-t">{children}</div>
                    <p className="border-t pt-4 text-sm text-ink-muted">Last changed on {UPDATED}.</p>
                </div>
                <nav aria-label="Help and rules" className="hidden lg:col-span-3 lg:col-start-10 lg:block">
                    <ul className="sticky top-24">
                        {POLICY_PAGES.map(({ to, name }) => (
                            <li key={to}>
                                <Link
                                    to={to}
                                    aria-current={to === pathname ? 'page' : undefined}
                                    className="flex min-h-12 items-center rounded-control px-4 font-semibold text-ink-muted hover:bg-raised aria-[current]:bg-raised aria-[current]:text-ink"
                                >
                                    {name}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </nav>
            </main>
            <SiteFooter />
        </>
    );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
    <section className="space-y-3 py-6 [&>*]:max-w-[65ch]">
        <h2 className="text-lg/snug font-semibold">{title}</h2>
        {children}
    </section>
);

const List = ({ of }: { of: ReactNode[] }) => (
    <ul className="list-disc space-y-2 pl-5 marker:text-ink-muted">
        {of.map((line, i) => (
            <li key={i}>{line}</li>
        ))}
    </ul>
);

const To = ({ page, children }: { page: string; children: ReactNode }) => (
    <Link to={page} className={inlineLinkClass}>
        {children}
    </Link>
);

const RunBy = () => OWNER.name && <p>Mantra is run by {OWNER.name}.</p>;

export function ContactPage() {
    const { name, email, phone, address } = OWNER;
    const ways = [
        email && { label: 'Email', value: <a href={`mailto:${email}`} className={linkClass}>{email}</a> },
        phone && { label: 'Phone', value: <a href={`tel:${phone.replace(/\s/g, '')}`} className={linkClass}>{phone}</a> },
        address && { label: 'Address', value: address },
        name && { label: 'Run by', value: name },
    ].filter((way) => !!way);
    const reachable = !!(email || phone);

    return (
        <Policy
            title="Contact"
            short={
                reachable ? (
                    <p>Questions about your account, a payment or a wrong answer all come to the same place.</p>
                ) : (
                    <p>Our email and phone number are not here yet. They will be on this page before any plan goes on sale.</p>
                )
            }
        >
            {ways.length > 0 && (
                <dl className="divide-y">
                    {ways.map(({ label, value }) => (
                        <div key={label} className="py-3 sm:flex sm:items-baseline sm:gap-6">
                            <dt className="w-28 shrink-0 text-ink-muted">{label}</dt>
                            <dd className="whitespace-pre-line font-semibold [overflow-wrap:anywhere]">{value}</dd>
                        </div>
                    ))}
                </dl>
            )}
            <Part title="What to write">
                <List
                    of={[
                        'About a payment: the email you sign in with, the day you paid and the amount. Never send a card number, a PIN or an OTP. We do not need them and will not ask.',
                        'About a question that looks wrong: its first few words, and what you think the right answer is.',
                        'To have your account deleted: write from the email you sign in with, and say so.',
                    ]}
                />
            </Part>
            <Part title="If money left your account and your plan did not start">
                <p>
                    Do not pay again. Your plan starts as soon as Razorpay confirms the payment, and your Plans page shows how it stands. If it does not go through, your
                    bank returns the money.
                </p>
            </Part>
            {reachable && (
                <Part title="Complaints">
                    <p>
                        Use the same {email ? 'email' : 'number'}{name && `, for the attention of ${name}, who handles complaints`}. We tell you within 48 hours that we have your complaint, and settle it
                        within one month.
                    </p>
                </Part>
            )}
        </Policy>
    );
}

export function TermsPage() {
    return (
        <Policy
            title="Terms"
            short={
                <>
                    <p>Use Mantra for your own preparation. Pay once for the time you want. Do not copy or sell what is in it.</p>
                    <p>Mantra helps you prepare. It does not promise a rank or a selection.</p>
                </>
            }
        >
            <Part title="What Mantra is">
                <RunBy />
                <p>
                    Mantra is an independent preparation app. It is not connected with any government, commission or exam board. By using it you accept these terms, and the{' '}
                    <To page="/privacy">privacy page</To> says what we do with your details.
                </p>
                <p>We check what we publish, but a question or an answer can still be wrong. For dates, rules and results, go by the official notice.</p>
            </Part>
            <Part title="Your account">
                <List
                    of={[
                        'You sign in with your Google account, and that creates your Mantra account.',
                        'It is for one person. Do not share it or sell it.',
                        'If you are under 18, ask a parent or guardian before you use Mantra, and let them make any payment.',
                    ]}
                />
            </Part>
            <Part title="Free use and plans">
                <List
                    of={[
                        <>
                            Part of Mantra is free, within daily limits. The <To page="/plans">Plans page</To> shows what is free, what each plan opens and what it costs today.
                        </>,
                        'A plan starts when Razorpay confirms your payment and lasts for the time you bought. Your Plans page shows your last day.',
                        'You pay once. A plan does not renew by itself.',
                        'Prices and free limits can change. A change does not shorten a plan you have already bought.',
                        <>
                            Plans are not refunded if you change your mind. The <To page="/refunds">refunds page</To> says when money is returned.
                        </>,
                    ]}
                />
            </Part>
            <Part title="What is not allowed">
                <List
                    of={[
                        'Copying, publishing or selling the questions, solutions or magazines.',
                        'Collecting them with a program, or trying to get past the limits of your plan.',
                        'Doing anything that breaks Mantra or slows it down for others.',
                    ]}
                />
                <p>We can block an account that does this.</p>
            </Part>
            <Part title="If something goes wrong">
                <p>
                    We try to keep Mantra open at all times, but it may stop for repairs or because of a fault. Nothing on this page takes away a right that the law gives you
                    as a customer.
                </p>
            </Part>
            <Part title="Changes, and the law">
                <p>If these terms change, the new ones are on this page with the day they changed. They follow the law of India.</p>
                <p>
                    For a question or a complaint, see <To page="/contact">Contact</To>.
                </p>
            </Part>
        </Policy>
    );
}

export function PrivacyPage() {
    return (
        <Policy
            title="Privacy"
            short={
                <>
                    <p>We keep your name, your email and your practice, so that Mantra can plan your revision.</p>
                    <p>There are no advertisements and no tracking tools, and we do not sell your details.</p>
                </>
            }
        >
            <Part title="What we keep">
                <RunBy />
                <List
                    of={[
                        'From Google when you sign in: your name, email address and profile picture. We never see your Google password.',
                        'What you choose: your exam, its date, your daily target and your reminder times.',
                        'What you do here: your answers, the time they took, your results, bookmarks, notes, revision, and how far you have read.',
                        'If you buy a plan: which plan, the amount, the day, and the reference numbers of the payment. We never see your card, UPI or bank details.',
                        'If you turn on reminders: the address your browser gives us for sending them, and which browser it is.',
                    ]}
                />
            </Part>
            <Part title="What we use it for">
                <p>To sign you in, show your progress, choose what to revise, send the reminders you turned on, and give you the plan you paid for. Nothing else.</p>
            </Part>
            <Part title="Who can see it">
                <p>
                    Other learners cannot see your answers or progress. The people who run Mantra can see your name, email, plan, payments and when you last used the app, to
                    help you and to keep it working.
                </p>
                <p>These companies handle it for us, each for its own part:</p>
                <List
                    of={[
                        'Google, for signing in.',
                        'Vercel and Neon, which run the app and keep its data, on computers in Singapore. Like any web server, they also note the internet address a visit comes from.',
                        'Razorpay, if you pay. It gets your name, your email and the amount, and what you type in its window.',
                        'The maker of your browser, such as Google, Apple or Mozilla, which delivers reminders.',
                    ]}
                />
                <p>We give details to anyone else only if the law makes us.</p>
            </Part>
            <Part title="What stays on your phone or computer">
                <p>
                    Your browser keeps you signed in, and remembers your choice of light or dark and the answers of a test that are not sent yet. We set no advertising cookies.
                </p>
            </Part>
            <Part title="How long, and your choices">
                <List
                    of={[
                        'We keep your account and progress until you ask us to delete them.',
                        <>
                            You can ask for a copy of your details, or to have them corrected or deleted. Write to us from your sign-in email. See <To page="/contact">Contact</To>.
                        </>,
                        'Deleting your account removes your answers and progress for good. We keep the record of a payment for as long as tax law asks.',
                        'You can turn reminders off in Profile at any time.',
                    ]}
                />
            </Part>
            <Part title="If you are under 18">
                <p>Ask a parent or guardian before you use Mantra. They can ask us to show or delete your details.</p>
            </Part>
            <Part title="Changes">
                <p>If this page changes, the new words are here with the day they changed.</p>
            </Part>
        </Policy>
    );
}

export function RefundsPage() {
    return (
        <Policy
            title="Refunds"
            short={
                <>
                    <p>Plans are not refunded if you change your mind. Try the free part first, and start with 1 month if you are not sure.</p>
                    <p>If we took money by mistake, we return it.</p>
                </>
            }
        >
            <Part title="When there is no refund">
                <List
                    of={[
                        'You no longer want the plan, or did not use it.',
                        'You stop before its last day. It stays open until then.',
                        'You chose a different plan or length from the one you meant. The name and price are on the button, so check them before you pay.',
                    ]}
                />
            </Part>
            <Part title="When we return your money">
                <List
                    of={[
                        'You were charged twice for the same plan.',
                        'You paid, and your plan did not start.',
                        'The plan does not give you what this site said it would.',
                        'Any other case where the law gives you a refund.',
                    ]}
                />
            </Part>
            <Part title="How to ask">
                <p>
                    Write to us with the email you sign in with, the day you paid and the amount. See <To page="/contact">Contact</To>. The money goes back to the card, UPI or
                    account it came from. Your bank decides how many days it takes to show. A plan that is refunded in full ends.
                </p>
            </Part>
            <Part title="Cancelling">
                <p>There is nothing to cancel. You pay once, a plan does not renew by itself, and nothing is charged later.</p>
            </Part>
            <Part title="If a payment did not finish">
                <p>
                    Do not pay again. Your plan starts as soon as Razorpay confirms the payment. If it does not go through, your bank returns the money without you asking us.
                </p>
            </Part>
        </Policy>
    );
}
