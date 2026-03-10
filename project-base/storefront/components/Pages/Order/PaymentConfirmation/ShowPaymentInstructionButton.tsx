import { isInternalGoPayReturnUrl } from './Gateways/goPayCheckoutUtils';
import { Button } from 'components/Forms/Button/Button';
import { useSetOrderPaymentStatusPageValidityHashMutation } from 'graphql/requests/orders/mutations/SetOrderPaymentStatusPageValidityHashMutation.generated';
import Script from 'next/script';
import { useRef, useState } from 'react';
import useTranslation from 'utils/i18n/useTranslationWrapper';

type ShowPaymentInstructionButtonProps = {
    href: string;
    orderUuid: string;
    orderPaymentStatusPageValidityHash: string;
};

export const ShowPaymentInstructionButton: FC<ShowPaymentInstructionButtonProps> = ({
    href,
    orderUuid,
    orderPaymentStatusPageValidityHash,
}) => {
    const { t } = useTranslation();
    const [, setOrderPaymentStatusPageValidityHashMutation] = useSetOrderPaymentStatusPageValidityHashMutation();
    const [goPayEmbedJs, setGoPayEmbedJs] = useState<string | undefined>(undefined);
    const hasCheckoutResultBeenHandledRef = useRef(false);

    const initGoPayCheckout = (gatewayUrl: string) => () => {
        (window as any)._gopay.checkout(
            {
                gatewayUrl,
                inline: true,
            },
            (checkoutResult: { url?: string }) => {
                const handleCheckoutResultOnce = (handler: () => void) => {
                    if (hasCheckoutResultBeenHandledRef.current) {
                        return;
                    }

                    hasCheckoutResultBeenHandledRef.current = true;
                    handler();
                };

                if (checkoutResult.url && isInternalGoPayReturnUrl(checkoutResult.url)) {
                    const checkoutResultUrl = checkoutResult.url;
                    const absoluteCheckoutResultUrl = new URL(checkoutResultUrl, window.location.href).toString();

                    handleCheckoutResultOnce(() => {
                        if (absoluteCheckoutResultUrl === window.location.href) {
                            window.location.reload();
                            return;
                        }

                        window.location.assign(checkoutResultUrl);
                    });
                    return;
                }

                if (!checkoutResult.url) {
                    handleCheckoutResultOnce(() => {
                        window.location.reload();
                    });
                }
            },
        );
    };

    const handleShowPaymentInstruction = () => {
        hasCheckoutResultBeenHandledRef.current = false;
        setOrderPaymentStatusPageValidityHashMutation({
            orderUuid,
            orderPaymentStatusPageValidityHash,
        }).then((result) => {
            setGoPayEmbedJs(result.data?.SetOrderPaymentStatusPageValidityHashMutation);
        });
    };

    return (
        <>
            {goPayEmbedJs && <Script id="go-pay-embedded-js" src={goPayEmbedJs} onLoad={initGoPayCheckout(href)} />}
            <Button onClick={handleShowPaymentInstruction}>{t('Show payment instruction')}</Button>
        </>
    );
};
