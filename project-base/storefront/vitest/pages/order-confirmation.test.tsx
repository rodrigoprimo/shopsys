import { render, waitFor } from '@testing-library/react';
import { TypeOrderItemTypeEnum, TypePaymentTypeEnum } from 'graphql/types';
import OrderConfirmationPage from 'pages/order-confirmation';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mockRouterReplace = vi.fn();
const mockFetchCart = vi.fn();
const mockGetGtmPendingPaymentFromLocalStorage = vi.fn();
const mockRemoveGtmPendingPaymentFromLocalStorage = vi.fn();
const mockGetGtmPaymentEvent = vi.fn();
const mockGtmSafePushEvent = vi.fn();
const mockConsumeGoPayPaymentSession = vi.fn();
const mockGetGoPayPaymentSession = vi.fn();
const mockBuildPaymentAttemptKey = vi.fn();
const mockCanEmitPaymentEvent = vi.fn();
const mockMarkPaymentEventEmitted = vi.fn();

let mockRouterQuery: Record<string, unknown> = {};
let mockOrderHasPaymentInProcess = false;

const renderOrderConfirmationPage = () => render(<OrderConfirmationPage {...({} as any)} />);

const createMockOrder = () =>
    ({
        uuid: 'order-uuid',
        urlHash: 'order-hash',
        email: 'customer@example.com',
        number: '1234567890',
        payment: {
            name: 'GoPay - Payment by Card',
            price: { priceWithVat: '10.00' },
        },
        paymentTransactionsCount: 3,
        isPaid: false,
        hasPaymentInProcess: mockOrderHasPaymentInProcess,
        hasExternalPayment: true,
        items: [
            {
                type: TypeOrderItemTypeEnum.Payment,
                name: 'GoPay - Payment by Card',
                totalPrice: { priceWithVat: '10.00' },
            },
            { type: TypeOrderItemTypeEnum.Transport, name: 'PPL', totalPrice: { priceWithVat: '5.00' } },
        ],
        transport: {
            name: 'PPL',
            price: { priceWithVat: '5.00' },
        },
        promoCode: null,
        totalPrice: { priceWithVat: '100.00' },
    }) as any;

vi.mock('utils/i18n/useTranslationWrapper', () => ({
    default: () => ({
        t: (text: string) => text,
    }),
}));

vi.mock('next/router', () => ({
    useRouter: () => ({
        query: mockRouterQuery,
        replace: (...args: unknown[]) => mockRouterReplace(...args),
    }),
}));

vi.mock('components/providers/DomainConfigProvider', () => ({
    useDomainConfig: () => ({
        url: 'http://127.0.0.1:8000',
    }),
}));

vi.mock('utils/cart/useCurrentCart', () => ({
    useCurrentCart: () => ({
        fetchCart: (...args: unknown[]) => mockFetchCart(...args),
    }),
}));

vi.mock('graphql/requests/orders/queries/OrderSentPageContentQuery.generated', () => ({
    useOrderSentPageContentQuery: () => [
        {
            data: {
                orderSentPageContent: 'Order sent content',
            },
            fetching: false,
            error: undefined,
        },
    ],
    OrderSentPageContentQueryDocument: {},
}));

vi.mock('graphql/requests/orders/queries/OrderDetailByHashOrUuidQuery.generated', () => ({
    useOrderDetailByHashOrUuidQuery: () => [
        {
            data: {
                order: createMockOrder(),
            },
            fetching: false,
        },
    ],
}));

vi.mock('gtm/factories/useGtmStaticPageViewEvent', () => ({
    useGtmStaticPageViewEvent: () => ({}),
}));

vi.mock('gtm/utils/pageViewEvents/useGtmPageViewEvent', () => ({
    useGtmPageViewEvent: vi.fn(),
}));

vi.mock('gtm/factories/getGtmPaymentEvent', () => ({
    getGtmPaymentEvent: (...args: unknown[]) => mockGetGtmPaymentEvent(...args),
}));

