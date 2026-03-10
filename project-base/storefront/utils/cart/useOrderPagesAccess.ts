import { useCurrentCart } from './useCurrentCart';
import { useDomainConfig } from 'components/providers/DomainConfigProvider';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { usePersistStore } from 'store/usePersistStore';
import { consumeGoPayPaymentSession } from 'utils/goPayPaymentSessionStorage';
import { getInternationalizedStaticUrls } from 'utils/staticUrls/getInternationalizedStaticUrls';

export const useOrderPagesAccess = (page: 'transport-and-payment' | 'contact-information') => {
    const router = useRouter();
    const { cart, isCartFetchingOrUnavailable } = useCurrentCart();
    const authLoading = usePersistStore((s) => s.authLoading);
    const { url } = useDomainConfig();
    const [canContentBeDisplayed, setCanContentBeDisplayed] = useState<boolean | undefined>(undefined);
    const [cartUrl, transportAndPaymentUrl, orderPaymentConfirmationUrl] = getInternationalizedStaticUrls(
        ['/cart', '/order/transport-and-payment', '/order-payment-confirmation'],
        url,
    );

    useEffect(() => {
        if (!isCartFetchingOrUnavailable) {
            if (cart === null || !cart?.items.length) {
                setCanContentBeDisplayed(false);
                const goPaySession = consumeGoPayPaymentSession(url);

                if (goPaySession) {
                    router.replace({
                        pathname: orderPaymentConfirmationUrl,
                        query: {
                            orderIdentifier: goPaySession.orderUuid,
                            ...(goPaySession.orderUrlHash ? { orderUrlHash: goPaySession.orderUrlHash } : {}),
                            orderPaymentStatusPageValidityHash: goPaySession.orderPaymentStatusPageValidityHash,
                        },
                    });

                    return;
                }

                router.replace(cartUrl);
            } else if (page === 'contact-information' && (!cart.transport || !cart.payment)) {
                setCanContentBeDisplayed(false);
                router.replace(transportAndPaymentUrl);
            } else {
                setCanContentBeDisplayed(true);
            }
        }
    }, [cart, isCartFetchingOrUnavailable, authLoading, cartUrl, transportAndPaymentUrl, page, router]);

    return canContentBeDisplayed;
};
