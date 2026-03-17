const TELEPHONE_WITH_PREFIX_REGEX = /^(\+[1-9]\d{0,8})(.+)$/;

type SplitPhoneNumberResult = {
    telephonePrefix: string;
    telephoneNumber: string;
};

export const splitPhoneNumber = (
    telephone: string | null | undefined,
    fallbackTelephonePrefix?: string | null,
    fallbackTelephoneNumber?: string | null,
): SplitPhoneNumberResult => {
    if (fallbackTelephoneNumber) {
        return {
            telephonePrefix: fallbackTelephonePrefix ?? '',
            telephoneNumber: fallbackTelephoneNumber,
        };
    }

    if (!telephone) {
        return {
            telephonePrefix: fallbackTelephonePrefix ?? '',
            telephoneNumber: '',
        };
    }

    const matches = telephone.match(TELEPHONE_WITH_PREFIX_REGEX);

    if (!matches) {
        return {
            telephonePrefix: fallbackTelephonePrefix ?? '',
            telephoneNumber: telephone,
        };
    }

    return {
        telephonePrefix: fallbackTelephonePrefix || matches[1],
        telephoneNumber: matches[2].trim(),
    };
};

export const combinePhoneNumber = (
    telephonePrefix: string | null | undefined,
    telephoneNumber: string | null | undefined,
): string => {
    return `${telephonePrefix ?? ''}${telephoneNumber ?? ''}`.trim();
};
