import { useUpdatePaymentStatusMutation } from 'graphql/requests/orders/mutations/UpdatePaymentStatusMutation.generated';
import { TypeUpdatePaymentStatusMutation } from 'graphql/requests/orders/mutations/UpdatePaymentStatusMutation.generated';
import { TypePaymentContentPageStatusEnum } from 'graphql/types';
import { getGtmPaymentEvent } from 'gtm/factories/getGtmPaymentEvent';
import {
    getGtmCreateOrderEventFromLocalStorage,
    removeGtmCreateOrderEventFromLocalStorage,
} from 'gtm/utils/gtmCreateOrderEventLocalStorage';
import { buildPaymentAttemptKey, canEmitPaymentEvent, markPaymentEventEmitted } from 'gtm/utils/gtmPaymentEventDedup';
import {
    getGtmPendingPaymentFromLocalStorage,
    removeGtmPendingPaymentFromLocalStorage,
} from 'gtm/utils/gtmPaymentEventLocalStorage';
import { gtmSafePushEvent } from 'gtm/utils/gtmSafePushEvent';
import { Translate } from 'next-translate';
import { useEffect, useRef, useState } from 'react';
import { CombinedError } from 'urql';
import { getUserFriendlyErrors } from 'utils/errors/friendlyErrorMessageParser';
import { removeGoPayPaymentSession } from 'utils/goPayPaymentSessionStorage';

const PAYMENT_STATUS_RETRY_DELAY_MS = process.env.NODE_ENV === 'test' ? 10 : 2000;
const PAYMENT_STATUS_MAX_RETRIES = process.env.NODE_ENV === 'test' ? 1 : 15;

export const getPaymentSessionExpiredErrorMessage = (
    t: Translate,
    ...combinedErrors: (CombinedError | undefined)[]
) => {
    for (const error of combinedErrors) {
        if (!error?.graphQLErrors.length) {
            continue;
        }

        const { applicationError } = getUserFriendlyErrors(error, t);
        if (applicationError?.type === 'order-sent-page-not-available') {
            return t('Order sent page is not available.');
        }
    }

    return '';
};