vi.mock('gtm/utils/gtmPaymentEventLocalStorage', () => ({
    getGtmPendingPaymentFromLocalStorage: (...args: unknown[]) => mockGetGtmPendingPaymentFromLocalStorage(...args),
    removeGtmPendingPaymentFromLocalStorage: () => mockRemoveGtmPendingPaymentFromLocalStorage(),
}));

vi.mock('gtm/utils/gtmSafePushEvent', () => ({
    gtmSafePushEvent: (...args: unknown[]) => mockGtmSafePushEvent(...args),
}));

vi.mock('gtm/utils/gtmPaymentEventDedup', () => ({
    buildPaymentAttemptKey: (...args: unknown[]) => mockBuildPaymentAttemptKey(...args),
    canEmitPaymentEvent: (...args: unknown[]) => mockCanEmitPaymentEvent(...args),
    markPaymentEventEmitted: (...args: unknown[]) => mockMarkPaymentEventEmitted(...args),
}));

vi.mock('utils/goPayPaymentSessionStorage', () => ({
    consumeGoPayPaymentSession: (...args: unknown[]) => mockConsumeGoPayPaymentSession(...args),
    getGoPayPaymentSession: (...args: unknown[]) => mockGetGoPayPaymentSession(...args),
}));

vi.mock('utils/staticUrls/getInternationalizedStaticUrls', () => ({
    getInternationalizedStaticUrls: (urls: unknown[]) =>
        urls.map((url) => {
            if (typeof url === 'string') {
                return url;
            }

            return '/order-detail/mock-hash';
        }),
}));

