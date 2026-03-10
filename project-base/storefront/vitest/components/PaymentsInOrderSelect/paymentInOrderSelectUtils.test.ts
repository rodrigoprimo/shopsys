import { act, renderHook, waitFor } from '@testing-library/react';
import { useChangePaymentInOrder } from 'components/PaymentsInOrderSelect/paymentInOrderSelectUtils';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mockRouterPush = vi.fn();
const mockChangePaymentInOrderMutation = vi.fn();
const mockOnGtmPaymentTryEventHandler = vi.fn();
const mockShowErrorMessage = vi.fn();
const mockShowSuccessMessage = vi.fn();
const mockGetIsPaymentWithPaymentGate = vi.fn();

let mockIsUserLoggedIn = false;

vi.mock('utils/i18n/useTranslationWrapper', () => ({
    default: () => ({
        t: (text: string) => text,
    }),
}));

vi.mock('next/router', () => ({
    useRouter: () => ({
        push: (...args: unknown[]) => mockRouterPush(...args),
    }),
}));

vi.mock('utils/auth/useIsUserLoggedIn', () => ({
    useIsUserLoggedIn: () => mockIsUserLoggedIn,
}));

vi.mock('components/providers/DomainConfigProvider', () => ({
    useDomainConfig: () => ({
        url: 'http://127.0.0.1:8000',
    }),
}));

vi.mock('utils/staticUrls/getInternationalizedStaticUrls', () => ({
    getInternationalizedStaticUrls: () => ['/order-detail/', '/customer/order-detail'],
}));

vi.mock('gtm/handlers/onGtmPaymentEventHandler', () => ({
    onGtmPaymentTryEventHandler: (...args: unknown[]) => mockOnGtmPaymentTryEventHandler(...args),
}));

vi.mock('utils/mappers/payment', () => ({
    getIsPaymentWithPaymentGate: (...args: unknown[]) => mockGetIsPaymentWithPaymentGate(...args),
}));

vi.mock('utils/toasts/showErrorMessage', () => ({
    showErrorMessage: (...args: unknown[]) => mockShowErrorMessage(...args),
}));

vi.mock('utils/toasts/showSuccessMessage', () => ({
    showSuccessMessage: (...args: unknown[]) => mockShowSuccessMessage(...args),
}));

vi.mock('graphql/requests/orders/mutations/ChangePaymentInOrderMutation.generated', () => ({
    useChangePaymentInOrderMutation: () => [
        { fetching: false },
        (...args: unknown[]) => mockChangePaymentInOrderMutation(...args),
    ],
}));

const createMutationData = (overrides: Partial<Record<string, unknown>> = {}) => ({
    ChangePaymentInOrder: {
        number: '1234567890',
        urlHash: 'order-hash',
        paymentTransactionsCount: 3,
        payment: {
            type: 'basic',
        },
        ...overrides,
    },
});

describe('useChangePaymentInOrder', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockIsUserLoggedIn = false;
        mockRouterPush.mockResolvedValue(true);
    });

    test('uses customer order detail redirect and non-gateway retry count for logged in user', async () => {
        mockIsUserLoggedIn = true;
        mockGetIsPaymentWithPaymentGate.mockReturnValue(false);
        mockChangePaymentInOrderMutation.mockResolvedValue({
            data: createMutationData(),
        });

        const { result } = renderHook(() => useChangePaymentInOrder());

        await act(async () => {
            await result.current.changePaymentInOrderHandler('order-uuid', 'payment-uuid', 'Bank Transfer');
        });

        expect(mockShowSuccessMessage).toHaveBeenCalledWith('Your payment has been successfully changed');
        expect(mockRouterPush).toHaveBeenCalledWith({
            pathname: '/customer/order-detail',
            query: { orderNumber: '1234567890' },
        });

        await waitFor(() => {
            expect(mockOnGtmPaymentTryEventHandler).toHaveBeenCalledWith(
                '1234567890',
                'Bank Transfer',
                true,
                undefined,
                3,
            );
        });
    });

    test('uses public order detail redirect and gateway retry count for anonymous user', async () => {
        mockIsUserLoggedIn = false;
        mockGetIsPaymentWithPaymentGate.mockReturnValue(true);
        mockChangePaymentInOrderMutation.mockResolvedValue({
            data: createMutationData({
                payment: { type: 'goPay' },
                paymentTransactionsCount: 3,
            }),
        });

        const { result } = renderHook(() => useChangePaymentInOrder());

        await act(async () => {
            await result.current.changePaymentInOrderHandler('order-uuid', 'payment-uuid', 'GoPay');
        });

        expect(mockRouterPush).toHaveBeenCalledWith('/order-detail/order-hash');

        await waitFor(() => {
            expect(mockOnGtmPaymentTryEventHandler).toHaveBeenCalledWith('1234567890', 'GoPay', true, undefined, 2);
        });
    });

    test('does not redirect or emit GTM payment try event when redirect is disabled', async () => {
        mockGetIsPaymentWithPaymentGate.mockReturnValue(false);
        mockChangePaymentInOrderMutation.mockResolvedValue({
            data: createMutationData(),
        });

        const { result } = renderHook(() => useChangePaymentInOrder());

        await act(async () => {
            await result.current.changePaymentInOrderHandler(
                'order-uuid',
                'payment-uuid',
                'Bank Transfer',
                null,
                false,
            );
        });

        expect(mockRouterPush).not.toHaveBeenCalled();
        expect(mockOnGtmPaymentTryEventHandler).not.toHaveBeenCalled();
    });

    test('shows error message and exits when mutation returns no edited order', async () => {
        mockChangePaymentInOrderMutation.mockResolvedValue({
            data: {
                ChangePaymentInOrder: null,
            },
        });

        const { result } = renderHook(() => useChangePaymentInOrder());

        await act(async () => {
            await result.current.changePaymentInOrderHandler('order-uuid', 'payment-uuid', 'Any payment');
        });

        expect(mockShowErrorMessage).toHaveBeenCalledWith('An error occurred while changing the payment');
        expect(mockShowSuccessMessage).not.toHaveBeenCalled();
        expect(mockRouterPush).not.toHaveBeenCalled();
        expect(mockOnGtmPaymentTryEventHandler).not.toHaveBeenCalled();
    });
});
