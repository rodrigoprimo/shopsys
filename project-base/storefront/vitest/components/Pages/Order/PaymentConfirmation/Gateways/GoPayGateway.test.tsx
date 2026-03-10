import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GoPayGateway } from 'components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway';
import { useEffect } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mockPayOrder = vi.fn();
const mockRouterReplace = vi.fn();
const mockGetUserFriendlyErrors = vi.fn();
const mockSaveGtmPendingPaymentInLocalStorage = vi.fn();
const mockRemoveGtmPendingPaymentFromLocalStorage = vi.fn();
const mockSaveGoPayPaymentSession = vi.fn();
const mockGetGoPayPaymentSession = vi.fn();
const mockShowErrorMessage = vi.fn();
const mockGetStaticRewritePathKeyType = vi.fn();
let shouldTriggerScriptError = false;
let shouldTriggerScriptLoad = false;

vi.mock('utils/i18n/useTranslationWrapper', () => ({
    default: () => ({
        t: (text: string) => text,
    }),
}));

vi.mock('components/providers/DomainConfigProvider', () => ({
    useDomainConfig: () => ({
        url: 'http://127.0.0.1:8000',
    }),
}));

vi.mock('next/router', () => ({
    useRouter: () => ({
        query: { orderUuid: 'order-uuid' },
        pathname: '/order-confirmation',
        replace: (...args: unknown[]) => mockRouterReplace(...args),
    }),
}));

vi.mock('next/script', () => ({
    default: function MockScript({ onError, onLoad }: { onError?: () => void; onLoad?: () => void }) {
        useEffect(() => {
            if (shouldTriggerScriptError) {
                onError?.();
            }
            if (shouldTriggerScriptLoad) {
                onLoad?.();
            }
        }, [onError, onLoad]);

        return null;
    },
}));

vi.mock('graphql/requests/orders/mutations/PayOrderMutation.generated', () => ({
    usePayOrderMutation: () => [{}, (...args: unknown[]) => mockPayOrder(...args)],
}));

vi.mock('utils/errors/friendlyErrorMessageParser', () => ({
    getUserFriendlyErrors: (...args: unknown[]) => mockGetUserFriendlyErrors(...args),
}));

vi.mock('gtm/utils/gtmPaymentEventLocalStorage', () => ({
    saveGtmPendingPaymentInLocalStorage: (...args: unknown[]) => mockSaveGtmPendingPaymentInLocalStorage(...args),
    removeGtmPendingPaymentFromLocalStorage: () => mockRemoveGtmPendingPaymentFromLocalStorage(),
}));

vi.mock('utils/goPayPaymentSessionStorage', () => ({
    getGoPayPaymentSession: (...args: unknown[]) => mockGetGoPayPaymentSession(...args),
    saveGoPayPaymentSession: (...args: unknown[]) => mockSaveGoPayPaymentSession(...args),
}));

vi.mock('utils/toasts/showErrorMessage', () => ({
    showErrorMessage: (...args: unknown[]) => mockShowErrorMessage(...args),
}));

vi.mock('config/staticRewritePaths', () => ({
    getStaticRewritePathKeyType: (...args: unknown[]) => mockGetStaticRewritePathKeyType(...args),
}));

vi.mock('utils/staticUrls/getInternationalizedStaticUrls', () => ({
    getInternationalizedStaticUrls: (urls: unknown[]) =>
        urls.map((url) => (typeof url === 'string' ? url : '/order-detail/mock')),
}));

