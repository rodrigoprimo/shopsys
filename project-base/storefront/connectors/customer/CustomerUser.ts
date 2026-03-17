import { TypeSimpleCustomerUserFragment } from 'graphql/requests/customer/fragments/SimpleCustomerUserFragment.generated';
import { CustomerUserType } from 'types/customer';
import { splitPhoneNumber } from 'utils/phonePrefix/telephone';

export const getCustomerUser = (customerUser: TypeSimpleCustomerUserFragment | undefined): CustomerUserType => {
    const customerUserTelephone = splitPhoneNumber(customerUser?.telephone);

    return {
        ...customerUser,
        firstName: customerUser?.firstName ?? '',
        lastName: customerUser?.lastName ?? '',
        telephone: customerUser?.telephone ?? '',
        telephonePrefix: customerUserTelephone.telephonePrefix,
        telephoneNumber: customerUserTelephone.telephoneNumber,
        email: customerUser?.email ?? '',
    };
};
