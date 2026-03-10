import { renderHook, waitFor } from '@testing-library/react';
import {
    getPaymentSessionExpiredErrorMessage,
    useUpdatePaymentStatus,
} from 'components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils';
import React from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mockGetUserFriendlyErrors = vi.fn();
const mockGetGtmPaymentEvent = vi.fn();
const mockGtmSafePushEvent = vi.fn();
const mockRemoveGtmPendingPaymentFromLocalStorage = vi.fn();
const mockGetGtmPendingPaymentFromLocalStorage = vi.fn();
const mockRemoveGoPayPaymentSession = vi.fn();
const mockGetGtmCreateOrderEventFromLocalStorage = vi.fn();
const mockRemoveGtmCreateOrderEventFromLocalStorage = vi.fn();
const mockUpdatePaymentStatusMutation = vi.fn();
const mockBuildPaymentAttemptKey = vi.fn();
const mockCanEmitPaymentEvent = vi.fn();
const mockMarkPaymentEventEmitted = vi.fn();
let mockUpdatePaymentStatusResult = {
    hasPaymentInProcess: false,
    isPaid: false,
    payment: { name: 'GoPay - Payment by Card', type: 'GOPAY' },
    number: '1234567890',
    paymentTransactionsCount: 3,
    urlHash: 'order-hash',
};
let mockUpdatePaymentStatusResultsQueue: (typeof mockUpdatePaymentStatusResult | undefined)[] | undefined;

vi.mock('utils/errors/friendlyErrorMessageParser', () => ({
    getUserFriendlyErrors: (...args: unknown[]) => mockGetUserFriendlyErrors(...args),
}));

vi.mock('gtm/factories/getGtmPaymentEvent', () => ({
    getGtmPaymentEvent: (...args: unknown[]) => mockGetGtmPaymentEvent(...args),
}));

vi.mock('gtm/utils/gtmSafePushEvent', () => ({
    gtmSafePushEvent: (...args: unknown[]) => mockGtmSafePushEvent(...args),
}));

vi.mock('gtm/utils/gtmPaymentEventDedup', () => ({
    buildPaymentAttemptKey: (...args: unknown[]) => mockBuildPaymentAttemptKey(...args),
    canEmitPaymentEvent: (...args: unknown[]) => mockCanEmitPaymentEvent(...args),
    markPaymentEventEmitted: (...args: unknown[]) => mockMarkPaymentEventEmitted(...args),
}));

vi.mock('gtm/utils/gtmPaymentEventLocalStorage', () => ({
    getGtmPendingPaymentFromLocalStorage: (...args: unknown[]) => mockGetGtmPendingPaymentFromLocalStorage(...args),
    removeGtmPendingPaymentFromLocalStorage: () => mockRemoveGtmPendingPaymentFromLocalStorage(),
}));

vi.mock('utils/goPayPaymentSessionStorage', () => ({
    removeGoPayPaymentSession: () => mockRemoveGoPayPaymentSession(),
}));

vi.mock('gtm/utils/gtmCreateOrderEventLocalStorage', () => ({
    getGtmCreateOrderEventFromLocalStorage: () => mockGetGtmCreateOrderEventFromLocalStorage(),
    removeGtmCreateOrderEventFromLocalStorage: () => mockRemoveGtmCreateOrderEventFromLocalStorage(),
}));

vi.mock('graphql/requests/orders/mutations/UpdatePaymentStatusMutation.generated', () => ({
    useUpdatePaymentStatusMutation: () => {
        const [data, setData] = React.useState<
            | {
                  UpdatePaymentStatus: {
                      hasPaymentInProcess: boolean;
                      isPaid: boolean;
                      payment: { name: string; type: string };
                      number: string;
                      paymentTransactionsCount: number;
                      urlHash: string;
                  };
              }
            | undefined
        >(undefined);

        const updateMutation = async (...args: unknown[]) => {
            mockUpdatePaymentStatusMutation(...args);
            const hasQueuedResult =
                !!mockUpdatePaymentStatusResultsQueue && mockUpdatePaymentStatusResultsQueue.length > 0;
            const nextResult = hasQueuedResult
                ? mockUpdatePaymentStatusResultsQueue?.shift()
                : mockUpdatePaymentStatusResult;
            const result = nextResult
                ? {
                      data: {
                          UpdatePaymentStatus: nextResult,
                      },
                  }
                : { data: undefined };
            setData(result.data);

            return result;
        };

        return [{ data }, updateMutation];
    },
}));

