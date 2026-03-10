import { MetaRobots } from 'components/Basic/Head/MetaRobots';
import { OrderDetailByHashPageContent } from 'components/Pages/Customer/OrderDetail/OrderDetailByHashPageContent';
import { Error404Content } from 'components/Pages/ErrorPage/Error404Content';
import { useDomainConfig } from 'components/providers/DomainConfigProvider';
import { TypeBreadcrumbFragment } from 'graphql/requests/breadcrumbs/fragments/BreadcrumbFragment.generated';
import { useUpdatePaymentStatusMutation } from 'graphql/requests/orders/mutations/UpdatePaymentStatusMutation.generated';
import {
    OrderAvailablePaymentsQueryDocument,
    TypeOrderAvailablePaymentsQueryVariables,
} from 'graphql/requests/orders/queries/OrderAvailablePaymentsQuery.generated';
import {
    OrderDetailByHashQueryDocument,
    TypeOrderDetailByHashQuery,
    TypeOrderDetailByHashQueryVariables,
    useOrderDetailByHashQuery,
} from 'graphql/requests/orders/queries/OrderDetailByHashQuery.generated';
import { useRouter } from 'next/router';
import { useEffect, useRef } from 'react';
import { OperationResult } from 'urql';
import { createClient } from 'urql/createClient';
import { getBasePathWithLocale } from 'utils/domain/domainUtils';
import useTranslation from 'utils/i18n/useTranslationWrapper';
import { getStringFromUrlQuery } from 'utils/parsing/getStringFromUrlQuery';
import { getServerSidePropsWrapper } from 'utils/serverSide/getServerSidePropsWrapper';
import { initServerSideProps } from 'utils/serverSide/initServerSideProps';
import { getInternationalizedStaticUrls } from 'utils/staticUrls/getInternationalizedStaticUrls';

const OrderDetailByHashPage: FC = () => {
    const { t } = useTranslation();
    const { url } = useDomainConfig();
    const router = useRouter();
    const orderHash = getStringFromUrlQuery(router.query.urlHash);
    const [{ data: orderData, fetching: isOrderFetching }, reexecuteOrderDetailQuery] = useOrderDetailByHashQuery({
        variables: { urlHash: orderHash },
    });
    const [, updatePaymentStatusMutation] = useUpdatePaymentStatusMutation();
    const wasPaymentStatusRefreshAttemptedRef = useRef(false);
    const order = orderData?.order ?? undefined;
    const isOrderDataFetching = isOrderFetching && !order;

    useEffect(() => {
        if (
            wasPaymentStatusRefreshAttemptedRef.current ||
            !order ||
            !order.hasExternalPayment ||
            order.isPaid ||
            !order.hasPaymentInProcess
        ) {
            return;
        }

        wasPaymentStatusRefreshAttemptedRef.current = true;

        void updatePaymentStatusMutation({
            orderUuid: order.uuid,
        }).then(() => {
            reexecuteOrderDetailQuery({ requestPolicy: 'network-only' });
        });
    }, [order, reexecuteOrderDetailQuery, updatePaymentStatusMutation]);

    const [customerOrdersUrl] = getInternationalizedStaticUrls(['/customer/orders'], url);
    const breadcrumbs: TypeBreadcrumbFragment[] = [
        { __typename: 'Link', name: t('My orders'), slug: customerOrdersUrl },
    ];
    const isOrderMissing = !isOrderDataFetching && !order;

    return (
        <>
            <MetaRobots content="noindex" />
            {isOrderMissing ? (
                <Error404Content />
            ) : (
                <OrderDetailByHashPageContent
                    breadcrumbs={breadcrumbs}
                    isOrderDataFetching={isOrderDataFetching}
                    order={order}
                />
            )}
        </>
    );
};

export const getServerSideProps = getServerSidePropsWrapper(
    ({ redisClient, domainConfig, t, ssrExchange }) =>
        async (context) => {
            if (typeof context.params?.urlHash !== 'string') {
                return {
                    redirect: {
                        destination: getBasePathWithLocale('/', context),
                        statusCode: 301,
                    },
                };
            }

            const client = createClient({
                t,
                ssrExchange,
                domainConfig,
                redisClient,
                context,
            });

            const orderResponse: OperationResult<TypeOrderDetailByHashQuery, TypeOrderDetailByHashQueryVariables> =
                await client!
                    .query(OrderDetailByHashQueryDocument, {
                        urlHash: context.params.urlHash,
                    })
                    .toPromise();

            const orderUuid = orderResponse.data?.order?.uuid;

            return initServerSideProps<TypeOrderAvailablePaymentsQueryVariables>({
                prefetchedQueries: orderUuid
                    ? [
                          {
                              query: OrderAvailablePaymentsQueryDocument,
                              variables: { orderUuid: orderUuid },
                          },
                      ]
                    : [],
                context,
                client,
                ssrExchange,
                domainConfig,
            });
        },
);

export default OrderDetailByHashPage;