describe('GoPayGateway', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRouterReplace.mockResolvedValue(true);
        mockGetStaticRewritePathKeyType.mockReturnValue('/order-confirmation');
        mockGetGoPayPaymentSession.mockReturnValue(null);
        shouldTriggerScriptError = false;
        shouldTriggerScriptLoad = false;
        delete (window as any)._gopay;
    });

    test('adds requiresAction to URL and stores pending/session data after successful payOrder', async () => {
        mockPayOrder.mockResolvedValue({
            data: {
                PayOrder: {
                    goPayCreatePaymentSetup: {
                        embedJs: 'https://gopay.example.com/embed.js',
                        gatewayUrl: 'https://gopay.example.com/gateway',
                        goPayId: '123456',
                    },
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                },
            },
        });

        render(
            <GoPayGateway
                requiresAction
                initialButtonText="Repeat payment"
                orderNumber="1234567890"
                orderUrlHash="order-hash"
                orderUuid="order-uuid"
                paymentName="GoPay - Payment by Card"
                paymentTransactionsCount={1}
            />,
        );

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Repeat payment' }));
        });

        await waitFor(() => {
            expect(mockRouterReplace).toHaveBeenCalledWith(
                {
                    pathname: '/order-confirmation',
                    query: {
                        orderUuid: 'order-uuid',
                        requiresAction: true,
                    },
                },
                undefined,
                { shallow: true },
            );
        });

        await waitFor(() => {
            expect(mockPayOrder).toHaveBeenCalledWith({ orderUuid: 'order-uuid' });
        });

        expect(mockSaveGtmPendingPaymentInLocalStorage).toHaveBeenCalledWith({
            orderUuid: 'order-uuid',
            orderNumber: '1234567890',
            paymentName: 'GoPay - Payment by Card',
            paymentTransactionsCount: 2,
            domainUrl: 'http://127.0.0.1:8000',
        });

        expect(mockSaveGoPayPaymentSession).toHaveBeenCalledWith({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'validity-hash',
            domainUrl: 'http://127.0.0.1:8000',
        });
    });

    test('stores pending and session data before inline checkout init when checkout API is already available', async () => {
        const callSequence: string[] = [];
        mockSaveGtmPendingPaymentInLocalStorage.mockImplementation(() => {
            callSequence.push('pending');
        });
        mockSaveGoPayPaymentSession.mockImplementation(() => {
            callSequence.push('session');
        });
        (window as any)._gopay = {
            checkout: () => {
                callSequence.push('checkout');
            },
        };
        mockPayOrder.mockResolvedValue({
            data: {
                PayOrder: {
                    goPayCreatePaymentSetup: {
                        embedJs: 'https://gopay.example.com/embed.js',
                        gatewayUrl: 'https://gopay.example.com/gateway',
                        goPayId: '123456',
                    },
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                },
            },
        });

        render(
            <GoPayGateway
                requiresAction
                initialButtonText="Repeat payment"
                orderNumber="1234567890"
                orderUrlHash="order-hash"
                orderUuid="order-uuid"
                paymentName="GoPay - Payment by Card"
                paymentTransactionsCount={1}
            />,
        );

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Repeat payment' }));
        });

        await waitFor(() => {
            expect(callSequence).toContain('checkout');
        });

        expect(callSequence.indexOf('pending')).toBeGreaterThanOrEqual(0);
        expect(callSequence.indexOf('session')).toBeGreaterThanOrEqual(0);
        expect(callSequence.indexOf('pending')).toBeLessThan(callSequence.indexOf('checkout'));
        expect(callSequence.indexOf('session')).toBeLessThan(callSequence.indexOf('checkout'));
    });

    test('handles max transaction reached error, shows message and invokes callback without storing payment data', async () => {
        mockPayOrder.mockResolvedValue({
            error: { graphQLErrors: [] },
        });
        mockGetUserFriendlyErrors.mockReturnValue({
            applicationError: {
                type: 'max-transaction-count-reached',
                message: 'Max transaction count reached',
            },
        });
        const onMaxTransactionCountReached = vi.fn();

        render(
            <GoPayGateway
                requiresAction
                initialButtonText="Repeat payment"
                orderNumber="1234567890"
                orderUuid="order-uuid"
                paymentName="GoPay - Payment by Card"
                onMaxTransactionCountReached={onMaxTransactionCountReached}
            />,
        );

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Repeat payment' }));
        });

        await waitFor(() => {
            expect(onMaxTransactionCountReached).toHaveBeenCalledTimes(1);
        });

        expect(mockSaveGtmPendingPaymentInLocalStorage).not.toHaveBeenCalled();
        expect(mockSaveGoPayPaymentSession).not.toHaveBeenCalled();
        expect(mockShowErrorMessage).toHaveBeenCalledWith('Max transaction count reached');
    });

    test('shows friendly error message for non-max transaction errors', async () => {
        mockPayOrder.mockResolvedValue({
            error: { graphQLErrors: [] },
        });
        mockGetUserFriendlyErrors.mockReturnValue({
            applicationError: {
                type: 'other-error',
                message: 'Payment service unavailable',
            },
        });

        render(<GoPayGateway requiresAction initialButtonText="Repeat payment" orderUuid="order-uuid" />);

        fireEvent.click(screen.getByRole('button', { name: 'Repeat payment' }));

        await waitFor(() => {
            expect(mockShowErrorMessage).toHaveBeenCalledWith('Payment service unavailable');
        });

        expect(mockSaveGtmPendingPaymentInLocalStorage).not.toHaveBeenCalled();
        expect(mockSaveGoPayPaymentSession).not.toHaveBeenCalled();
    });

    test('removes pending payment storage when GoPay script fails to load', async () => {
        shouldTriggerScriptError = true;
        mockPayOrder.mockResolvedValue({
            data: {
                PayOrder: {
                    goPayCreatePaymentSetup: {
                        embedJs: 'https://gopay.example.com/embed.js',
                        gatewayUrl: 'https://gopay.example.com/gateway',
                        goPayId: '123456',
                    },
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                },
            },
        });

        render(
            <GoPayGateway
                requiresAction
                initialButtonText="Repeat payment"
                orderNumber="1234567890"
                orderUuid="order-uuid"
                paymentName="GoPay - Payment by Card"
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Repeat payment' }));

        await waitFor(() => {
            expect(mockRemoveGtmPendingPaymentFromLocalStorage).toHaveBeenCalledTimes(1);
        });

        expect(mockShowErrorMessage).toHaveBeenCalledWith('Failed to load payment gateway. Please try again.');
    });

    test('navigates to internal return URL from GoPay checkout callback', async () => {
        shouldTriggerScriptLoad = true;
        const internalReturnUrl = `${window.location.origin}/order-payment-confirmation?orderIdentifier=order-uuid`;
        (window as any)._gopay = {
            checkout: (_config: unknown, callback: (result: { url?: string }) => void) => {
                callback({ url: internalReturnUrl });
            },
        };
        mockPayOrder.mockResolvedValue({
            data: {
                PayOrder: {
                    goPayCreatePaymentSetup: {
                        embedJs: 'https://gopay.example.com/embed.js',
                        gatewayUrl: 'https://gopay.example.com/gateway',
                        goPayId: '123456',
                    },
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                },
            },
        });

        render(<GoPayGateway requiresAction initialButtonText="Repeat payment" orderUuid="order-uuid" />);

        fireEvent.click(screen.getByRole('button', { name: 'Repeat payment' }));

        await waitFor(() => {
            expect(mockRouterReplace).toHaveBeenCalledWith(internalReturnUrl);
        });
    });

    test('handles duplicated internal return callback from GoPay only once', async () => {
        shouldTriggerScriptLoad = true;
        const internalReturnUrl = `${window.location.origin}/order-payment-confirmation?orderIdentifier=order-uuid`;
        (window as any)._gopay = {
            checkout: (_config: unknown, callback: (result: { url?: string }) => void) => {
                callback({ url: internalReturnUrl });
                callback({ url: internalReturnUrl });
            },
        };
        mockPayOrder.mockResolvedValue({
            data: {
                PayOrder: {
                    goPayCreatePaymentSetup: {
                        embedJs: 'https://gopay.example.com/embed.js',
                        gatewayUrl: 'https://gopay.example.com/gateway',
                        goPayId: '123456',
                    },
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                },
            },
        });

        render(<GoPayGateway requiresAction initialButtonText="Repeat payment" orderUuid="order-uuid" />);

        fireEvent.click(screen.getByRole('button', { name: 'Repeat payment' }));

        await waitFor(() => {
            expect(mockRouterReplace).toHaveBeenCalledWith(internalReturnUrl);
        });
        expect(mockRouterReplace.mock.calls.filter(([arg]) => arg === internalReturnUrl)).toHaveLength(1);
    });

    test('handles external callback followed by internal return callback', async () => {
        shouldTriggerScriptLoad = true;
        const internalReturnUrl = `${window.location.origin}/order-payment-confirmation?orderIdentifier=order-uuid`;
        (window as any)._gopay = {
            checkout: (_config: unknown, callback: (result: { url?: string }) => void) => {
                callback({ url: 'https://pay.gopay.com/gw/bank-confirmation' });
                callback({ url: internalReturnUrl });
            },
        };
        mockPayOrder.mockResolvedValue({
            data: {
                PayOrder: {
                    goPayCreatePaymentSetup: {
                        embedJs: 'https://gopay.example.com/embed.js',
                        gatewayUrl: 'https://gopay.example.com/gateway',
                        goPayId: '123456',
                    },
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                },
            },
        });

        render(<GoPayGateway requiresAction initialButtonText="Repeat payment" orderUuid="order-uuid" />);

        fireEvent.click(screen.getByRole('button', { name: 'Repeat payment' }));

        await waitFor(() => {
            expect(mockRouterReplace).toHaveBeenCalledWith(internalReturnUrl);
        });
        expect(mockRouterReplace.mock.calls.filter(([arg]) => arg === internalReturnUrl)).toHaveLength(1);
    });

    test('handles external callback followed by empty callback and completes through payment confirmation session', async () => {
        shouldTriggerScriptLoad = true;
        (window as any)._gopay = {
            checkout: (_config: unknown, callback: (result: { url?: string }) => void) => {
                callback({ url: 'https://pay.gopay.com/gw/bank-confirmation' });
                callback({});
            },
        };
        mockGetGoPayPaymentSession.mockReturnValue({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'validity-hash',
        });
        mockPayOrder.mockResolvedValue({
            data: {
                PayOrder: {
                    goPayCreatePaymentSetup: {
                        embedJs: 'https://gopay.example.com/embed.js',
                        gatewayUrl: 'https://gopay.example.com/gateway',
                        goPayId: '123456',
                    },
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                },
            },
        });

        render(<GoPayGateway requiresAction initialButtonText="Repeat payment" orderUuid="order-uuid" />);

        fireEvent.click(screen.getByRole('button', { name: 'Repeat payment' }));

        await waitFor(() => {
            expect(mockRouterReplace).toHaveBeenCalledWith({
                pathname: '/order-payment-confirmation',
                query: {
                    orderIdentifier: 'order-uuid',
                    orderUrlHash: 'order-hash',
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                },
            });
        });
    });

    test('handles rapid repeated popstate only once when inline iframe is open', async () => {
        mockGetGoPayPaymentSession.mockReturnValue({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'validity-hash',
        });
        const historyGoSpy = vi.spyOn(window.history, 'go').mockImplementation(() => undefined);

        render(<GoPayGateway requiresAction orderUuid="order-uuid" />);

        const iframe = document.createElement('iframe');
        iframe.id = 'gopay-payment-iframe';
        document.body.appendChild(iframe);

        window.history.replaceState(
            {
                ...(window.history.state && typeof window.history.state === 'object' ? window.history.state : {}),
                __gopayInlineCheckout: true,
            },
            '',
            window.location.href,
        );

        mockRouterReplace.mockClear();

        act(() => {
            window.dispatchEvent(new PopStateEvent('popstate'));
        });
        act(() => {
            window.dispatchEvent(new PopStateEvent('popstate'));
        });

        await waitFor(() => {
            expect(mockRouterReplace).toHaveBeenCalledTimes(1);
        });
        expect(historyGoSpy).toHaveBeenCalledTimes(1);
        expect(historyGoSpy).toHaveBeenCalledWith(1);

        expect(mockRouterReplace).toHaveBeenCalledWith({
            pathname: '/order-payment-confirmation',
            query: {
                orderIdentifier: 'order-uuid',
                orderUrlHash: 'order-hash',
                orderPaymentStatusPageValidityHash: 'validity-hash',
            },
        });

        if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
        }

        historyGoSpy.mockRestore();
    });

    test('handles popstate while payment is initiating even before iframe is mounted', async () => {
        mockGetGoPayPaymentSession.mockReturnValue({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'validity-hash',
        });
        mockPayOrder.mockResolvedValue({
            data: {
                PayOrder: {
                    goPayCreatePaymentSetup: {
                        embedJs: 'https://gopay.example.com/embed.js',
                        gatewayUrl: 'https://gopay.example.com/gateway',
                        goPayId: '123456',
                    },
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                },
            },
        });

        const historyGoSpy = vi.spyOn(window.history, 'go').mockImplementation(() => undefined);

        render(<GoPayGateway requiresAction initialButtonText="Repeat payment" orderUuid="order-uuid" />);

        fireEvent.click(screen.getByRole('button', { name: 'Repeat payment' }));

        await waitFor(() => {
            expect(mockPayOrder).toHaveBeenCalledWith({ orderUuid: 'order-uuid' });
        });

        mockRouterReplace.mockClear();

        window.dispatchEvent(new PopStateEvent('popstate'));

        await waitFor(() => {
            expect(mockRouterReplace).toHaveBeenCalledWith({
                pathname: '/order-payment-confirmation',
                query: {
                    orderIdentifier: 'order-uuid',
                    orderUrlHash: 'order-hash',
                    orderPaymentStatusPageValidityHash: 'validity-hash',
                },
            });
        });
        historyGoSpy.mockRestore();
    });
});