describe('paymentConfirmationUtils', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockUpdatePaymentStatusResult = {
            hasPaymentInProcess: false,
            isPaid: false,
            payment: { name: 'GoPay - Payment by Card', type: 'GOPAY' },
            number: '1234567890',
            paymentTransactionsCount: 3,
            urlHash: 'order-hash',
        };
        mockUpdatePaymentStatusResultsQueue = undefined;
        mockGetGtmCreateOrderEventFromLocalStorage.mockReturnValue({});
        mockGetGtmPendingPaymentFromLocalStorage.mockReturnValue({
            orderUuid: 'order-uuid',
        });
        mockGetGtmPaymentEvent.mockReturnValue({ event: 'payment' });
        mockBuildPaymentAttemptKey.mockReturnValue('attempt-key');
        mockCanEmitPaymentEvent.mockReturnValue(true);
    });

    describe('getPaymentSessionExpiredErrorMessage', () => {
        test('returns translated message for order-sent-page-not-available error', () => {
            const t = vi.fn((text: string) => text);
            const combinedError = {
                graphQLErrors: [{ message: 'forbidden' }],
            };
            mockGetUserFriendlyErrors.mockReturnValue({
                applicationError: { type: 'order-sent-page-not-available' },
            });

            const message = getPaymentSessionExpiredErrorMessage(t as never, combinedError as never);

            expect(message).toBe('Order sent page is not available.');
        });

        test('returns empty string when no matching application error exists', () => {
            const t = vi.fn((text: string) => text);
            const combinedError = {
                graphQLErrors: [{ message: 'some-other-error' }],
            };
            mockGetUserFriendlyErrors.mockReturnValue({
                applicationError: { type: 'different-error' },
            });

            const message = getPaymentSessionExpiredErrorMessage(t as never, combinedError as never);

            expect(message).toBe('');
        });
    });

    describe('useUpdatePaymentStatus', () => {
        test('updates payment status, fires GTM payment event once and clears payment storages', async () => {
            const { rerender } = renderHook(() => useUpdatePaymentStatus('order-uuid', 'validity-hash'));

            await waitFor(() => {
                expect(mockUpdatePaymentStatusMutation).toHaveBeenCalledWith({
                    orderUuid: 'order-uuid',
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                });
            });

            await waitFor(() => {
                expect(mockGetGtmPaymentEvent).toHaveBeenCalledWith('1234567890', 'GoPay - Payment by Card', false, 2);
            });

            expect(mockGtmSafePushEvent).toHaveBeenCalledTimes(1);
            expect(mockRemoveGtmPendingPaymentFromLocalStorage).toHaveBeenCalledTimes(1);
            expect(mockRemoveGoPayPaymentSession).toHaveBeenCalledTimes(1);
            expect(mockMarkPaymentEventEmitted).toHaveBeenCalledWith('final', 'attempt-key');

            rerender();

            expect(mockGtmSafePushEvent).toHaveBeenCalledTimes(1);
            expect(mockRemoveGtmPendingPaymentFromLocalStorage).toHaveBeenCalledTimes(1);
            expect(mockRemoveGoPayPaymentSession).toHaveBeenCalledTimes(1);
        });

        test('skips duplicate final GTM event and still clears payment storages', async () => {
            mockCanEmitPaymentEvent.mockReturnValue(false);

            renderHook(() => useUpdatePaymentStatus('order-uuid', 'validity-hash'));

            await waitFor(() => {
                expect(mockUpdatePaymentStatusMutation).toHaveBeenCalledWith({
                    orderUuid: 'order-uuid',
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                });
            });

            await waitFor(() => {
                expect(mockRemoveGtmPendingPaymentFromLocalStorage).toHaveBeenCalledTimes(1);
            });

            expect(mockGetGtmPaymentEvent).not.toHaveBeenCalled();
            expect(mockGtmSafePushEvent).not.toHaveBeenCalled();
            expect(mockMarkPaymentEventEmitted).not.toHaveBeenCalled();
            expect(mockRemoveGoPayPaymentSession).toHaveBeenCalledTimes(1);
        });

        test('emits final event for successful payment outcome as well', async () => {
            mockUpdatePaymentStatusResult = {
                hasPaymentInProcess: false,
                isPaid: true,
                payment: { name: 'GoPay - Payment by Card', type: 'GOPAY' },
                number: '1234567890',
                paymentTransactionsCount: 1,
                urlHash: 'order-hash',
            };

            renderHook(() => useUpdatePaymentStatus('order-uuid', 'validity-hash'));

            await waitFor(() => {
                expect(mockGetGtmPaymentEvent).toHaveBeenCalledWith('1234567890', 'GoPay - Payment by Card', true, 0);
            });

            expect(mockGtmSafePushEvent).toHaveBeenCalledTimes(1);
            expect(mockMarkPaymentEventEmitted).toHaveBeenCalledWith('final', 'attempt-key');
        });

        test('does not emit final event or clear payment storages while payment is still in process', async () => {
            mockUpdatePaymentStatusResult = {
                hasPaymentInProcess: true,
                isPaid: false,
                payment: { name: 'GoPay - Payment by Card', type: 'GOPAY' },
                number: '1234567890',
                paymentTransactionsCount: 1,
                urlHash: 'order-hash',
            };

            renderHook(() => useUpdatePaymentStatus('order-uuid', 'validity-hash'));

            await waitFor(() => {
                expect(mockUpdatePaymentStatusMutation).toHaveBeenCalledWith({
                    orderUuid: 'order-uuid',
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                });
            });

            expect(mockGetGtmPaymentEvent).not.toHaveBeenCalled();
            expect(mockGtmSafePushEvent).not.toHaveBeenCalled();
            expect(mockMarkPaymentEventEmitted).not.toHaveBeenCalled();
            expect(mockRemoveGtmPendingPaymentFromLocalStorage).not.toHaveBeenCalled();
            expect(mockRemoveGoPayPaymentSession).not.toHaveBeenCalled();
        });

        test('does not emit final event when polling is exhausted but payment stays in process', async () => {
            mockUpdatePaymentStatusResult = {
                hasPaymentInProcess: true,
                isPaid: false,
                payment: { name: 'GoPay - Payment by Card', type: 'GOPAY' },
                number: '1234567890',
                paymentTransactionsCount: 1,
                urlHash: 'order-hash',
            };

            renderHook(() => useUpdatePaymentStatus('order-uuid', 'validity-hash'));

            await waitFor(() => {
                expect(mockUpdatePaymentStatusMutation).toHaveBeenCalledTimes(2);
            });

            expect(mockGetGtmPaymentEvent).not.toHaveBeenCalled();
            expect(mockGtmSafePushEvent).not.toHaveBeenCalled();
            expect(mockMarkPaymentEventEmitted).not.toHaveBeenCalled();
            expect(mockRemoveGtmPendingPaymentFromLocalStorage).not.toHaveBeenCalled();
            expect(mockRemoveGoPayPaymentSession).not.toHaveBeenCalled();
        });

        test('does not emit final event when pending payment belongs to a different order', async () => {
            mockGetGtmPendingPaymentFromLocalStorage.mockReturnValue({
                orderUuid: 'different-order-uuid',
                paymentTransactionsCount: 1,
            });

            renderHook(() => useUpdatePaymentStatus('order-uuid', 'validity-hash'));

            await waitFor(() => {
                expect(mockUpdatePaymentStatusMutation).toHaveBeenCalledWith({
                    orderUuid: 'order-uuid',
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                });
            });

            expect(mockGetGtmPaymentEvent).not.toHaveBeenCalled();
            expect(mockGtmSafePushEvent).not.toHaveBeenCalled();
            expect(mockMarkPaymentEventEmitted).not.toHaveBeenCalled();
            expect(mockRemoveGtmPendingPaymentFromLocalStorage).not.toHaveBeenCalled();
            expect(mockRemoveGoPayPaymentSession).not.toHaveBeenCalled();
        });

        test('retries in-process status and emits final event after transition to terminal state', async () => {
            mockUpdatePaymentStatusResultsQueue = [
                {
                    hasPaymentInProcess: true,
                    isPaid: false,
                    payment: { name: 'GoPay - Payment by Card', type: 'GOPAY' },
                    number: '1234567890',
                    paymentTransactionsCount: 1,
                    urlHash: 'order-hash',
                },
                {
                    hasPaymentInProcess: false,
                    isPaid: false,
                    payment: { name: 'GoPay - Payment by Card', type: 'GOPAY' },
                    number: '1234567890',
                    paymentTransactionsCount: 1,
                    urlHash: 'order-hash',
                },
            ];

            renderHook(() => useUpdatePaymentStatus('order-uuid', 'validity-hash'));

            await waitFor(() => {
                expect(mockUpdatePaymentStatusMutation).toHaveBeenCalledTimes(2);
            });

            await waitFor(() => {
                expect(mockGetGtmPaymentEvent).toHaveBeenCalledWith('1234567890', 'GoPay - Payment by Card', false, 0);
            });

            expect(mockGtmSafePushEvent).toHaveBeenCalledTimes(1);
            expect(mockMarkPaymentEventEmitted).toHaveBeenCalledWith('final', 'attempt-key');
            expect(mockRemoveGtmPendingPaymentFromLocalStorage).toHaveBeenCalledTimes(1);
            expect(mockRemoveGoPayPaymentSession).toHaveBeenCalledTimes(1);
        });

        test('uses pending payment retry count from localStorage when backend transaction count is stale', async () => {
            mockUpdatePaymentStatusResult = {
                hasPaymentInProcess: false,
                isPaid: false,
                payment: { name: 'GoPay - Payment by Card', type: 'GOPAY' },
                number: '1234567890',
                paymentTransactionsCount: 1,
                urlHash: 'order-hash',
            };
            mockGetGtmPendingPaymentFromLocalStorage.mockReturnValue({
                orderUuid: 'order-uuid',
                paymentTransactionsCount: 2,
            });

            renderHook(() => useUpdatePaymentStatus('order-uuid', 'validity-hash'));

            await waitFor(() => {
                expect(mockBuildPaymentAttemptKey).toHaveBeenCalledWith({
                    orderUuid: 'order-uuid',
                    paymentRetryCount: 1,
                });
            });

            expect(mockGetGtmPaymentEvent).toHaveBeenCalledWith('1234567890', 'GoPay - Payment by Card', false, 1);
        });

        test('keeps last known in-process status when polling response is temporarily empty', async () => {
            mockUpdatePaymentStatusResultsQueue = [
                {
                    hasPaymentInProcess: true,
                    isPaid: false,
                    payment: { name: 'GoPay - Payment by Card', type: 'GOPAY' },
                    number: '1234567890',
                    paymentTransactionsCount: 1,
                    urlHash: 'order-hash',
                },
                undefined,
            ];

            const { result } = renderHook(() => useUpdatePaymentStatus('order-uuid', 'validity-hash'));

            await waitFor(() => {
                expect(result.current.paymentStatusData?.UpdatePaymentStatus.hasPaymentInProcess).toBe(true);
            });

            await waitFor(() => {
                expect(mockUpdatePaymentStatusMutation).toHaveBeenCalledTimes(2);
            });

            expect(result.current.paymentStatusData?.UpdatePaymentStatus.hasPaymentInProcess).toBe(true);
            expect(result.current.paymentStatusData?.UpdatePaymentStatus.isPaid).toBe(false);
        });
    });
});
