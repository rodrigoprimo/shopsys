import { usePhonePrefixesQuery } from 'graphql/requests/phonePrefixes/queries/PhonePrefixesQuery.generated';

export const usePhonePrefixes = () => {
    const [{ data: phonePrefixesData }] = usePhonePrefixesQuery();

    const phonePrefixes = phonePrefixesData?.phonePrefixes ?? [];
    const defaultPhonePrefix = phonePrefixes.at(0);

    return {
        phonePrefixes,
        defaultPhonePrefix,
    };
};
