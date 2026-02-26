import Head from 'next/head';
import { twMergeCustom } from 'utils/twMerge';

/**
 * Minimal, self-contained error page component.
 * No context providers, no translations, no layouts - just basic rendering.
 * This ensures the error page can ALWAYS render, even when the app is completely broken.
 *
 * Uses Tailwind classes (compiled at build time, always available).
 */

type MinimalErrorContentProps = {
    statusCode: number;
    err?: string;
    showDebugInfo?: boolean;
};

const formatErrorForDisplay = (err: string): string => {
    try {
        const parsed = JSON.parse(err);
        return JSON.stringify(parsed, null, 2);
    } catch {
        return err;
    }
};

export const MinimalErrorContent: FC<MinimalErrorContentProps> = ({ statusCode, err, showDebugInfo }) => {
    const is404 = statusCode === 404;
    const formattedError = err ? formatErrorForDisplay(err) : undefined;

    return (
        <>
            <Head>
                <title>{is404 ? 'Page Not Found' : 'Server Error'}</title>
            </Head>

            {/* Page shell — two-tone brand glow on white, plus subtle dot grid */}
            <div
                className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background-default"
                style={{
                    backgroundImage:
                        'radial-gradient(ellipse 70% 50% at 15% 100%, rgba(0,154,255,0.07) 0%, transparent 60%),' +
                        'radial-gradient(ellipse 70% 50% at 85% 0%,  rgba(1,190,176,0.07) 0%, transparent 60%)',
                }}
            >
                {/* Dot grid */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                        backgroundImage: 'radial-gradient(circle, #e1e6ef 1px, transparent 1px)',
                        backgroundSize: '28px 28px',
                    }}
                />

                {/* Centred card */}
                <div className="relative z-10 w-full max-w-md px-8 py-16 text-center">

                    {/* Status code — brand-gradient fill */}
                    <div
                        className="font-secondary mb-3 select-none font-black leading-none tracking-tighter"
                        style={{
                            fontSize: 'clamp(96px, 18vw, 168px)',
                            background: 'linear-gradient(135deg, #009aff 0%, #01beb0 100%)',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            backgroundClip: 'text',
                            animation: 'animateIn 0.5s ease both',
                        }}
                    >
                        {statusCode}
                    </div>

                    {/* Gradient rule */}
                    <div
                        aria-hidden="true"
                        className="mx-auto mb-8 h-0.5 w-12 rounded-full"
                        style={{
                            background: 'linear-gradient(90deg, #009aff, #01beb0)',
                            animation: 'animateIn 0.5s ease 0.1s both',
                        }}
                    />

                    {/* Heading */}
                    <h1
                        className="font-secondary mb-3 text-2xl font-semibold text-text-default lg:text-3xl"
                        style={{ animation: 'animateIn 0.5s ease 0.2s both' }}
                    >
                        {is404 ? 'Page Not Found' : 'Something Went Wrong'}
                    </h1>

                    {/* Sub-copy */}
                    <p
                        className="mb-10 text-sm leading-relaxed text-text-less lg:text-base"
                        style={{ animation: 'animateIn 0.5s ease 0.3s both' }}
                    >
                        {is404
                            ? "We couldn't find the page you're looking for."
                            : 'An unexpected error occurred on our end. Please try again later or contact our support team.'}
                    </p>

                    {/* CTA button */}
                    <div style={{ animation: 'animateIn 0.5s ease 0.4s both' }}>
                        <a
                            href="/"
                            className={twMergeCustom(
                                'inline-flex items-center gap-2 rounded-button px-8 py-3',
                                'bg-background-accent text-text-inverted',
                                'hover:bg-background-accent-more',
                                'text-sm font-medium transition-colors duration-200',
                            )}
                        >
                            <svg
                                aria-hidden="true"
                                fill="none"
                                height="14"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2.5"
                                viewBox="0 0 14 14"
                                width="14"
                            >
                                <path d="M9 11L5 7L9 3" stroke="currentColor" />
                            </svg>
                            Back to Shop
                        </a>
                    </div>

                    {/* Debug panel */}
                    {showDebugInfo && formattedError && (
                        <div
                            style={{ animation: 'animateIn 0.5s ease 0.5s both' }}
                            className={twMergeCustom(
                                'mt-10 rounded-md border border-border-default bg-background-more p-4 text-left',
                                'font-mono text-xs text-text-less break-all whitespace-pre-wrap',
                            )}
                        >
                            <p className="mb-2 text-xxs font-semibold uppercase tracking-widest text-text-less">
                                Debug information
                            </p>
                            {formattedError}
                        </div>
                    )}
                </div>
            </div>
        </>
    );
};
