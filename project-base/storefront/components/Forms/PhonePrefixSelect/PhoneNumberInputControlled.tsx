import { FormLine } from 'components/Forms/Lib/FormLine';
import { PhonePrefixSelect } from 'components/Forms/PhonePrefixSelect/PhonePrefixSelect';
import { TextInput } from 'components/Forms/TextInput/TextInput';
import { TIDs } from 'cypress/tids';
import { TypePhonePrefixesQuery } from 'graphql/requests/phonePrefixes/queries/PhonePrefixesQuery.generated';
import { ChangeEventHandler, FocusEventHandler, ReactNode } from 'react';
import { Control, useController } from 'react-hook-form';
import { twMergeCustom } from 'utils/twMerge';

type PhoneNumberInputControlledProps = {
    control: Control<any>;
    formName: string;
    className?: string;
    availablePrefixes: TypePhonePrefixesQuery['phonePrefixes'];
    /** Form field name for the dial code (e.g. "telephonePrefix"). Bound to the string "+420". */
    prefixName: string;
    /** Form field name for the country code (e.g. "telephonePrefixCountryCode"). Bound to the string "CZ". */
    prefixCountryCodeName: string;
    prefixLabel: string;
    prefixAriaLabel: string;
    prefixTid: string;
    onPrefixChange?: (dialCode: string, countryCode: string) => void;
    isPrefixRequired?: boolean;
    isPrefixDisabled?: boolean;
    isPrefixReadonly?: boolean;
    telephoneName: string;
    telephoneLabel: ReactNode;
    telephoneType?: 'tel' | 'text';
    telephoneAutoComplete?: string;
    telephoneInputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
    telephoneOnChange?: ChangeEventHandler<HTMLInputElement>;
    isTelephoneRequired?: boolean;
    isTelephoneDisabled?: boolean;
    telephoneAriaLabel?: string;
    telephoneAriaLabelledby?: string;
};

export const PhoneNumberInputControlled: FC<PhoneNumberInputControlledProps> = ({
    control,
    formName,
    className = 'col-span-2 vl:col-span-4',
    availablePrefixes,
    prefixName,
    prefixCountryCodeName,
    prefixLabel,
    prefixAriaLabel,
    prefixTid,
    onPrefixChange,
    isPrefixRequired = true,
    isPrefixDisabled = false,
    isPrefixReadonly = false,
    telephoneName,
    telephoneLabel,
    telephoneType = 'tel',
    telephoneAutoComplete = 'tel',
    telephoneInputMode,
    telephoneOnChange,
    isTelephoneRequired = true,
    isTelephoneDisabled = false,
    telephoneAriaLabel,
    telephoneAriaLabelledby,
}) => {
    const {
        field: prefixField,
        fieldState: { error: prefixError },
    } = useController({ name: prefixName, control });
    const { field: prefixCountryCodeField } = useController({ name: prefixCountryCodeName, control });
    const {
        field: telephoneField,
        fieldState: { error: telephoneError },
    } = useController({ name: telephoneName, control });

    const hasError = Boolean(prefixError) || Boolean(telephoneError);
    const activeError = telephoneError ?? prefixError;
    const telephoneInputId = formName + '-' + telephoneName;

    const onTelephoneBlur: FocusEventHandler<HTMLInputElement> = () => {
        telephoneField.onBlur();
        window.getSelection()?.removeAllRanges();
    };

    const onTelephoneChange: ChangeEventHandler<HTMLInputElement> = (event) => {
        telephoneField.onChange(event);
        telephoneOnChange?.(event);
    };

    return (
        <FormLine className={className}>
            <div className="group relative">
                <div className="grid grid-cols-[8rem_1fr] items-start sm:grid-cols-[8.25rem_1fr]">
                    <div>
                        <PhonePrefixSelect
                            ariaLabel={prefixAriaLabel}
                            availablePrefixes={availablePrefixes}
                            countryCode={prefixCountryCodeField.value ?? ''}
                            isDisabled={isPrefixDisabled}
                            isRequired={isPrefixRequired}
                            label={prefixLabel}
                            readonly={isPrefixReadonly}
                            searchInputClassName="w-auto min-w-[3.75rem] pl-2 pr-1 text-sm"
                            tid={prefixTid}
                            selectClassName={twMergeCustom(
                                'rounded-r-none border-r-0 [&>button:last-child]:px-1.5',
                                hasError && 'border-input-border-error',
                            )}
                            onChange={({ dialCode, countryCode }) => {
                                prefixField.onChange(dialCode);
                                prefixCountryCodeField.onChange(countryCode);
                                onPrefixChange?.(dialCode, countryCode);
                            }}
                        />
                    </div>

                    <TextInput
                        aria-labelledby={telephoneAriaLabelledby}
                        autoComplete={telephoneAutoComplete}
                        className="rounded-l-none border-l-0"
                        disabled={isTelephoneDisabled}
                        hasError={hasError}
                        id={telephoneInputId}
                        inputMode={telephoneInputMode}
                        label={telephoneLabel}
                        name={telephoneField.name}
                        required={isTelephoneRequired}
                        type={telephoneType}
                        value={telephoneField.value ?? ''}
                        aria-label={
                            telephoneAriaLabel ?? (typeof telephoneLabel === 'string' ? telephoneLabel : undefined)
                        }
                        onBlur={onTelephoneBlur}
                        onChange={onTelephoneChange}
                    />
                </div>

                {activeError?.message !== undefined && (
                    <span className="font-secondary text-text-error mt-1 block text-sm" data-tid={TIDs.form_line_error}>
                        {activeError.message}
                    </span>
                )}
            </div>
        </FormLine>
    );
};
