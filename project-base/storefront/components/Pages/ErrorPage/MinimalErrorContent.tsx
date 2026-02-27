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
    const shouldShowDebugInfo = showDebugInfo && process.env.NODE_ENV !== 'production';

    return (
        <>
            <Head>
                <title>{is404 ? 'Page Not Found' : 'Server Error'}</title>
            </Head>

            {/* Page shell — two-tone brand glow on white, plus subtle dot grid */}
            <div
                className="bg-background-default relative flex min-h-screen items-center justify-center overflow-hidden"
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
                        className="font-secondary mb-3 leading-none font-black tracking-tighter select-none"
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
                        className="font-secondary text-text-default mb-3 text-2xl font-semibold lg:text-3xl"
                        style={{ animation: 'animateIn 0.5s ease 0.2s both' }}
                    >
                        {is404 ? 'Page Not Found' : 'Something Went Wrong'}
                    </h1>

                    {/* Sub-copy */}
                    <p
                        className="text-text-less mb-10 text-sm leading-relaxed lg:text-base"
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
                                'rounded-button inline-flex items-center gap-2 px-8 py-3',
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
                    {shouldShowDebugInfo && formattedError && (
                        <div
                            style={{ animation: 'animateIn 0.5s ease 0.5s both' }}
                            className={twMergeCustom(
                                'border-border-default bg-background-more mt-10 rounded-md border p-4 text-left',
                                'text-text-less font-mono text-xs break-all whitespace-pre-wrap',
                            )}
                        >
                            <p className="text-xxs text-text-less mb-2 font-semibold tracking-widest uppercase">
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
