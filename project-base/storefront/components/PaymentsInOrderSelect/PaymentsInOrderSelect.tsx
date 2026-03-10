import { PaymentsInOrderSelectItem } from './PaymentsInOrderSelectItem';
import { useChangePaymentInOrder } from './paymentInOrderSelectUtils';
import { SpinnerIcon } from 'components/Basic/Icon/SpinnerIcon';
import { Button } from 'components/Forms/Button/Button';
import {
    GoPayGateway,
    type GoPayCheckoutCompletionBehavior,
} from 'components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway';
import { useOrderAvailablePaymentsQuery } from 'graphql/requests/orders/queries/OrderAvailablePaymentsQuery.generated';
import { TypeSimplePaymentFragment } from 'graphql/requests/payments/fragments/SimplePaymentFragment.generated';
import { TypePaymentTypeEnum } from 'graphql/types';
import { useEffect, useState } from 'react';
import { twJoin } from 'tailwind-merge';
import useTranslation from 'utils/i18n/useTranslationWrapper';
import { twMergeCustom } from 'utils/twMerge';

type PaymentsInOrderSelectProps = {
    className?: string;
    orderUuid: string;
    orderNumber?: string;
    paymentTransactionsCount?: number;
    withRedirectAfterChanging?: boolean;
    orderUrlHash?: string;
    goPayCheckoutCompletionBehavior?: GoPayCheckoutCompletionBehavior;
};

