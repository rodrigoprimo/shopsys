import { ExtendedNextLink } from 'components/Basic/ExtendedNextLink/ExtendedNextLink';
import { MetaRobots } from 'components/Basic/Head/MetaRobots';
import { InfoIcon } from 'components/Basic/Icon/InfoIcon';
import { ConfirmationPageContent } from 'components/Blocks/ConfirmationPage/ConfirmationPageContent';
import { OrderCustomerInfo } from 'components/Blocks/OrderCustomerInfo/OrderCustomerInfo';
import { CommonLayout } from 'components/Layout/CommonLayout';
import { Webline } from 'components/Layout/Webline/Webline';
import { GoPayGateway } from 'components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway';
import { OrderConfirmationProducts } from 'components/Pages/OrderConfirmation/OrderConfirmationProducts';
import { OrderConfirmationStepper } from 'components/Pages/OrderConfirmation/OrderConfirmationStepper';
import { FlowTypesEnum } from 'components/Pages/OrderConfirmation/OrderConfirmationStepperFlows';
import { OrderConfirmationSummary } from 'components/Pages/OrderConfirmation/OrderConfirmationSummary';
import { RegistrationAfterOrder } from 'components/Pages/OrderConfirmation/RegistrationAfterOrder';
import { useDomainConfig } from 'components/providers/DomainConfigProvider';
import { TIDs } from 'cypress/tids';
import { useOrderDetailByHashOrUuidQuery } from 'graphql/requests/orders/queries/OrderDetailByHashOrUuidQuery.generated';
import {
    OrderSentPageContentQueryDocument,
    TypeOrderSentPageContentQueryVariables,
    useOrderSentPageContentQuery,
} from 'graphql/requests/orders/queries/OrderSentPageContentQuery.generated';
import { TypeCustomerUserRoleEnum, TypeOrderItemTypeEnum, TypePaymentTypeEnum } from 'graphql/types';
import { GtmPageType } from 'gtm/enums/GtmPageType';
import { getGtmPaymentEvent } from 'gtm/factories/getGtmPaymentEvent';
import { useGtmStaticPageViewEvent } from 'gtm/factories/useGtmStaticPageViewEvent';
import { buildPaymentAttemptKey, canEmitPaymentEvent, markPaymentEventEmitted } from 'gtm/utils/gtmPaymentEventDedup';
import {
    getGtmPendingPaymentFromLocalStorage,
    removeGtmPendingPaymentFromLocalStorage,
} from 'gtm/utils/gtmPaymentEventLocalStorage';
import { gtmSafePushEvent } from 'gtm/utils/gtmSafePushEvent';
import { useGtmPageViewEvent } from 'gtm/utils/pageViewEvents/useGtmPageViewEvent';
import Trans from 'next-translate/Trans';
import { useRouter } from 'next/router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useCurrentCart } from 'utils/cart/useCurrentCart';
import { getBasePathWithLocale } from 'utils/domain/domainUtils';
import { consumeGoPayPaymentSession, getGoPayPaymentSession } from 'utils/goPayPaymentSessionStorage';
import useTranslation from 'utils/i18n/useTranslationWrapper';
import { getServerSidePropsWrapper } from 'utils/serverSide/getServerSidePropsWrapper';
import { initServerSideProps, ServerSidePropsType } from 'utils/serverSide/initServerSideProps';
import { getInternationalizedStaticUrls } from 'utils/staticUrls/getInternationalizedStaticUrls';

export type OrderConfirmationUrlQuery = Partial<{
    orderUuid: string;
    companyNumber: string;
    orderEmail: string;
    orderPaymentType: TypePaymentTypeEnum;
    orderUrlHash?: string;
    orderPaymentStatusPageValidityHash: string;
    requiresAction?: boolean;
}>;

