import { PaymentFail } from './PaymentFail';
import { PaymentInProcess } from './PaymentInProcess';
import { PaymentSuccess } from './PaymentSuccess';
import { TypeOrderDetailByHashQuery } from 'graphql/requests/orders/queries/OrderDetailByHashQuery.generated';
import { TypeOrderPaymentPageContentQuery } from 'graphql/requests/orders/queries/OrderPaymentPageContentQuery.generated';
import { TypePaymentContentPageStatusEnum } from 'graphql/types';

export const PaymentStatus: FC<{
    orderData: TypeOrderDetailByHashQuery | undefined;
    orderPaymentPageContentData: TypeOrderPaymentPageContentQuery | undefined;
    statusOverride?: TypePaymentContentPageStatusEnum;
}> = ({ orderData, orderPaymentPageContentData, statusOverride }) => {
    const order = orderData?.order;
    const paymentContent = orderPaymentPageContentData?.orderPaymentPageContent;
    const status = statusOverride ?? paymentContent?.status;
    const shouldHideMismatchedContent =
        !!statusOverride && !!paymentContent?.status && paymentContent.status !== statusOverride;
    const paymentContentText = shouldHideMismatchedContent ? '' : (paymentContent?.content ?? '');

    if (!order || !status) {
        return null;
    }

    switch (status) {
        case TypePaymentContentPageStatusEnum.Successful:
            return <PaymentSuccess orderPaymentSuccessfulContent={paymentContentText} />;
        case TypePaymentContentPageStatusEnum.InProcess:
            return <PaymentInProcess orderPaymentInProcessContent={paymentContentText} />;
        case TypePaymentContentPageStatusEnum.Failed:
        default:
            return <PaymentFail orderPaymentFailedContent={paymentContentText} />;
    }
};
