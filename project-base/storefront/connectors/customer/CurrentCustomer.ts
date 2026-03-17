import { useCurrentCustomerUserQueryData } from 'components/providers/CurrentCustomerUserProvider';
import { TypeDeliveryAddress } from 'graphql/types';
import { CurrentCustomerType, DeliveryAddressType } from 'types/customer';
import { combinePhoneNumber, splitPhoneNumber } from 'utils/phonePrefix/telephone';

export const useCurrentCustomerData = (): CurrentCustomerType | undefined => {
    const currentCustomerUserData = useCurrentCustomerUserQueryData();

    if (!currentCustomerUserData?.currentCustomerUser) {
        return undefined;
    }

    const { currentCustomerUser } = currentCustomerUserData;
    const isCompanyCustomer = currentCustomerUser.__typename === 'CurrentCompanyCustomerUser';
    const customerUserTelephone = splitPhoneNumber(
        currentCustomerUser.telephone,
        currentCustomerUser.telephonePrefix,
        currentCustomerUser.telephoneNumber,
    );

    return {
        ...currentCustomerUser,
        companyCustomer: isCompanyCustomer,
        firstName: currentCustomerUser.firstName ?? '',
        lastName: currentCustomerUser.lastName ?? '',
        billingAddressUuid: currentCustomerUser.billingAddressUuid,
        street: currentCustomerUser.street ?? '',
        city: currentCustomerUser.city ?? '',
        postcode: currentCustomerUser.postcode ?? '',
        telephonePrefix: customerUserTelephone.telephonePrefix,
        telephonePrefixCountryCode: currentCustomerUser.telephonePrefixCountryCode ?? '',
        telephoneNumber: customerUserTelephone.telephoneNumber,
        telephone: combinePhoneNumber(customerUserTelephone.telephonePrefix, customerUserTelephone.telephoneNumber),
        companyName: isCompanyCustomer && currentCustomerUser.companyName ? currentCustomerUser.companyName : '',
        companyNumber: isCompanyCustomer && currentCustomerUser.companyNumber ? currentCustomerUser.companyNumber : '',
        companyTaxNumber:
            isCompanyCustomer && currentCustomerUser.companyTaxNumber ? currentCustomerUser.companyTaxNumber : '',
        defaultDeliveryAddress: currentCustomerUser.defaultDeliveryAddress
            ? mapDeliveryAddress(currentCustomerUser.defaultDeliveryAddress)
            : undefined,
        deliveryAddresses:
            currentCustomerUser.deliveryAddresses.length > 0
                ? mapDeliveryAddresses(currentCustomerUser.deliveryAddresses)
                : [],
        oldPassword: '',
        newPassword: '',
        newPasswordConfirm: '',
        country: currentCustomerUser.country ?? {
            __typename: 'Country',
            name: '',
            code: '',
        },
    };
};

const mapDeliveryAddress = (apiDeliveryAddressData: TypeDeliveryAddress): DeliveryAddressType => {
    const deliveryAddressTelephone = splitPhoneNumber(
        apiDeliveryAddressData.telephone,
        apiDeliveryAddressData.telephonePrefix,
        apiDeliveryAddressData.telephoneNumber,
    );

    return {
        ...apiDeliveryAddressData,
        companyName: apiDeliveryAddressData.companyName ?? '',
        street: apiDeliveryAddressData.street ?? '',
        city: apiDeliveryAddressData.city ?? '',
        postcode: apiDeliveryAddressData.postcode ?? '',
        telephonePrefix: deliveryAddressTelephone.telephonePrefix,
        telephonePrefixCountryCode: apiDeliveryAddressData.telephonePrefixCountryCode ?? '',
        telephoneNumber: deliveryAddressTelephone.telephoneNumber,
        telephone: combinePhoneNumber(
            deliveryAddressTelephone.telephonePrefix,
            deliveryAddressTelephone.telephoneNumber,
        ),
        firstName: apiDeliveryAddressData.firstName ?? '',
        lastName: apiDeliveryAddressData.lastName ?? '',
        country: apiDeliveryAddressData.country ?? {
            __typename: 'Country',
            name: '',
            code: '',
        },
    };
};

const mapDeliveryAddresses = (apiDeliveryAddressesData: TypeDeliveryAddress[]): DeliveryAddressType[] => {
    return apiDeliveryAddressesData.map((address) => mapDeliveryAddress(address));
};
