import {
    consumeGoPayPaymentSession,
    getGoPayPaymentSession,
    removeGoPayPaymentSession,
    saveGoPayPaymentSession,
} from 'utils/goPayPaymentSessionStorage';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const STORAGE_KEY = 'goPayPaymentSession';

describe('goPayPaymentSessionStorage', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    test('saves and reads GoPay payment session data for the same domain', () => {
        saveGoPayPaymentSession({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'validity-hash',
            domainUrl: 'http://127.0.0.1:8000',
        });

        const session = getGoPayPaymentSession('http://127.0.0.1:8000');

        expect(session).toMatchObject({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'validity-hash',
            domainUrl: 'http://127.0.0.1:8000',
        });
        expect(typeof session?.timestamp).toBe('number');
    });

    test('returns null when requested from a different domain', () => {
        saveGoPayPaymentSession({
            orderUuid: 'order-uuid',
            orderPaymentStatusPageValidityHash: 'validity-hash',
            domainUrl: 'http://127.0.0.1:8000',
        });

        const session = getGoPayPaymentSession('https://example.com');

        expect(session).toBeNull();
    });

    test('removes invalid JSON payload from localStorage', () => {
        localStorage.setItem(STORAGE_KEY, '{invalid-json');

        const session = getGoPayPaymentSession();

        expect(session).toBeNull();
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    test('removes saved session', () => {
        saveGoPayPaymentSession({
            orderUuid: 'order-uuid',
            orderPaymentStatusPageValidityHash: 'validity-hash',
            domainUrl: 'http://127.0.0.1:8000',
        });

        removeGoPayPaymentSession();

        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    test('returns null and clears stale session older than 30 minutes', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-02-20T10:00:00.000Z'));

        saveGoPayPaymentSession({
            orderUuid: 'order-uuid',
            orderPaymentStatusPageValidityHash: 'validity-hash',
            domainUrl: 'http://127.0.0.1:8000',
        });

        vi.setSystemTime(new Date('2026-02-20T10:31:00.000Z'));

        const session = getGoPayPaymentSession('http://127.0.0.1:8000');

        expect(session).toBeNull();
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    test('consumes existing session only once', () => {
        saveGoPayPaymentSession({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'validity-hash',
            domainUrl: 'http://127.0.0.1:8000',
        });

        const firstRead = consumeGoPayPaymentSession('http://127.0.0.1:8000');
        const secondRead = consumeGoPayPaymentSession('http://127.0.0.1:8000');

        expect(firstRead).toMatchObject({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'validity-hash',
            domainUrl: 'http://127.0.0.1:8000',
        });
        expect(secondRead).toBeNull();
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });
});
