import { Select } from 'components/Forms/Select/Select';
import { TypePhonePrefixesQuery } from 'graphql/requests/phonePrefixes/queries/PhonePrefixesQuery.generated';
import { useEffect, useMemo, useState } from 'react';
import { twMergeCustom } from 'utils/twMerge';

const normalizeDialCode = (dialCode: string) => dialCode.replace(/\s+/g, '');

type PrefixChange = {
    countryCode: string;
    dialCode: string;
};

type PhonePrefixSelectProps = {
    ariaLabel: string;
    label: string;
    tid: string;
    /** ISO 3166-1 alpha-2 country code used for pre-selection (e.g. "CZ"). Preferred over dialCode for disambiguation. */
    countryCode: string;
    onChange: (change: PrefixChange) => void;
    availablePrefixes: TypePhonePrefixesQuery['phonePrefixes'];
    isRequired?: boolean;
    isDisabled?: boolean;
    readonly?: boolean;
    className?: string;
    selectClassName?: string;
    searchInputClassName?: string;
};

export const PhonePrefixSelect: FC<PhonePrefixSelectProps> = ({
    ariaLabel,
    label,
    tid,
    countryCode,
    onChange,
    availablePrefixes,
    isRequired = true,
    isDisabled = false,
    readonly = false,
    className,
    selectClassName,
    searchInputClassName,
}) => {
    const [searchValue, setSearchValue] = useState('');

    const normalizedPrefixes = useMemo(
        () =>
            availablePrefixes.map((phonePrefix) => ({
                ...phonePrefix,
                dialCode: normalizeDialCode(phonePrefix.dialCode),
            })),
        [availablePrefixes],
    );

    // Options keyed by country code so each country is selectable even when sharing a dial code.
    const selectOptions = useMemo(
        () =>
            normalizedPrefixes.map((phonePrefix) => ({
                value: phonePrefix.code,
                label: `${phonePrefix.flagEmoji} ${phonePrefix.countryName} ${phonePrefix.dialCode}`,
            })),
        [normalizedPrefixes],
    );

    const prefixByCountryCode = useMemo(
        () => new Map(normalizedPrefixes.map((phonePrefix) => [phonePrefix.code, phonePrefix])),
        [normalizedPrefixes],
    );

    const shouldBeReadonly = readonly || normalizedPrefixes.length === 1;
    const activeOption = selectOptions.find((option) => option.value === countryCode) ?? null;
    const activePhonePrefix = prefixByCountryCode.get(countryCode) ?? (shouldBeReadonly ? normalizedPrefixes[0] : undefined);
    const activePrefixLabel = activePhonePrefix
        ? `${activePhonePrefix.flagEmoji} ${activePhonePrefix.dialCode}`
        : undefined;

    useEffect(() => {
        if (!activeOption && selectOptions.length > 0 && normalizedPrefixes[0]) {
            onChange({ countryCode: normalizedPrefixes[0].code, dialCode: normalizedPrefixes[0].dialCode });
        }
    }, [activeOption, onChange, selectOptions, normalizedPrefixes]);

    useEffect(() => {
        if (activePrefixLabel) {
            setSearchValue(activePrefixLabel);
        }
    }, [activePrefixLabel]);

    if (shouldBeReadonly) {
        return (
            <div
                className={twMergeCustom(
                    'border-input-border-default bg-input-bg-default text-input-text-default flex h-14 items-end rounded-md border-2 px-3 pb-3 font-semibold',
                    isDisabled && 'text-input-text-disabled border-input-border-disabled bg-input-bg-disabled',
                    selectClassName,
                    className,
                )}
            >
                {activePrefixLabel ?? ''}
            </div>
        );
    }

    return (
        <Select
            activeOption={activeOption}
            ariaLabel={ariaLabel}
            className={className}
            isDisabled={isDisabled}
            isRequired={isRequired}
            label={label}
            listClassName="right-auto min-w-full w-max [&_li>div]:whitespace-nowrap"
            options={selectOptions}
            placeholder={label}
            selectClassName={selectClassName}
            tid={tid}
            comboBoxConfig={{
                searchValue,
                setSearchValue,
                searchInputClassName,
                filterOptions: false,
            }}
            onSelectOption={(option) => {
                const selectedPrefix = prefixByCountryCode.get(option.value);
                if (selectedPrefix) {
                    onChange({ countryCode: selectedPrefix.code, dialCode: selectedPrefix.dialCode });
                }
            }}
        />
    );
};
