import { GetServerSidePropsContext } from 'next';

const DEBUG_PREFIX = '[COOKIE-DEBUG]';

// Enable via environment variable: NEXT_PUBLIC_DEBUG_COOKIES=true
const isDebugEnabled = (): boolean => {
    if (typeof window !== 'undefined') {
        return process.env.NEXT_PUBLIC_DEBUG_COOKIES === 'true';
    }
    return process.env.NEXT_PUBLIC_DEBUG_COOKIES === 'true';
};

/**
 * Log cookie state from client-side (browser)
 * Use this to track cookie availability during client hydration
 */
export const logClientCookieState = (location: string): void => {
    if (typeof window === 'undefined') {
        console.log(`${DEBUG_PREFIX}:${location} Running on server - no document.cookie`);
        return;
    }

    const cookies = document.cookie;
    const hasAccessToken = cookies.includes('accessToken');
    const hasRefreshToken = cookies.includes('refreshToken');
    const hasCookiesStore = cookies.includes('cookiesStore');

    console.log(`${DEBUG_PREFIX}:${location}`, {
        cookieLength: cookies.length,
        hasAccessToken,
        hasRefreshToken,
        hasCookiesStore,
        rawCookies: cookies.substring(0, 300),
    });
};

/**
 * Log cookie state from SSR context (server-side)
 * Use this to track what cookies the server receives in request headers
 */
export const logSSRCookieState = (
    context: GetServerSidePropsContext,
    location: string,
): void => {
    const cookieHeader = context.req.headers.cookie;
    const referer = context.req.headers.referer;
    const origin = context.req.headers.origin;

    const hasAccessToken = cookieHeader?.includes('accessToken') ?? false;
    const hasRefreshToken = cookieHeader?.includes('refreshToken') ?? false;
    const hasCookiesStore = cookieHeader?.includes('cookiesStore') ?? false;

    console.log(`${DEBUG_PREFIX}:SSR:${location}`, {
        url: context.req.url,
        referer: referer ?? 'none',
        origin: origin ?? 'none',
        hasCookieHeader: !!cookieHeader,
        cookieLength: cookieHeader?.length ?? 0,
        hasAccessToken,
        hasRefreshToken,
        hasCookiesStore,
        rawCookies: cookieHeader?.substring(0, 300) ?? 'empty',
    });
};

/**
 * Log auth state comparison for mismatch detection
 */
export const logAuthStateMismatch = (
    isUserLoggedIn: boolean,
    isWithUserTokens: boolean,
    accessToken: string | undefined,
    refreshToken: string | undefined,
): void => {
    const isMismatch =
        (isUserLoggedIn && !isWithUserTokens) || (!isUserLoggedIn && isWithUserTokens);

    console.log(`${DEBUG_PREFIX}:AUTH-STATE`, {
        isUserLoggedIn,
        isWithUserTokens,
        hasAccessToken: !!accessToken,
        hasRefreshToken: !!refreshToken,
        accessTokenPreview: accessToken?.substring(0, 20) ?? 'none',
        refreshTokenPreview: refreshToken?.substring(0, 20) ?? 'none',
        isMismatch,
        mismatchType: isMismatch
            ? isUserLoggedIn
                ? 'LOGGED_IN_NO_TOKENS'
                : 'NOT_LOGGED_IN_HAS_TOKENS'
            : 'NO_MISMATCH',
    });

    if (isMismatch) {
        console.warn(
            `${DEBUG_PREFIX}:AUTH-STATE:MISMATCH DETECTED!`,
            `User logged in: ${isUserLoggedIn}, Has tokens: ${isWithUserTokens}`,
        );
    }
};

/**
 * Log auth exchange token handling
 */
export const logAuthExchange = (
    operation: string,
    hasContext: boolean,
    accessToken: string | undefined,
    refreshToken: string | undefined,
): void => {
    console.log(`${DEBUG_PREFIX}:AUTH-EXCHANGE`, {
        operation,
        hasContext,
        hasAccessToken: !!accessToken,
        hasRefreshToken: !!refreshToken,
        willAddAuth: !!(accessToken && refreshToken),
    });
};

/**
 * Test utility to simulate cross-origin return scenario
 * Run this in browser console on storefront to validate cookie behavior
 */
export const testCrossOriginCookieScenario = (): void => {
    if (typeof window === 'undefined') {
        console.log('This function can only run in browser');
        return;
    }

    console.log('=== BEFORE EXTERNAL NAVIGATION ===');
    console.log('Current URL:', window.location.href);
    console.log('Cookies:', document.cookie);

    const expectedCookies = document.cookie;
    sessionStorage.setItem('expectedCookies', expectedCookies);
    sessionStorage.setItem('originalUrl', window.location.href);

    console.log(`
    To test cross-origin cookie behavior:

    OPTION 1 - Local payment mock (RECOMMENDED):
    1. Download and open: /public/payment-mock.html as a file:// URL
       Or copy this file somewhere outside the project and open it
    2. Enter your storefront URL and click "Complete Payment"
    3. Check console for [COOKIE-DEBUG] logs

    OPTION 2 - Manual redirect from DevTools:
    1. Open a new browser tab
    2. Go to any external site (e.g., google.com)
    3. In DevTools console, run: window.location.href = '${window.location.href}'
    4. Check console for [COOKIE-DEBUG] logs after redirect
    `);
};

/**
 * Validate cookie state after returning from external redirect
 * Call this after testCrossOriginCookieScenario redirect completes
 */
export const testCrossOriginCookieReturn = (): void => {
    if (typeof window === 'undefined') {
        console.log('This function can only run in browser');
        return;
    }

    console.log('=== AFTER EXTERNAL REDIRECT ===');

    const expected = sessionStorage.getItem('expectedCookies');
    const originalUrl = sessionStorage.getItem('originalUrl');
    const current = document.cookie;

    console.log('Original URL:', originalUrl);
    console.log('Current URL:', window.location.href);
    console.log('Expected cookies:', expected);
    console.log('Current cookies:', current);
    console.log('Cookies match:', expected === current);

    const hasAccessToken = current.includes('accessToken');
    const hasRefreshToken = current.includes('refreshToken');
    const hasCookiesStore = current.includes('cookiesStore');

    console.log('Token status:', {
        hasAccessToken,
        hasRefreshToken,
        hasCookiesStore,
    });

    if (expected !== current) {
        console.warn('COOKIE MISMATCH DETECTED!');
        console.log('Missing cookies:', expected?.split(';').filter((c) => !current.includes(c.trim())));
    }

    sessionStorage.removeItem('expectedCookies');
    sessionStorage.removeItem('originalUrl');
};

// Make test functions available globally in browser for console access
if (typeof window !== 'undefined') {
    (window as Window & typeof globalThis & {
        testCrossOriginCookieScenario: typeof testCrossOriginCookieScenario;
        testCrossOriginCookieReturn: typeof testCrossOriginCookieReturn;
    }).testCrossOriginCookieScenario = testCrossOriginCookieScenario;
    (window as Window & typeof globalThis & {
        testCrossOriginCookieReturn: typeof testCrossOriginCookieReturn;
    }).testCrossOriginCookieReturn = testCrossOriginCookieReturn;
}
