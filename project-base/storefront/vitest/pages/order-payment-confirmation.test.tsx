import { render, waitFor } from '@testing-library/react';
import OrderPaymentConfirmationPage from 'pages/order-payment-confirmation';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mockRouterReplace = vi.fn();
const mockConsumeGoPayPaymentSession = vi.fn();
const mockUseUpdatePaymentStatus = vi.fn();
const mockUseOrderDetailByHashOrUuidQuery = vi.fn();
const mockUseOrderPaymentPageContentQuery = vi.fn();

let mockRouterQuery: Record<string, unknown> = {};

const renderOrderPaymentConfirmationPage = () => render(<OrderPaymentConfirmationPage {...({} as any)} />);

vi.mock('utils/i18n/useTranslationWrapper', () => ({
    default: () => ({
        t: (text: string) => text,
    }),
}));

vi.mock('next/router', () => ({
    useRouter: () => ({
        query: mockRouterQuery,
        isReady: true,
        replace: (...args: unknown[]) => mockRouterReplace(...args),
    }),
}));

vi.mock('components/providers/DomainConfigProvider', () => ({
    useDomainConfig: () => ({
        url: 'http://127.0.0.1:8000',
    }),
}));

vi.mock('utils/goPayPaymentSessionStorage', () => ({
    consumeGoPayPaymentSession: (...args: unknown[]) => mockConsumeGoPayPaymentSession(...args),
}));

vi.mock('components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils', async (importOriginal) => {
    const actual =
        await importOriginal<typeof import('components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils')>();

    return {
        ...actual,
        useUpdatePaymentStatus: (...args: unknown[]) => mockUseUpdatePaymentStatus(...args),
        getPaymentSessionExpiredErrorMessage: () => '',
    };
});

vi.mock('graphql/requests/orders/queries/OrderDetailByHashOrUuidQuery.generated', () => ({
    useOrderDetailByHashOrUuidQuery: (...args: unknown[]) => {
        mockUseOrderDetailByHashOrUuidQuery(...args);

        return [
            {
                data: {
                    order: {
                        uuid: 'order-uuid',
                        email: 'customer@example.com',
                        urlHash: 'order-hash',
                        number: '1234567890',
                        hasPaymentInProcess: false,
                        hasExternalPayment: true,
                        isPaid: false,
                        paymentTransactionsCount: 2,
                        lastExternalPaymentUrl: null,
                        payment: {
                            name: 'GoPay - Payment by Card',
                            price: { priceWithVat: '10.00' },
                        },
                        transport: {
                            name: 'PPL',
                            price: { priceWithVat: '5.00' },
                        },
                        items: [],
                        promoCode: null,
                        totalPrice: { priceWithVat: '100.00' },
                    },
                },
                fetching: false,
                error: undefined,
            },
        ];
    },
}));

