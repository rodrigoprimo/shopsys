import { useDomainConfig } from 'components/providers/DomainConfigProvider';
import { useChangePaymentInOrderMutation } from 'graphql/requests/orders/mutations/ChangePaymentInOrderMutation.generated';
import { onGtmPaymentTryEventHandler } from 'gtm/handlers/onGtmPaymentEventHandler';
import { useRouter } from 'next/router';
import { useIsUserLoggedIn } from 'utils/auth/useIsUserLoggedIn';
import useTranslation from 'utils/i18n/useTranslationWrapper';
import { getIsPaymentWithPaymentGate } from 'utils/mappers/payment';
import { getInternationalizedStaticUrls } from 'utils/staticUrls/getInternationalizedStaticUrls';
import { showErrorMessage } from 'utils/toasts/showErrorMessage';
import { showSuccessMessage } from 'utils/toasts/showSuccessMessage';

export const useChangePaymentInOrder = () => {
    const { t } = useTranslation();
    const router = useRouter();
    const isUserLoggedIn = useIsUserLoggedIn();
    const { url } = useDomainConfig();
    const [orderByHashUrl, customerOrderDetailUrl] = getInternationalizedStaticUrls(
        [{ url: '/order-detail/:urlHash', param: '' }, '/customer/order-detail'],
        url,
    );

    const [{ fetching: isChangingPaymentInOrder }, changePaymentInOrder] = useChangePaymentInOrderMutation();

    const changePaymentInOrderHandler = async (
        orderUuid: string,
        paymentUuid: string,
        paymentName: string,
        paymentGoPayBankSwift?: string | null,
        withRedirectAfterChanging = true,
    ) => {
        const { data: changePaymentInOrderData } = await changePaymentInOrder({
            input: { orderUuid, paymentGoPayBankSwift: paymentGoPayBankSwift ?? null, paymentUuid },
        });
        const editedOrder = changePaymentInOrderData?.ChangePaymentInOrder;

        if (!editedOrder) {
            showErrorMessage(t('An error occurred while changing the payment'));

            return changePaymentInOrderData;
        }

        showSuccessMessage(t('Your payment has been successfully changed'));

        if (!withRedirectAfterChanging) {
            return changePaymentInOrderData;
        }

        let redirectPromise: Promise<boolean>;

        if (isUserLoggedIn) {
            redirectPromise = router.push({
                pathname: customerOrderDetailUrl,
                query: { orderNumber: editedOrder.number },
            });
        } else {
            redirectPromise = router.push(orderByHashUrl + editedOrder.urlHash);
        }

        redirectPromise.then(() => {
            const isNonGatewayPayment = !getIsPaymentWithPaymentGate(editedOrder.payment.type);
            // paymentRetryCount is 0-indexed (first attempt = 0, second = 1, etc.)
            // For non-gateway after gateway attempts: transactionCount is the retry count
            // (the +1 for non-gateway attempt and -1 for 0-indexing cancel out)
            // For other cases: transactionCount - 1, ensuring non-negative
            const paymentRetryCount =
                isNonGatewayPayment && editedOrder.paymentTransactionsCount > 0
                    ? editedOrder.paymentTransactionsCount
                    : Math.max(editedOrder.paymentTransactionsCount - 1, 0);
            onGtmPaymentTryEventHandler(editedOrder.number, paymentName, true, undefined, paymentRetryCount);
        });

        return changePaymentInOrderData;
    };

    return { changePaymentInOrderHandler, isChangePaymentInOrderFetching: isChangingPaymentInOrder };
};
