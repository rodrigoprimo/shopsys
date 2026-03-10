import { MetaRobots } from 'components/Basic/Head/MetaRobots';
import { CommonLayout } from 'components/Layout/CommonLayout';
import { CartContent } from 'components/Pages/Cart/CartContent';
import { EmptyCart } from 'components/Pages/Cart/EmptyCart';
import { useDomainConfig } from 'components/providers/DomainConfigProvider';
import { TypeCustomerUserRoleEnum } from 'graphql/types';
import { GtmPageType } from 'gtm/enums/GtmPageType';
import { useGtmStaticPageViewEvent } from 'gtm/factories/useGtmStaticPageViewEvent';
import { useGtmCartViewEvent } from 'gtm/utils/pageViewEvents/useGtmCartViewEvent';
import { useGtmPageViewEvent } from 'gtm/utils/pageViewEvents/useGtmPageViewEvent';
import { useRouter } from 'next/router';
import { useEffect } from 'react';
import { useCurrentCart } from 'utils/cart/useCurrentCart';
import { getGoPayPaymentSession } from 'utils/goPayPaymentSessionStorage';
import useTranslation from 'utils/i18n/useTranslationWrapper';
import { getServerSidePropsWrapper } from 'utils/serverSide/getServerSidePropsWrapper';
import { initServerSideProps, ServerSidePropsType } from 'utils/serverSide/initServerSideProps';
import { getInternationalizedStaticUrls } from 'utils/staticUrls/getInternationalizedStaticUrls';

const CartPage: FC<ServerSidePropsType> = () => {
    const { t } = useTranslation();
    const { cart, isCartFetchingOrUnavailable } = useCurrentCart();
    const { url } = useDomainConfig();
    const router = useRouter();
    const [orderPaymentConfirmationUrl] = getInternationalizedStaticUrls(['/order-payment-confirmation'], url);

    const gtmStaticPageViewEvent = useGtmStaticPageViewEvent(GtmPageType.cart);
    useGtmPageViewEvent(gtmStaticPageViewEvent);
    useGtmCartViewEvent(gtmStaticPageViewEvent);

    useEffect(() => {
        if (isCartFetchingOrUnavailable || !!cart?.items.length) {
            return;
        }

        const goPaySession = getGoPayPaymentSession(url);
        if (!goPaySession) {
            return;
        }

        router.replace({
            pathname: orderPaymentConfirmationUrl,
            query: {
                orderIdentifier: goPaySession.orderUuid,
                ...(goPaySession.orderUrlHash ? { orderUrlHash: goPaySession.orderUrlHash } : {}),
                orderPaymentStatusPageValidityHash: goPaySession.orderPaymentStatusPageValidityHash,
            },
        });
    }, [cart?.items.length, isCartFetchingOrUnavailable, orderPaymentConfirmationUrl, router, url]);

    return (
        <>
            <MetaRobots content="noindex" />

            <CommonLayout
                isFetchingData={isCartFetchingOrUnavailable}
                pageTypeOverride="cart"
                title={t('Shopping cart')}
            >
                {cart?.items.length ? <CartContent cart={cart} /> : <EmptyCart />}
            </CommonLayout>
        </>
    );
};

export const getServerSideProps = getServerSidePropsWrapper(
    ({ redisClient, domainConfig, t }) =>
        async (context) =>
            initServerSideProps({
                context,
                redisClient,
                domainConfig,
                t,
                authenticationConfig: {
                    authorizedRoles: [TypeCustomerUserRoleEnum.RoleApiCartAndOrderCreation],
                },
            }),
);

export default CartPage;