vi.mock('graphql/requests/orders/queries/OrderPaymentPageContentQuery.generated', () => ({
    useOrderPaymentPageContentQuery: (...args: unknown[]) => {
        mockUseOrderPaymentPageContentQuery(...args);

        return [
            {
                data: {
                    orderPaymentPageContent: {
                        status: 'FAILED',
                    },
                },
                fetching: false,
                error: undefined,
            },
        ];
    },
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

vi.mock('components/Pages/Order/PaymentConfirmation/PaymentStatus', () => ({
    PaymentStatus: () => null,
}));

vi.mock('components/Pages/Order/PaymentConfirmation/ShowPaymentInstructionButton', () => ({
    ShowPaymentInstructionButton: () => null,
}));

vi.mock('components/Pages/OrderConfirmation/OrderConfirmationProducts', () => ({
    OrderConfirmationProducts: () => null,
}));

vi.mock('components/Pages/OrderConfirmation/OrderConfirmationStepper', () => ({
    OrderConfirmationStepper: () => null,
}));

vi.mock('components/Pages/OrderConfirmation/OrderConfirmationStepperFlows', () => ({
    FlowTypesEnum: {
        PaymentInProcess: 'PaymentInProcess',
        PaymentSuccess: 'PaymentSuccess',
        PaymentFailed: 'PaymentFailed',
    },
}));

vi.mock('components/Pages/OrderConfirmation/OrderConfirmationSummary', () => ({
    OrderConfirmationSummary: () => null,
}));

vi.mock('components/Pages/OrderConfirmation/RegistrationAfterOrder', () => ({
    RegistrationAfterOrder: () => null,
}));

vi.mock('components/Blocks/OrderCustomerInfo/OrderCustomerInfo', () => ({
    OrderCustomerInfo: () => null,
}));

vi.mock('components/PaymentsInOrderSelect/PaymentsInOrderSelect', () => ({
    PaymentsInOrderSelect: () => null,
}));

vi.mock('components/Basic/Head/MetaRobots', () => ({
    MetaRobots: () => null,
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

describe('order-payment-confirmation page', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRouterReplace.mockResolvedValue(true);
        mockUseUpdatePaymentStatus.mockReturnValue({
            paymentStatusData: {
                UpdatePaymentStatus: {
                    number: '1234567890',
                },
            },
            isPollingExhausted: false,
        });
        mockConsumeGoPayPaymentSession.mockReturnValue(null);
        mockRouterQuery = {
            orderIdentifier: 'order-uuid',
            orderUrlHash: 'order-hash',
        };
    });

    test('recovers missing validity hash from GoPay session and replaces URL', async () => {
        mockConsumeGoPayPaymentSession.mockReturnValue({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'validity-hash',
        });

        renderOrderPaymentConfirmationPage();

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

    test('does not try session recovery when validity hash is already present in URL', async () => {
        mockRouterQuery = {
            ...mockRouterQuery,
            orderPaymentStatusPageValidityHash: 'hash-from-url',
        };
        mockConsumeGoPayPaymentSession.mockReturnValue({
            orderUuid: 'order-uuid',
            orderUrlHash: 'order-hash',
            orderPaymentStatusPageValidityHash: 'session-hash',
        });

        renderOrderPaymentConfirmationPage();

        await waitFor(() => {
            expect(mockRouterReplace).not.toHaveBeenCalled();
        });
    });

    test('sanitizes orderEmail from URL query when present', async () => {
        mockRouterQuery = {
            ...mockRouterQuery,
            orderEmail: 'customer@example.com',
            orderPaymentStatusPageValidityHash: 'hash-from-url',
        };

        renderOrderPaymentConfirmationPage();

        await waitFor(() => {
            expect(mockRouterReplace).toHaveBeenCalledWith(
                {
                    pathname: '/order-payment-confirmation',
                    query: {
                        orderIdentifier: 'order-uuid',
                        orderUrlHash: 'order-hash',
                        orderPaymentStatusPageValidityHash: 'hash-from-url',
                    },
                },
                undefined,
                { shallow: true },
            );
        });
    });

    test('sanitizes orderEmail and removes empty orderUrlHash from URL query', async () => {
        mockRouterQuery = {
            orderIdentifier: 'order-uuid',
            orderUrlHash: '',
            orderEmail: 'customer@example.com',
            orderPaymentStatusPageValidityHash: 'hash-from-url',
        };

        renderOrderPaymentConfirmationPage();

        await waitFor(() => {
            expect(mockRouterReplace).toHaveBeenCalledWith(
                {
                    pathname: '/order-payment-confirmation',
                    query: {
                        orderIdentifier: 'order-uuid',
                        orderPaymentStatusPageValidityHash: 'hash-from-url',
                    },
                },
                undefined,
                { shallow: true },
            );
        });
    });

    test('uses urlHash from payment status mutation when URL hash is missing', async () => {
        mockRouterQuery = {
            orderIdentifier: 'order-uuid',
            orderUrlHash: '',
            orderPaymentStatusPageValidityHash: 'hash-from-url',
        };
        mockUseUpdatePaymentStatus.mockReturnValue({
            paymentStatusData: {
                UpdatePaymentStatus: {
                    number: '1234567890',
                    urlHash: 'hash-from-payment-status',
                },
            },
            isPollingExhausted: false,
        });

        renderOrderPaymentConfirmationPage();

        await waitFor(() => {
            expect(mockUseOrderDetailByHashOrUuidQuery).toHaveBeenCalledWith({
                variables: {
                    urlHash: 'hash-from-payment-status',
                    uuid: undefined,
                },
                requestPolicy: 'network-only',
                pause: false,
            });
        });
    });

    test('sanitizes empty orderUrlHash from URL independently of orderEmail', async () => {
        mockRouterQuery = {
            orderIdentifier: 'order-uuid',
            orderUrlHash: '',
            orderPaymentStatusPageValidityHash: 'hash-from-url',
        };

        renderOrderPaymentConfirmationPage();

        await waitFor(() => {
            expect(mockRouterReplace).toHaveBeenCalledWith(
                {
                    pathname: '/order-payment-confirmation',
                    query: {
                        orderIdentifier: 'order-uuid',
                        orderPaymentStatusPageValidityHash: 'hash-from-url',
                    },
                },
                undefined,
                { shallow: true },
            );
        });
    });
});
