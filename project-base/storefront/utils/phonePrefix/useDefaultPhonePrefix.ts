import { TypePhonePrefixesQuery } from 'graphql/requests/phonePrefixes/queries/PhonePrefixesQuery.generated';
import { useEffect } from 'react';
import { FieldValues, Path, PathValue, UseFormReturn, useWatch } from 'react-hook-form';

export const useDefaultPhonePrefix = <T extends FieldValues>(
    prefixFieldName: Path<T>,
    formProviderMethods: UseFormReturn<T>,
    phonePrefixes: TypePhonePrefixesQuery['phonePrefixes'],
    defaultPhonePrefix: TypePhonePrefixesQuery['phonePrefixes'][number] | undefined,
    prefixCountryCodeFieldName?: Path<T>,
): void => {
    const currentPrefixValue = useWatch({
        control: formProviderMethods.control,
        name: prefixFieldName,
    });

    useEffect(() => {
        if (!defaultPhonePrefix) {
            return;
        }

        const hasSelectedPhonePrefix = phonePrefixes.some((phonePrefix) => phonePrefix.dialCode === currentPrefixValue);

        if (hasSelectedPhonePrefix) {
            return;
        }

        formProviderMethods.setValue(prefixFieldName, defaultPhonePrefix.dialCode as PathValue<T, Path<T>>, {
            shouldValidate: true,
        });

        if (prefixCountryCodeFieldName) {
            formProviderMethods.setValue(
                prefixCountryCodeFieldName,
                defaultPhonePrefix.code as PathValue<T, Path<T>>,
                { shouldValidate: true },
            );
        }
    }, [currentPrefixValue, defaultPhonePrefix, formProviderMethods, phonePrefixes, prefixCountryCodeFieldName, prefixFieldName]);
};
