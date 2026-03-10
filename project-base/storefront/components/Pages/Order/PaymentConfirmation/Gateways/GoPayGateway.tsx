import { isInternalGoPayReturnUrl } from './goPayCheckoutUtils';
import {
    CheckoutLifecycleState,
    tryRedirectToPaymentConfirmationFromSession,
    useAutoTriggerGoPayPayment,
    useInlineCheckoutFallbacks,
    useInlineCheckoutPopstateEffect,
    useGoPayHistoryStateMarker,
    useMissingSetupFallbackRedirect,
} from './useGoPayGatewayEffects';
import { SpinnerIcon } from 'components/Basic/Icon/SpinnerIcon';
import { Button } from 'components/Forms/Button/Button';
import { useDomainConfig } from 'components/providers/DomainConfigProvider';
import { getStaticRewritePathKeyType } from 'config/staticRewritePaths';
import { usePayOrderMutation } from 'graphql/requests/orders/mutations/PayOrderMutation.generated';
import { TypeGoPayCreatePaymentSetup } from 'graphql/types';
import {
    removeGtmPendingPaymentFromLocalStorage,
    saveGtmPendingPaymentInLocalStorage,
} from 'gtm/utils/gtmPaymentEventLocalStorage';
import { useRouter } from 'next/router';
import Script from 'next/script';
import { startTransition, useCallback, useRef, useState } from 'react';
import { getUserFriendlyErrors } from 'utils/errors/friendlyErrorMessageParser';
import { saveGoPayPaymentSession } from 'utils/goPayPaymentSessionStorage';
import useTranslation from 'utils/i18n/useTranslationWrapper';
import { getInternationalizedStaticUrls } from 'utils/staticUrls/getInternationalizedStaticUrls';
import { showErrorMessage } from 'utils/toasts/showErrorMessage';

type GoPayGatewayProps = {
    orderUuid: string;
    orderNumber?: string;
    paymentName?: string;
    paymentTransactionsCount?: number;
    requiresAction?: boolean;
    className?: string;
    isDisabled?: boolean;
    initialButtonText?: string;
    orderUrlHash?: string;
    checkoutCompletionBehavior?: GoPayCheckoutCompletionBehavior;
    onMaxTransactionCountReached?: () => void;
};

export type GoPayCheckoutCompletionBehavior = 'redirectToPaymentConfirmation' | 'stayOnCurrentPage';

const GOPAY_IFRAME_ID = 'gopay-payment-iframe';
const GOPAY_STYLE_ID = 'gopay-payment-style';
const GOPAY_HISTORY_STATE_KEY = '__gopayInlineCheckout';
// Grace period for GoPay embed.js to mount iframe after checkout() returns
const INLINE_CHECKOUT_MISSING_IFRAME_FALLBACK_DELAY_MS = 1500;

