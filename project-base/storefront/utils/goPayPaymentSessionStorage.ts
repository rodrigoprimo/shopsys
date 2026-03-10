import { isClient } from 'utils/isClient';

const GO_PAY_PAYMENT_SESSION_LOCAL_STORAGE_KEY = 'goPayPaymentSession' as const;
const MAX_GO_PAY_PAYMENT_SESSION_AGE_MS = 30 * 60 * 1000;

type GoPayPaymentSessionData = {
    orderUuid: string;
    orderUrlHash?: string;
    orderPaymentStatusPageValidityHash: string;
    domainUrl: string;
    timestamp: number;
};

const normalizeDomainUrl = (domainUrl?: string) => domainUrl?.replace(/\/+$/, '');

export const saveGoPayPaymentSession = (session: Omit<GoPayPaymentSessionData, 'timestamp'>): void => {
    if (!isClient) {
        return;
    }

    const data: GoPayPaymentSessionData = {
        ...session,
        domainUrl: normalizeDomainUrl(session.domainUrl) ?? session.domainUrl,
        timestamp: Date.now(),
    };

    localStorage.setItem(GO_PAY_PAYMENT_SESSION_LOCAL_STORAGE_KEY, JSON.stringify(data));
};

export const getGoPayPaymentSession = (currentDomainUrl?: string): GoPayPaymentSessionData | null => {
    if (!isClient) {
        return null;
    }

    const stringifiedData = localStorage.getItem(GO_PAY_PAYMENT_SESSION_LOCAL_STORAGE_KEY);

    if (stringifiedData === null) {
        return null;
    }

    try {
        const data = JSON.parse(stringifiedData) as GoPayPaymentSessionData;

        if (currentDomainUrl && normalizeDomainUrl(data.domainUrl) !== normalizeDomainUrl(currentDomainUrl)) {
            return null;
        }

        const age = Date.now() - data.timestamp;
        if (age > MAX_GO_PAY_PAYMENT_SESSION_AGE_MS) {
            localStorage.removeItem(GO_PAY_PAYMENT_SESSION_LOCAL_STORAGE_KEY);

            return null;
        }

        return data;
    } catch {
        localStorage.removeItem(GO_PAY_PAYMENT_SESSION_LOCAL_STORAGE_KEY);

        return null;
    }
};

export const consumeGoPayPaymentSession = (currentDomainUrl?: string): GoPayPaymentSessionData | null => {
    const session = getGoPayPaymentSession(currentDomainUrl);

    if (session) {
        removeGoPayPaymentSession();
    }

    return session;
};

export const removeGoPayPaymentSession = (): void => {
    if (!isClient) {
        return;
    }

    localStorage.removeItem(GO_PAY_PAYMENT_SESSION_LOCAL_STORAGE_KEY);
};