export const PaymentsInOrderSelect: FC<PaymentsInOrderSelectProps> = ({
    orderUuid,
    orderNumber,
    paymentTransactionsCount,
    withRedirectAfterChanging,
    className,
    orderUrlHash,
    goPayCheckoutCompletionBehavior = 'redirectToPaymentConfirmation',
}) => {
    const { t } = useTranslation();

    const { isChangePaymentInOrderFetching, changePaymentInOrderHandler } = useChangePaymentInOrder();
    const [selectedPaymentSwiftForChange, setSelectedPaymentSwiftForChange] = useState<string | undefined | null>();
    const [selectedPaymentForChange, setSelectedPaymentForChange] = useState<TypeSimplePaymentFragment>();
    const [isGoPayVisible, setIsGoPayVisible] = useState(false);
    const [isGoPayMaxTransactionCountReached, setIsGoPayMaxTransactionCountReached] = useState(false);

    const [
        { data: orderAvailablePaymentsData, fetching: areOrderAvailablePaymentsFetching },
        reexecuteOrderAvailablePaymentsQuery,
    ] = useOrderAvailablePaymentsQuery({
        variables: { orderUuid },
    });

    const currentOrderPayment = orderAvailablePaymentsData?.orderPayments.currentPayment;
    const isCurrentOrderGoPayHidden =
        isGoPayMaxTransactionCountReached && currentOrderPayment?.type === TypePaymentTypeEnum.GoPay;
    const visibleCurrentOrderPayment = isCurrentOrderGoPayHidden ? null : currentOrderPayment;
    const availablePayments = orderAvailablePaymentsData?.orderPayments.availablePayments.filter(
        (payment) => !(isGoPayMaxTransactionCountReached && payment.type === TypePaymentTypeEnum.GoPay),
    );
    const isSelectedPaymentEqualsToOrderPayment =
        visibleCurrentOrderPayment && selectedPaymentForChange?.uuid === visibleCurrentOrderPayment.uuid;

    useEffect(() => {
        if (isGoPayMaxTransactionCountReached && currentOrderPayment?.type === TypePaymentTypeEnum.GoPay) {
            return;
        }

        setSelectedPaymentForChange(
            currentOrderPayment && currentOrderPayment.type === TypePaymentTypeEnum.GoPay
                ? currentOrderPayment
                : undefined,
        );
    }, [currentOrderPayment, isGoPayMaxTransactionCountReached]);

    useEffect(() => {
        if (!isGoPayMaxTransactionCountReached) {
            return;
        }

        const firstNonGoPayPayment = availablePayments?.find((payment) => payment.type !== TypePaymentTypeEnum.GoPay);

        setSelectedPaymentForChange(firstNonGoPayPayment);
        setSelectedPaymentSwiftForChange(undefined);
    }, [availablePayments, isGoPayMaxTransactionCountReached]);

    const handleMaxTransactionCountReached = () => {
        setIsGoPayVisible(false);
        setIsGoPayMaxTransactionCountReached(true);
        reexecuteOrderAvailablePaymentsQuery({ requestPolicy: 'network-only' });
    };

    const changePaymentSubmitHandler = async () => {
        if (selectedPaymentForChange?.uuid) {
            const changePaymentInOrderData = await changePaymentInOrderHandler(
                orderUuid,
                selectedPaymentForChange.uuid,
                selectedPaymentForChange.name,
                selectedPaymentSwiftForChange,
                selectedPaymentForChange.type !== TypePaymentTypeEnum.GoPay && withRedirectAfterChanging,
            );
            if (
                selectedPaymentForChange.type === TypePaymentTypeEnum.GoPay &&
                changePaymentInOrderData?.ChangePaymentInOrder
            ) {
                setIsGoPayVisible(true);
            }
        }
    };

    if (areOrderAvailablePaymentsFetching) {
        return <SpinnerIcon className="mx-auto mt-4 block w-12" />;
    }

    if (
        (visibleCurrentOrderPayment && visibleCurrentOrderPayment.type !== TypePaymentTypeEnum.GoPay) ||
        !orderAvailablePaymentsData
    ) {
        return null;
    }

    if (availablePayments?.length === 0 && !visibleCurrentOrderPayment) {
        return null;
    }

    return (
        <div className={twMergeCustom('flex w-full flex-col items-center gap-6', className)}>
            <div className="flex w-full flex-col gap-4">
                <span className={twJoin('h3', !currentOrderPayment ? 'text-text-error' : '')}>
                    {visibleCurrentOrderPayment !== null
                        ? t('Repeat payment or change your payment method')
                        : t('Change order payment')}
                </span>
                <div className="flex w-full flex-col overflow-hidden rounded-md">
                    <ul className="w-full">
                        {visibleCurrentOrderPayment && (
                            <PaymentsInOrderSelectItem
                                payment={visibleCurrentOrderPayment}
                                selectedPaymentForChange={selectedPaymentForChange}
                                setSelectedPaymentForChange={setSelectedPaymentForChange}
                            />
                        )}

                        {availablePayments &&
                            availablePayments.map((payment) => (
                                <PaymentsInOrderSelectItem
                                    key={payment.uuid}
                                    payment={payment}
                                    selectedPaymentForChange={selectedPaymentForChange}
                                    selectedPaymentSwiftForChange={selectedPaymentSwiftForChange}
                                    setSelectedPaymentForChange={setSelectedPaymentForChange}
                                    setSelectedPaymentSwiftForChange={setSelectedPaymentSwiftForChange}
                                />
                            ))}
                    </ul>
                </div>
                <div className="vl:justify-between vl:text-left flex w-full flex-wrap items-center justify-center gap-2 text-center">
                    {isSelectedPaymentEqualsToOrderPayment ? (
                        <GoPayGateway
                            requiresAction
                            checkoutCompletionBehavior={goPayCheckoutCompletionBehavior}
                            className="ml-auto"
                            initialButtonText={t('Repeat payment')}
                            orderNumber={orderNumber}
                            orderUrlHash={orderUrlHash}
                            orderUuid={orderUuid}
                            paymentName={visibleCurrentOrderPayment.name}
                            paymentTransactionsCount={paymentTransactionsCount}
                            onMaxTransactionCountReached={handleMaxTransactionCountReached}
                        />
                    ) : (
                        <>
                            <span className="text-text-less text-xs">
                                {t('The price of your order may change by the price of the payment')}
                            </span>

                            <Button
                                className="w-fit"
                                hasDisabledLook={!selectedPaymentForChange}
                                size="xlarge"
                                onClick={changePaymentSubmitHandler}
                            >
                                {t('Pay with the selected method')}
                                {isChangePaymentInOrderFetching && <SpinnerIcon className="ml-2 w-5" />}
                            </Button>
                        </>
                    )}
                    {isGoPayVisible && (
                        <GoPayGateway
                            checkoutCompletionBehavior={goPayCheckoutCompletionBehavior}
                            orderNumber={orderNumber}
                            orderUrlHash={orderUrlHash}
                            orderUuid={orderUuid}
                            paymentName={selectedPaymentForChange?.name}
                            paymentTransactionsCount={paymentTransactionsCount}
                            onMaxTransactionCountReached={handleMaxTransactionCountReached}
                        />
                    )}
                </div>
            </div>
        </div>
    );
};