const OrderConfirmationPage: FC<ServerSidePropsType> = () => {
    const { t } = useTranslation();
    const router = useRouter();
    const { query } = router;
    const { fetchCart } = useCurrentCart(false);
    const { url } = useDomainConfig();
    const [isMaxTransactionCountReached, setIsMaxTransactionCountReached] = useState(false);
    const wasGtmPaymentEventFiredRef = useRef(false);
    const { orderUuid, orderPaymentType, companyNumber, orderEmail, orderUrlHash, requiresAction } =
        query as OrderConfirmationUrlQuery;

    const gtmStaticPageViewEvent = useGtmStaticPageViewEvent(GtmPageType.order_confirmation);
    useGtmPageViewEvent(gtmStaticPageViewEvent);

    const [
        { data: orderSentPageContentData, fetching: isOrderSentPageContentFetching, error: orderSentPageContentError },
    ] = useOrderSentPageContentQuery({
        variables: { orderUuid: orderUuid! },
    });

    const [{ data: orderData, fetching: isOrderFetching }] = useOrderDetailByHashOrUuidQuery({
        variables: {
            urlHash: orderUrlHash,
            uuid: orderUuid,
        },
    });

    const order = orderData?.order;

    const orderDetailUrlFromQuery = orderUrlHash
        ? getInternationalizedStaticUrls([{ url: '/order-detail/:urlHash', param: orderUrlHash }], url)[0]
        : undefined;

    const orderDetailUrl = order?.urlHash
        ? getInternationalizedStaticUrls([{ url: '/order-detail/:urlHash', param: order.urlHash }], url)[0]
        : orderDetailUrlFromQuery;
    const maxTransactionOrderDetailUrl = orderDetailUrl ?? orderDetailUrlFromQuery;

    const isFetchingData = isOrderSentPageContentFetching || isOrderFetching;
    const isOrderMissing = !order && !isFetchingData;

    const pageTitle = t('Thank you for your order');
    const pageHeading = t('Your order was created');

    const onFetchCart = useEffectEvent(() => {
        fetchCart();
    });

    useEffect(() => {
        onFetchCart();
    }, []);

    useEffect(() => {
        if (orderPaymentType !== TypePaymentTypeEnum.GoPay || !orderUuid) {
            return;
        }

        const session = consumeGoPayPaymentSession(url);

        if (!session || session.orderUuid !== orderUuid) {
            return;
        }

        const [orderPaymentConfirmationUrl] = getInternationalizedStaticUrls(['/order-payment-confirmation'], url);

        router.replace({
            pathname: orderPaymentConfirmationUrl,
            query: {
                orderIdentifier: session.orderUuid,
                ...(session.orderUrlHash ? { orderUrlHash: session.orderUrlHash } : {}),
                orderPaymentStatusPageValidityHash: session.orderPaymentStatusPageValidityHash,
            },
        });
    }, []);

    useEffect(() => {
        if (!order || wasGtmPaymentEventFiredRef.current) {
            return;
        }

        const isGoPayRedirectExpected = (() => {
            if (orderPaymentType !== TypePaymentTypeEnum.GoPay || !orderUuid) {
                return false;
            }

            const session = getGoPayPaymentSession(url);

            return !!session && session.orderUuid === orderUuid;
        })();
        if (isGoPayRedirectExpected) {
            return;
        }

        const pendingPayment = getGtmPendingPaymentFromLocalStorage(url);
        if (!pendingPayment || pendingPayment.orderUuid !== orderUuid) {
            return;
        }

        const { hasPaymentInProcess, isPaid, number, payment, paymentTransactionsCount } = order;

        if (hasPaymentInProcess && !isPaid) {
            return;
        }

        const paymentRetryCount = Math.max(0, paymentTransactionsCount - 1);
        const paymentAttemptKey = buildPaymentAttemptKey({
            orderUuid: pendingPayment.orderUuid,
            paymentRetryCount,
        });

        if (!canEmitPaymentEvent('final', paymentAttemptKey)) {
            removeGtmPendingPaymentFromLocalStorage();
            wasGtmPaymentEventFiredRef.current = true;

            return;
        }

        const gtmPaymentEvent = getGtmPaymentEvent(number, payment.name, isPaid, paymentRetryCount);
        gtmSafePushEvent(gtmPaymentEvent);
        markPaymentEventEmitted('final', paymentAttemptKey);
        removeGtmPendingPaymentFromLocalStorage();
        wasGtmPaymentEventFiredRef.current = true;
    }, [order, orderPaymentType, orderUuid, url]);

    const stepperFlow =
        order?.hasExternalPayment && order.isPaid ? FlowTypesEnum.PaymentSuccess : FlowTypesEnum.PaymentAwaiting;

    const orderPayment = order?.items.find((item) => item.type === TypeOrderItemTypeEnum.Payment);
    const orderTransport = order?.items.find((item) => item.type === TypeOrderItemTypeEnum.Transport);
    const maxTransactionCountReachedContent = maxTransactionOrderDetailUrl ? (
        <Trans
            i18nKey="Max transaction count reached. Please go to the <link>order detail page</link> and pay with another method."
            components={{
                link: (
                    <ExtendedNextLink
                        href={maxTransactionOrderDetailUrl}
                        type="orderDetail"
                        aria-label={t('Go to order detail page', {
                            ns: 'accessibility',
                        })}
                    />
                ),
            }}
        />
    ) : (
        t('Max transaction count reached. Please go to the order detail page and pay with another method.')
    );

    return (
        <>
            <MetaRobots content="noindex" />

            <CommonLayout isFetchingData={isFetchingData} pageTypeOverride="order-confirmation" title={pageTitle}>
                <Webline tid={TIDs.pages_orderconfirmation}>
                    <ConfirmationPageContent
                        content={orderSentPageContentData?.orderSentPageContent}
                        error={orderSentPageContentError}
                        heading={pageHeading}
                        headingClassName={undefined}
                        orderDetailUrl={orderDetailUrl}
                    >
                        {!!order && orderPaymentType === TypePaymentTypeEnum.GoPay && (
                            <div className="mt-4">
                                {isMaxTransactionCountReached ? (
                                    maxTransactionCountReachedContent
                                ) : (
                                    <GoPayGateway
                                        initialButtonText={t('Repeat payment')}
                                        orderNumber={order.number}
                                        orderUrlHash={orderUrlHash || order.urlHash}
                                        orderUuid={order.uuid}
                                        paymentName={order.payment.name}
                                        paymentTransactionsCount={order.paymentTransactionsCount}
                                        requiresAction={requiresAction}
                                        onMaxTransactionCountReached={() => setIsMaxTransactionCountReached(true)}
                                    />
                                )}
                            </div>
                        )}
                    </ConfirmationPageContent>

                    {isOrderMissing && (
                        <div className="bg-toast-bg-warning border-toast-border-warning mt-6 flex items-center gap-2 rounded-xl border-1 p-5">
                            <InfoIcon className="text-icon-warning size-5" />
                            <p className="text-sm">
                                {orderDetailUrlFromQuery ? (
                                    <Trans
                                        i18nKey="We couldn't display the order confirmation details. <link>View order details</link>"
                                        components={{
                                            link: (
                                                <ExtendedNextLink
                                                    aria-label={t('Go to order detail page', { ns: 'accessibility' })}
                                                    href={orderDetailUrlFromQuery}
                                                    type="orderDetail"
                                                />
                                            ),
                                        }}
                                    />
                                ) : (
                                    t(
                                        "We couldn't display the order confirmation details. Check your email for order details.",
                                    )
                                )}
                            </p>
                        </div>
                    )}

                    {!!order && (
                        <>
                            <OrderConfirmationStepper flow={stepperFlow} />

                            <div className="vl:grid-cols-3 vl:gap-10 grid gap-4">
                                <div className="vl:col-span-2 vl:flex-col flex flex-col-reverse gap-4">
                                    <OrderCustomerInfo order={order} />

                                    <RegistrationAfterOrder
                                        companyNumber={companyNumber}
                                        orderEmail={orderEmail || order.email}
                                        orderUrlHash={orderUrlHash}
                                        orderUuid={orderUuid}
                                    />
                                </div>

                                <div className="vl:col-span-1 flex flex-1 flex-col gap-2.5">
                                    <OrderConfirmationProducts items={order.items} />

                                    <OrderConfirmationSummary
                                        promoCode={order.promoCode}
                                        totalPrice={order.totalPrice}
                                        payment={{
                                            name: orderPayment?.name ?? order.payment.name,
                                            price:
                                                orderPayment?.totalPrice.priceWithVat ??
                                                order.payment.price.priceWithVat,
                                        }}
                                        transport={{
                                            name: orderTransport?.name ?? order.transport.name,
                                            price:
                                                orderTransport?.totalPrice.priceWithVat ??
                                                order.transport.price.priceWithVat,
                                        }}
                                    />
                                </div>
                            </div>
                        </>
                    )}
                </Webline>
            </CommonLayout>
        </>
    );
};

export const getServerSideProps = getServerSidePropsWrapper(({ redisClient, domainConfig, t }) => async (context) => {
    const { orderUuid, orderEmail } = context.query as OrderConfirmationUrlQuery;

    if (!orderUuid || !orderEmail) {
        return {
            redirect: {
                destination: getBasePathWithLocale(
                    getInternationalizedStaticUrls(['/cart'], domainConfig.url)[0],
                    context,
                ),
                statusCode: 301,
            },
        };
    }

    return initServerSideProps<TypeOrderSentPageContentQueryVariables>({
        context,
        authenticationConfig: {
            authorizedRoles: [TypeCustomerUserRoleEnum.RoleApiCartAndOrderCreation],
        },
        prefetchedQueries: [
            {
                query: OrderSentPageContentQueryDocument,
                variables: { orderUuid },
            },
        ],
        redisClient,
        domainConfig,
        t,
    });
});

export default OrderConfirmationPage;