vi.mock('components/Layout/CommonLayout', () => ({
    CommonLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('components/Layout/Webline/Webline', () => ({
    Webline: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('components/Blocks/ConfirmationPage/ConfirmationPageContent', () => ({
    ConfirmationPageContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway', () => ({
    GoPayGateway: () => <div>GoPayGateway</div>,
}));

vi.mock('components/Basic/ExtendedNextLink/ExtendedNextLink', () => ({
    ExtendedNextLink: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

vi.mock('components/Basic/Head/MetaRobots', () => ({
    MetaRobots: () => null,
}));

vi.mock('components/Basic/Icon/InfoIcon', () => ({
    InfoIcon: () => null,
}));

vi.mock('components/Blocks/OrderCustomerInfo/OrderCustomerInfo', () => ({
    OrderCustomerInfo: () => null,
}));

vi.mock('components/Pages/OrderConfirmation/OrderConfirmationProducts', () => ({
    OrderConfirmationProducts: () => null,
}));

vi.mock('components/Pages/OrderConfirmation/OrderConfirmationStepper', () => ({
    OrderConfirmationStepper: () => null,
}));

vi.mock('components/Pages/OrderConfirmation/OrderConfirmationStepperFlows', () => ({
    FlowTypesEnum: {
        PaymentSuccess: 'PaymentSuccess',
        PaymentAwaiting: 'PaymentAwaiting',
    },
}));

vi.mock('components/Pages/OrderConfirmation/OrderConfirmationSummary', () => ({
    OrderConfirmationSummary: () => null,
}));

vi.mock('components/Pages/OrderConfirmation/RegistrationAfterOrder', () => ({
    RegistrationAfterOrder: () => null,
}));

vi.mock('next-translate/Trans', () => ({
    default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('utils/serverSide/getServerSidePropsWrapper', () => ({
    getServerSidePropsWrapper: () => () => async () => ({ props: {} }),
}));

vi.mock('utils/serverSide/initServerSideProps', () => ({
    initServerSideProps: vi.fn(),
}));

vi.mock('utils/domain/domainUtils', () => ({
    getBasePathWithLocale: vi.fn(),
}));

describe('order-confirmation page', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockOrderHasPaymentInProcess = false;
        mockRouterReplace.mockResolvedValue(true);
        mockGetGtmPendingPaymentFromLocalStorage.mockReturnValue(null);
        mockConsumeGoPayPaymentSession.mockReturnValue(null);
        mockGetGoPayPaymentSession.mockReturnValue(null);
        mockGetGtmPaymentEvent.mockReturnValue({ event: 'payment' });
        mockBuildPaymentAttemptKey.mockReturnValue('attempt-key');
        mockCanEmitPaymentEvent.mockReturnValue(true);
        mockRouterQuery = {
            orderUuid: 'order-uuid',
            orderEmail: 'customer@example.com',
            orderUrlHash: 'order-hash',
        };
    });

    test('redirects GoPay order to order-payment-confirmation when matching payment session exists', async () => {
        mockRouterQuery = {
            ...mockRouterQuery,
            orderPaymentType: TypePaymentTypeEnum.GoPay,
        };
        mockConsumeGoPayPaymentSession.mockReturnValue({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'validity-hash',
        });
        mockGetGoPayPaymentSession.mockReturnValue({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'validity-hash',
        });
        mockGetGtmPendingPaymentFromLocalStorage.mockReturnValue({
            orderUuid: 'order-uuid',
            orderNumber: '1234567890',
            paymentName: 'GoPay - Payment by Card',
            timestamp: Date.now(),
        });

        renderOrderConfirmationPage();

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

        expect(mockGetGtmPaymentEvent).not.toHaveBeenCalled();
        expect(mockGtmSafePushEvent).not.toHaveBeenCalled();
        expect(mockRemoveGtmPendingPaymentFromLocalStorage).not.toHaveBeenCalled();
    });

    test('fires GTM payment event once from pending payment and removes pending storage', async () => {
        mockGetGtmPendingPaymentFromLocalStorage.mockReturnValue({
            orderUuid: 'order-uuid',
            orderNumber: '1234567890',
            paymentName: 'GoPay - Payment by Card',
            timestamp: Date.now(),
        });

        const { rerender } = renderOrderConfirmationPage();

        await waitFor(() => {
            expect(mockGetGtmPaymentEvent).toHaveBeenCalledWith('1234567890', 'GoPay - Payment by Card', false, 2);
        });

        expect(mockGtmSafePushEvent).toHaveBeenCalledTimes(1);
        expect(mockRemoveGtmPendingPaymentFromLocalStorage).toHaveBeenCalledTimes(1);
        expect(mockMarkPaymentEventEmitted).toHaveBeenCalledWith('final', 'attempt-key');

        rerender(<OrderConfirmationPage {...({} as any)} />);

        expect(mockGetGtmPaymentEvent).toHaveBeenCalledTimes(1);
        expect(mockGtmSafePushEvent).toHaveBeenCalledTimes(1);
    });

    test('does not emit duplicate final event when attempt was already handled', async () => {
        mockCanEmitPaymentEvent.mockReturnValue(false);
        mockGetGtmPendingPaymentFromLocalStorage.mockReturnValue({
            orderUuid: 'order-uuid',
            orderNumber: '1234567890',
            paymentName: 'GoPay - Payment by Card',
            timestamp: Date.now(),
        });

        renderOrderConfirmationPage();

        await waitFor(() => {
            expect(mockRemoveGtmPendingPaymentFromLocalStorage).toHaveBeenCalledTimes(1);
        });

        expect(mockGetGtmPaymentEvent).not.toHaveBeenCalled();
        expect(mockGtmSafePushEvent).not.toHaveBeenCalled();
        expect(mockMarkPaymentEventEmitted).not.toHaveBeenCalled();
    });

    test('does not emit final event while payment is still in process', async () => {
        mockOrderHasPaymentInProcess = true;
        mockGetGtmPendingPaymentFromLocalStorage.mockReturnValue({
            orderUuid: 'order-uuid',
            orderNumber: '1234567890',
            paymentName: 'GoPay - Payment by Card',
            timestamp: Date.now(),
        });

        renderOrderConfirmationPage();

        await waitFor(() => {
            expect(mockGetGtmPendingPaymentFromLocalStorage).toHaveBeenCalledTimes(1);
        });

        expect(mockGetGtmPaymentEvent).not.toHaveBeenCalled();
        expect(mockGtmSafePushEvent).not.toHaveBeenCalled();
        expect(mockMarkPaymentEventEmitted).not.toHaveBeenCalled();
        expect(mockRemoveGtmPendingPaymentFromLocalStorage).not.toHaveBeenCalled();
    });
});
