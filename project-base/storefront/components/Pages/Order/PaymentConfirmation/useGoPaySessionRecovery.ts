import { useRouter } from 'next/router';
import { useEffect, useRef } from 'react';
import { consumeGoPayPaymentSession } from 'utils/goPayPaymentSessionStorage';
import { getInternationalizedStaticUrls } from 'utils/staticUrls/getInternationalizedStaticUrls';

// Browser back from external bank page (3DS) loses Next.js client-side query params.
// localStorage session is the backup to restore orderUuid + validity hash for the payment status page.
export const useGoPaySessionRecovery = (
    domainUrl: string,
    orderUuid: string,
    orderPaymentStatusPageValidityHashParam: string,
): void => {
    const router = useRouter();
    const wasSessionRecoveryAttemptedRef = useRef(false);

    useEffect(() => {
        if (wasSessionRecoveryAttemptedRef.current || orderPaymentStatusPageValidityHashParam) {
            return;
        }

        wasSessionRecoveryAttemptedRef.current = true;

        const session = consumeGoPayPaymentSession(domainUrl);

        if (!session || !orderUuid || session.orderUuid !== orderUuid) {
            return;
        }

        const [orderPaymentConfirmationUrl] = getInternationalizedStaticUrls(
            ['/order-payment-confirmation'],
            domainUrl,
        );

        router.replace({
            pathname: orderPaymentConfirmationUrl,
            query: {
                orderIdentifier: session.orderUuid,
                ...(session.orderUrlHash ? { orderUrlHash: session.orderUrlHash } : {}),
                orderPaymentStatusPageValidityHash: session.orderPaymentStatusPageValidityHash,
            },
        });
    }, [domainUrl, orderPaymentStatusPageValidityHashParam, orderUuid, router]);
};