export const GoPayGateway: FC<GoPayGatewayProps> = ({
    orderUuid,
    orderNumber,
    paymentName,
    paymentTransactionsCount,
    requiresAction,
    initialButtonText,
    className,
    isDisabled,
    orderUrlHash,
    checkoutCompletionBehavior = 'redirectToPaymentConfirmation',
    onMaxTransactionCountReached,
}) => {
    const { t } = useTranslation();
    const [, payOrder] = usePayOrderMutation();
    const { url: domainUrl } = useDomainConfig();
    const router = useRouter();

    const [isPaymentGateActive, setIsPaymentGateActive] = useState(false);
    const [isMaxTransactionCountReached, setIsMaxTransactionCountReached] = useState(false);
    const [goPayPaymentSetup, setGoPayPaymentSetup] = useState<TypeGoPayCreatePaymentSetup | undefined>(undefined);

    const autoTriggeredOrderRef = useRef<string | null>(null);
    const checkoutLifecycleRef = useRef<CheckoutLifecycleState>({
        hasCheckoutStarted: false,
        hasCheckoutResultHandled: false,
        isCompletionInProgress: false,
        checkoutStartedAt: null as number | null,
    });

    const resetCheckoutLifecycle = useCallback(() => {
        checkoutLifecycleRef.current.isCompletionInProgress = false;
        checkoutLifecycleRef.current.hasCheckoutStarted = false;
        checkoutLifecycleRef.current.hasCheckoutResultHandled = false;
        checkoutLifecycleRef.current.checkoutStartedAt = null;
    }, []);

    const { hasGoPayHistoryStateMarker, ensureGoPayHistoryStateMarker, removeGoPayHistoryStateMarker } =
        useGoPayHistoryStateMarker({
            historyStateKey: GOPAY_HISTORY_STATE_KEY,
        });

    const clearCheckoutStartedState = useCallback(() => {
        checkoutLifecycleRef.current.hasCheckoutStarted = false;
        checkoutLifecycleRef.current.checkoutStartedAt = null;
    }, []);

    const resetCheckoutStartState = useCallback(() => {
        checkoutLifecycleRef.current.hasCheckoutStarted = false;
        checkoutLifecycleRef.current.hasCheckoutResultHandled = false;
        checkoutLifecycleRef.current.checkoutStartedAt = null;
    }, []);

    const removeGoPayInlineCheckoutDomElements = useCallback(() => {
        if (typeof document === 'undefined') {
            return;
        }

        const iframeElement = document.getElementById(GOPAY_IFRAME_ID);
        const styleElement = document.getElementById(GOPAY_STYLE_ID);

        iframeElement?.parentNode?.removeChild(iframeElement);
        styleElement?.parentNode?.removeChild(styleElement);
    }, []);

    const closeGoPayInlineCheckout = useCallback(() => {
        removeGoPayInlineCheckoutDomElements();
        removeGoPayHistoryStateMarker();
        setIsPaymentGateActive(false);
        setGoPayPaymentSetup(undefined);
        clearCheckoutStartedState();
    }, [clearCheckoutStartedState, removeGoPayHistoryStateMarker, removeGoPayInlineCheckoutDomElements]);

    const handleInlineCheckoutCompletion = useCallback(() => {
        if (checkoutLifecycleRef.current.isCompletionInProgress) {
            return;
        }

        checkoutLifecycleRef.current.isCompletionInProgress = true;
        clearCheckoutStartedState();
        removeGoPayHistoryStateMarker();
        closeGoPayInlineCheckout();

        if (checkoutCompletionBehavior === 'stayOnCurrentPage') {
            checkoutLifecycleRef.current.isCompletionInProgress = false;

            return;
        }

        const wasRedirectTriggered = tryRedirectToPaymentConfirmationFromSession({
            domainUrl,
            orderUuid,
            router,
        });

        if (!wasRedirectTriggered) {
            checkoutLifecycleRef.current.isCompletionInProgress = false;
        }
    }, [
        checkoutCompletionBehavior,
        clearCheckoutStartedState,
        closeGoPayInlineCheckout,
        domainUrl,
        orderUuid,
        removeGoPayHistoryStateMarker,
        router,
    ]);

    const handleCheckoutInitFailure = useCallback(
        (message: string) => {
            resetCheckoutStartState();
            showErrorMessage(message);
            closeGoPayInlineCheckout();
            removeGtmPendingPaymentFromLocalStorage();
        },
        [closeGoPayInlineCheckout, resetCheckoutStartState],
    );

    const addRequiresActionToUrl = useCallback(() => {
        const query = {
            ...router.query,
            requiresAction: true,
        };

        const staticPathname = getStaticRewritePathKeyType(router.pathname, domainUrl);

        if (!staticPathname) {
            return;
        }

        const [originalInternationalizedPathname] = getInternationalizedStaticUrls([staticPathname], domainUrl);
        void router.replace(
            {
                pathname: originalInternationalizedPathname,
                query,
            },
            undefined,
            { shallow: true },
        );
    }, [domainUrl, router]);

    const handlePayOrderError = useCallback(
        (payOrderError: NonNullable<Awaited<ReturnType<typeof payOrder>>['error']>) => {
            const parsedErrors = getUserFriendlyErrors(payOrderError, t);

            if (parsedErrors.applicationError?.type === 'max-transaction-count-reached') {
                showErrorMessage(parsedErrors.applicationError.message);
                setIsMaxTransactionCountReached(true);
                setIsPaymentGateActive(false);
                removeGoPayHistoryStateMarker();
                onMaxTransactionCountReached?.();

                return;
            }

            if (parsedErrors.applicationError) {
                showErrorMessage(parsedErrors.applicationError.message);
            }

            setIsPaymentGateActive(false);
            removeGoPayHistoryStateMarker();
        },
        [onMaxTransactionCountReached, removeGoPayHistoryStateMarker, t],
    );

    /**
     * GoPay SDK integration:
     * - `window._gopay` is injected by GoPay's `embed.js` script loaded via <Script>
     * - `_gopay.checkout({ gatewayUrl, inline: true }, callback)` opens the inline payment iframe
     * - Callback receives `{ url?: string }`:
     *     - Internal URL = user action in iframe (e.g. "Back to shop")
     *     - External URL = 3DS redirect (GoPay handles navigation)
     *     - No URL = iframe auto-closed after successful non-3DS payment
     */
    const initGoPayCheckout = useCallback(
        (gatewayUrl: string) => {
            const attemptCheckout = (attempt = 0) => {
                const gopayGlobal = typeof window !== 'undefined' ? (window as any)._gopay : undefined;
                if (gopayGlobal && typeof gopayGlobal.checkout === 'function') {
                    if (checkoutLifecycleRef.current.hasCheckoutStarted) {
                        return;
                    }

                    checkoutLifecycleRef.current.hasCheckoutStarted = true;
                    checkoutLifecycleRef.current.hasCheckoutResultHandled = false;
                    checkoutLifecycleRef.current.checkoutStartedAt = Date.now();

                    try {
                        gopayGlobal.checkout(
                            {
                                gatewayUrl,
                                inline: true,
                            },
                            (checkoutResult: { url?: string }) => {
                                const handleCheckoutResultOnce = (handler: () => void) => {
                                    if (checkoutLifecycleRef.current.hasCheckoutResultHandled) {
                                        return;
                                    }

                                    checkoutLifecycleRef.current.hasCheckoutResultHandled = true;
                                    handler();
                                };

                                if (checkoutResult.url) {
                                    const checkoutResultUrl = checkoutResult.url;

                                    // GoPay may return to storefront URL from iframe (e.g. "Back to shop").
                                    // In that case we must finish inline checkout state and navigate explicitly.
                                    if (isInternalGoPayReturnUrl(checkoutResultUrl)) {
                                        if (typeof window !== 'undefined') {
                                            const absoluteCheckoutResultUrl = new URL(
                                                checkoutResultUrl,
                                                window.location.href,
                                            ).toString();

                                            if (absoluteCheckoutResultUrl === window.location.href) {
                                                // Same URL callback should still converge once via completion flow.
                                                handleCheckoutResultOnce(() => {
                                                    handleInlineCheckoutCompletion();
                                                });
                                                return;
                                            }
                                        }

                                        handleCheckoutResultOnce(() => {
                                            checkoutLifecycleRef.current.hasCheckoutStarted = false;
                                            removeGoPayHistoryStateMarker();
                                            closeGoPayInlineCheckout();
                                            void router.replace(checkoutResultUrl);
                                        });
                                    }

                                    // 3DS / external redirect - GoPay handles navigation on its own.
                                    return;
                                }

                                // Non-3DS: iframe closes automatically, then finish according to current page flow
                                handleCheckoutResultOnce(() => {
                                    handleInlineCheckoutCompletion();
                                });
                            },
                        );

                        if (!hasGoPayHistoryStateMarker() && document.getElementById(GOPAY_IFRAME_ID)) {
                            ensureGoPayHistoryStateMarker();
                        }
                    } catch {
                        handleCheckoutInitFailure(t('Failed to initialize payment gateway. Please try again.'));
                    }
                } else if (attempt < 10) {
                    // Backoff polling for async embed.js script load, capped at 500ms
                    setTimeout(
                        () => {
                            startTransition(() => {
                                attemptCheckout(attempt + 1);
                            });
                        },
                        Math.min(100 * (attempt + 1), 500),
                    );
                } else {
                    handleCheckoutInitFailure(t('Payment gateway failed to load. Please refresh the page.'));
                }
            };

            attemptCheckout();
        },
        [
            closeGoPayInlineCheckout,
            ensureGoPayHistoryStateMarker,
            handleCheckoutInitFailure,
            handleInlineCheckoutCompletion,
            hasGoPayHistoryStateMarker,
            removeGoPayHistoryStateMarker,
            router,
            t,
        ],
    );

    const handlePayOrder = useCallback(async () => {
        ensureGoPayHistoryStateMarker();
        setIsPaymentGateActive(true);
        resetCheckoutStartState();
        addRequiresActionToUrl();

        const payOrderResult = await payOrder({ orderUuid });

        if (payOrderResult.error) {
            handlePayOrderError(payOrderResult.error);
            return;
        }

        const gopaySetup = payOrderResult.data?.PayOrder.goPayCreatePaymentSetup;
        const validityHash = payOrderResult.data?.PayOrder.orderPaymentStatusPageValidityHash;

        // Persist payment context before checkout init to avoid race with instant gateway callbacks.
        if (gopaySetup && validityHash) {
            saveGoPayPaymentSession({
                orderUuid,
                orderUrlHash,
                orderPaymentStatusPageValidityHash: validityHash,
                domainUrl,
            });
        }

        if (gopaySetup && orderNumber && paymentName) {
            saveGtmPendingPaymentInLocalStorage({
                orderUuid,
                orderNumber,
                paymentName,
                paymentTransactionsCount:
                    paymentTransactionsCount !== undefined ? paymentTransactionsCount + 1 : undefined,
                domainUrl,
            });
        }

        setGoPayPaymentSetup(gopaySetup ?? undefined);

        if (gopaySetup && typeof window !== 'undefined' && typeof (window as any)._gopay?.checkout === 'function') {
            initGoPayCheckout(gopaySetup.gatewayUrl);
        }
    }, [
        addRequiresActionToUrl,
        payOrder,
        orderUuid,
        orderNumber,
        paymentName,
        paymentTransactionsCount,
        orderUrlHash,
        initGoPayCheckout,
        ensureGoPayHistoryStateMarker,
        handlePayOrderError,
        resetCheckoutStartState,
        domainUrl,
    ]);

    const handlePaymentButtonClick = () => {
        handlePayOrder();
    };

    const handlePaymentError = () => {
        handleCheckoutInitFailure(t('Failed to load payment gateway. Please try again.'));
    };

    const isGoPayCheckoutApiAvailable =
        typeof window !== 'undefined' && typeof (window as any)._gopay?.checkout === 'function';

    const onPayOrder = useCallback(() => {
        void handlePayOrder();
    }, [handlePayOrder]);

    useAutoTriggerGoPayPayment({
        autoTriggeredOrderRef,
        onPayOrder,
        orderUuid,
        requiresAction,
    });

    useMissingSetupFallbackRedirect({
        domainUrl,
        goPayIframeId: GOPAY_IFRAME_ID,
        goPayPaymentSetup,
        isPaymentGateActive,
        orderUuid,
        requiresAction,
        router,
    });

    useInlineCheckoutFallbacks({
        checkoutLifecycleRef,
        goPayIframeId: GOPAY_IFRAME_ID,
        goPayPaymentSetup,
        handleInlineCheckoutCompletion,
        isPaymentGateActive,
        missingIframeFallbackDelayMs: INLINE_CHECKOUT_MISSING_IFRAME_FALLBACK_DELAY_MS,
    });

    useInlineCheckoutPopstateEffect({
        checkoutLifecycleRef,
        goPayIframeId: GOPAY_IFRAME_ID,
        handleInlineCheckoutCompletion,
        hasGoPayHistoryStateMarker,
        isPaymentGateActive,
        removeGoPayHistoryStateMarker,
        removeGoPayInlineCheckoutDomElements,
        resetCheckoutLifecycle,
    });

    return (
        <>
            {isPaymentGateActive && !!goPayPaymentSetup && !isGoPayCheckoutApiAvailable && (
                <Script
                    id="go-pay-embedded-js"
                    src={goPayPaymentSetup.embedJs}
                    strategy="afterInteractive"
                    onError={handlePaymentError}
                    onLoad={() => initGoPayCheckout(goPayPaymentSetup.gatewayUrl)}
                />
            )}
            {requiresAction && !isMaxTransactionCountReached && (
                <Button
                    className={className}
                    hasDisabledLook={isDisabled}
                    size="xlarge"
                    onClick={handlePaymentButtonClick}
                >
                    {isPaymentGateActive ? (
                        <>
                            <SpinnerIcon className="w-5" />
                            {t('You are being redirected...')}
                        </>
                    ) : (
                        initialButtonText
                    )}
                </Button>
            )}
        </>
    );
};