export const useUpdatePaymentStatus = (orderUuid: string, orderPaymentStatusPageValidityHash: string | null) => {
    const [, updatePaymentStatusMutation] = useUpdatePaymentStatusMutation();
    const wasGtmEventFiredRef = useRef(false);
    const updatePaymentStatusMutationRef = useRef(updatePaymentStatusMutation);
    const [latestPaymentStatusData, setLatestPaymentStatusData] = useState<TypeUpdatePaymentStatusMutation | undefined>(
        undefined,
    );
    const [isPollingExhausted, setIsPollingExhausted] = useState(false);

    useEffect(() => {
        updatePaymentStatusMutationRef.current = updatePaymentStatusMutation;
    }, [updatePaymentStatusMutation]);

    useEffect(() => {
        let timeoutId: ReturnType<typeof setTimeout> | undefined;
        let retryCount = 0;
        let isCancelled = false;

        const updatePaymentStatus = async () => {
            const updatePaymentStatusActionResult = await updatePaymentStatusMutationRef.current({
                orderUuid,
                orderPaymentStatusPageValidityHash,
            });
            if (isCancelled) {
                return;
            }

            const paymentStatus = updatePaymentStatusActionResult.data?.UpdatePaymentStatus;
            if (paymentStatus) {
                setLatestPaymentStatusData((previousPaymentStatusData) => {
                    const previousPaymentStatus = previousPaymentStatusData?.UpdatePaymentStatus;

                    if (
                        previousPaymentStatus &&
                        previousPaymentStatus.number === paymentStatus.number &&
                        previousPaymentStatus.isPaid === paymentStatus.isPaid &&
                        previousPaymentStatus.hasPaymentInProcess === paymentStatus.hasPaymentInProcess &&
                        previousPaymentStatus.paymentTransactionsCount === paymentStatus.paymentTransactionsCount &&
                        previousPaymentStatus.urlHash === paymentStatus.urlHash &&
                        previousPaymentStatus.payment.name === paymentStatus.payment.name &&
                        previousPaymentStatus.payment.type === paymentStatus.payment.type
                    ) {
                        return previousPaymentStatusData;
                    }

                    return { UpdatePaymentStatus: paymentStatus };
                });
            }

            if (
                paymentStatus?.hasPaymentInProcess &&
                !paymentStatus.isPaid &&
                retryCount < PAYMENT_STATUS_MAX_RETRIES
            ) {
                retryCount += 1;
                timeoutId = setTimeout(() => {
                    void updatePaymentStatus();
                }, PAYMENT_STATUS_RETRY_DELAY_MS);
            } else if (
                paymentStatus?.hasPaymentInProcess &&
                !paymentStatus.isPaid &&
                retryCount >= PAYMENT_STATUS_MAX_RETRIES
            ) {
                setIsPollingExhausted(true);
            }

            const { gtmCreateOrderEventOrderPart, gtmCreateOrderEventUserPart } =
                getGtmCreateOrderEventFromLocalStorage();
            if (!paymentStatus || !gtmCreateOrderEventOrderPart || !gtmCreateOrderEventUserPart) {
                return;
            }

            removeGtmCreateOrderEventFromLocalStorage();
        };

        void updatePaymentStatus();

        return () => {
            isCancelled = true;
            setIsPollingExhausted(false);
            if (timeoutId) {
                clearTimeout(timeoutId);
            }
        };
    }, [orderPaymentStatusPageValidityHash, orderUuid]);

    useEffect(() => {
        if (latestPaymentStatusData && !wasGtmEventFiredRef.current) {
            const { hasPaymentInProcess, isPaid, payment, number, paymentTransactionsCount } =
                latestPaymentStatusData.UpdatePaymentStatus;

            const isTerminalPaymentState = isPaid || !hasPaymentInProcess;

            if (!isTerminalPaymentState) {
                return;
            }

            const pendingPayment = getGtmPendingPaymentFromLocalStorage();

            // Prevent stale ec.payment dispatch when user lands on an older order page via browser history.
            // Emit final payment event only for the currently pending payment attempt.
            if (!pendingPayment || pendingPayment.orderUuid !== orderUuid) {
                return;
            }

            // paymentRetryCount starts at 0 for first attempt, so subtract 1 from transaction count.
            // For retry flows returning from external gateway, prefer the latest known pending attempt
            // count from localStorage to avoid dedup skipping due to stale backend transaction count.
            // Math.max: localStorage stores count at payment init, backend at poll time; take the higher
            // to handle stale responses where one source hasn't caught up yet.
            const pendingPaymentRetryCount =
                pendingPayment.paymentTransactionsCount !== undefined
                    ? Math.max(0, pendingPayment.paymentTransactionsCount - 1)
                    : undefined;
            const paymentRetryCountFromStatus = Math.max(0, paymentTransactionsCount - 1);
            const paymentRetryCount =
                pendingPaymentRetryCount !== undefined
                    ? Math.max(paymentRetryCountFromStatus, pendingPaymentRetryCount)
                    : paymentRetryCountFromStatus;
            const paymentAttemptKey = buildPaymentAttemptKey({
                orderUuid,
                paymentRetryCount,
            });

            if (!canEmitPaymentEvent('final', paymentAttemptKey)) {
                removeGtmPendingPaymentFromLocalStorage();
                removeGoPayPaymentSession();
                wasGtmEventFiredRef.current = true;

                return;
            }

            const gtmPaymentEvent = getGtmPaymentEvent(number, payment.name, isPaid, paymentRetryCount);
            gtmSafePushEvent(gtmPaymentEvent);
            markPaymentEventEmitted('final', paymentAttemptKey);

            removeGtmPendingPaymentFromLocalStorage();
            removeGoPayPaymentSession();
            wasGtmEventFiredRef.current = true;
        }
    }, [orderUuid, latestPaymentStatusData]);

    return { paymentStatusData: latestPaymentStatusData, isPollingExhausted };
};

export const resolvePaymentPageStatus = (
    paymentStatusOrder: TypeUpdatePaymentStatusMutation['UpdatePaymentStatus'] | undefined,
    isPollingExhausted: boolean,
): TypePaymentContentPageStatusEnum => {
    if (paymentStatusOrder?.isPaid === true) {
        return TypePaymentContentPageStatusEnum.Successful;
    }

    if (paymentStatusOrder?.hasPaymentInProcess === true && !isPollingExhausted) {
        return TypePaymentContentPageStatusEnum.InProcess;
    }

    return TypePaymentContentPageStatusEnum.Failed;
};
