import { TypeGoPayCreatePaymentSetup } from 'graphql/types';
import { NextRouter } from 'next/router';
import { MutableRefObject, useCallback, useEffect } from 'react';
import { getGoPayPaymentSession } from 'utils/goPayPaymentSessionStorage';
import { getInternationalizedStaticUrls } from 'utils/staticUrls/getInternationalizedStaticUrls';

/**
 * Each flag is an idempotency guard preventing duplicate operations during GoPay checkout:
 * - `hasCheckoutStarted` — prevents duplicate `_gopay.checkout()` calls
 * - `hasCheckoutResultHandled` — prevents duplicate callback handling (GoPay can fire multiple times)
 * - `isCompletionInProgress` — prevents race between popstate and normal completion
 * - `checkoutStartedAt` — timestamp for the missing-iframe fallback timer
 */
export type CheckoutLifecycleState = {
    hasCheckoutStarted: boolean;
    hasCheckoutResultHandled: boolean;
    isCompletionInProgress: boolean;
    checkoutStartedAt: number | null;
};

type GoPayHistoryStateMarkerArgs = {
    historyStateKey: string;
};

export const useGoPayHistoryStateMarker = ({ historyStateKey }: GoPayHistoryStateMarkerArgs) => {
    const hasGoPayHistoryStateMarker = useCallback(() => {
        if (typeof window === 'undefined') {
            return false;
        }

        const currentState = window.history.state;

        return !!(currentState && typeof currentState === 'object' && currentState[historyStateKey]);
    }, [historyStateKey]);

    const removeGoPayHistoryStateMarker = useCallback(() => {
        if (typeof window === 'undefined') {
            return;
        }

        const currentState = window.history.state;

        if (!currentState || typeof currentState !== 'object' || !currentState[historyStateKey]) {
            return;
        }

        const nextState = { ...currentState };
        delete nextState[historyStateKey];
        window.history.replaceState(nextState, '', window.location.href);
    }, [historyStateKey]);

    const ensureGoPayHistoryStateMarker = useCallback(() => {
        if (typeof window === 'undefined') {
            return;
        }

        if (hasGoPayHistoryStateMarker()) {
            return;
        }

        window.history.pushState(
            {
                ...(window.history.state && typeof window.history.state === 'object' ? window.history.state : {}),
                [historyStateKey]: true,
            },
            '',
            window.location.href,
        );
    }, [hasGoPayHistoryStateMarker, historyStateKey]);

    return {
        hasGoPayHistoryStateMarker,
        removeGoPayHistoryStateMarker,
        ensureGoPayHistoryStateMarker,
    };
};

type RedirectToPaymentConfirmationFromSessionArgs = {
    domainUrl: string;
    orderUuid: string;
    router: NextRouter;
};

export const tryRedirectToPaymentConfirmationFromSession = ({
    domainUrl,
    orderUuid,
    router,
}: RedirectToPaymentConfirmationFromSessionArgs): boolean => {
    const session = getGoPayPaymentSession(domainUrl);

    if (!session || session.orderUuid !== orderUuid) {
        return false;
    }

    const [orderPaymentConfirmationUrl] = getInternationalizedStaticUrls(['/order-payment-confirmation'], domainUrl);

    void router.replace({
        pathname: orderPaymentConfirmationUrl,
        query: {
            orderIdentifier: session.orderUuid,
            ...(session.orderUrlHash ? { orderUrlHash: session.orderUrlHash } : {}),
            orderPaymentStatusPageValidityHash: session.orderPaymentStatusPageValidityHash,
        },
    });

    return true;
};

type AutoTriggerGoPayPaymentArgs = {
    autoTriggeredOrderRef: MutableRefObject<string | null>;
    onPayOrder: () => void;
    orderUuid: string;
    requiresAction?: boolean;
};

export const useAutoTriggerGoPayPayment = ({
    autoTriggeredOrderRef,
    onPayOrder,
    orderUuid,
    requiresAction,
}: AutoTriggerGoPayPaymentArgs) => {
    useEffect(() => {
        if (!requiresAction && autoTriggeredOrderRef.current !== orderUuid) {
            autoTriggeredOrderRef.current = orderUuid;
            onPayOrder();
        }
    }, [autoTriggeredOrderRef, onPayOrder, orderUuid, requiresAction]);
};

type MissingSetupFallbackRedirectArgs = {
    domainUrl: string;
    goPayIframeId: string;
    goPayPaymentSetup?: TypeGoPayCreatePaymentSetup;
    isPaymentGateActive: boolean;
    orderUuid: string;
    requiresAction?: boolean;
    router: NextRouter;
};

export const useMissingSetupFallbackRedirect = ({
    domainUrl,
    goPayIframeId,
    goPayPaymentSetup,
    isPaymentGateActive,
    orderUuid,
    requiresAction,
    router,
}: MissingSetupFallbackRedirectArgs) => {
    useEffect(() => {
        let timeoutId: number | undefined;

        if (requiresAction && isPaymentGateActive && !goPayPaymentSetup) {
            // Safety net if goPayPaymentSetup is still null (e.g. gateway redirected externally)
            timeoutId = window.setTimeout(() => {
                const isInlineCheckoutOpen = !!document.getElementById(goPayIframeId);

                if (isInlineCheckoutOpen) {
                    return;
                }

                tryRedirectToPaymentConfirmationFromSession({
                    domainUrl,
                    orderUuid,
                    router,
                });
            }, 2000);
        }

        return () => {
            if (timeoutId) {
                clearTimeout(timeoutId);
            }
        };
    }, [requiresAction, isPaymentGateActive, goPayPaymentSetup, goPayIframeId, domainUrl, orderUuid, router]);
};

type InlineCheckoutFallbackArgs = {
    checkoutLifecycleRef: MutableRefObject<CheckoutLifecycleState>;
    goPayIframeId: string;
    goPayPaymentSetup?: TypeGoPayCreatePaymentSetup;
    handleInlineCheckoutCompletion: () => void;
    isPaymentGateActive: boolean;
    missingIframeFallbackDelayMs: number;
};

export const useInlineCheckoutFallbacks = ({
    checkoutLifecycleRef,
    goPayIframeId,
    goPayPaymentSetup,
    handleInlineCheckoutCompletion,
    isPaymentGateActive,
    missingIframeFallbackDelayMs,
}: InlineCheckoutFallbackArgs) => {
    useEffect(() => {
        let observer: MutationObserver | undefined;

        if (isPaymentGateActive && goPayPaymentSetup) {
            observer = new MutationObserver(() => {
                const iframe = document.getElementById(goPayIframeId);

                if (iframe || !checkoutLifecycleRef.current.hasCheckoutStarted) {
                    return;
                }

                // Debounce — GoPay may briefly remove/re-add iframe during 3DS transitions
                setTimeout(() => {
                    const iframeStillGone = !document.getElementById(goPayIframeId);

                    if (
                        iframeStillGone &&
                        checkoutLifecycleRef.current.hasCheckoutStarted &&
                        !checkoutLifecycleRef.current.hasCheckoutResultHandled &&
                        !checkoutLifecycleRef.current.isCompletionInProgress
                    ) {
                        handleInlineCheckoutCompletion();
                    }
                }, 300);
            });

            observer.observe(document.body, { childList: true, subtree: true });
        }

        return () => {
            observer?.disconnect();
        };
    }, [checkoutLifecycleRef, goPayIframeId, isPaymentGateActive, goPayPaymentSetup, handleInlineCheckoutCompletion]);

    useEffect(() => {
        let intervalId: number | undefined;

        if (isPaymentGateActive && goPayPaymentSetup) {
            // Fallback for edge cases where MutationObserver misses iframe removal
            intervalId = window.setInterval(() => {
                const checkoutStartedAt = checkoutLifecycleRef.current.checkoutStartedAt;

                if (
                    !checkoutLifecycleRef.current.hasCheckoutStarted ||
                    !checkoutStartedAt ||
                    checkoutLifecycleRef.current.hasCheckoutResultHandled ||
                    checkoutLifecycleRef.current.isCompletionInProgress
                ) {
                    return;
                }

                const isInlineCheckoutOpen = !!document.getElementById(goPayIframeId);

                if (isInlineCheckoutOpen) {
                    return;
                }

                if (Date.now() - checkoutStartedAt < missingIframeFallbackDelayMs) {
                    return;
                }

                handleInlineCheckoutCompletion();
            }, 250);
        }

        return () => {
            if (intervalId) {
                clearInterval(intervalId);
            }
        };
    }, [
        checkoutLifecycleRef,
        goPayIframeId,
        goPayPaymentSetup,
        handleInlineCheckoutCompletion,
        isPaymentGateActive,
        missingIframeFallbackDelayMs,
    ]);
};

type PopstateInlineCheckoutArgs = {
    checkoutLifecycleRef: MutableRefObject<CheckoutLifecycleState>;
    goPayIframeId: string;
    handleInlineCheckoutCompletion: () => void;
    hasGoPayHistoryStateMarker: () => boolean;
    isPaymentGateActive: boolean;
    removeGoPayHistoryStateMarker: () => void;
    removeGoPayInlineCheckoutDomElements: () => void;
    resetCheckoutLifecycle: () => void;
};

export const useInlineCheckoutPopstateEffect = ({
    checkoutLifecycleRef,
    goPayIframeId,
    handleInlineCheckoutCompletion,
    hasGoPayHistoryStateMarker,
    isPaymentGateActive,
    removeGoPayHistoryStateMarker,
    removeGoPayInlineCheckoutDomElements,
    resetCheckoutLifecycle,
}: PopstateInlineCheckoutArgs) => {
    useEffect(() => {
        const handlePopState = () => {
            const isInlineCheckoutOpen = !!document.getElementById(goPayIframeId);
            const hasInlineCheckoutHistoryMarker = hasGoPayHistoryStateMarker();
            const shouldHandleBackFromInlineCheckout =
                hasInlineCheckoutHistoryMarker ||
                isPaymentGateActive ||
                isInlineCheckoutOpen ||
                checkoutLifecycleRef.current.hasCheckoutStarted;

            if (!shouldHandleBackFromInlineCheckout) {
                return;
            }

            if (checkoutLifecycleRef.current.isCompletionInProgress) {
                return;
            }

            if (hasInlineCheckoutHistoryMarker) {
                window.history.go(1);
            }
            handleInlineCheckoutCompletion();
        };

        window.addEventListener('popstate', handlePopState);

        return () => {
            window.removeEventListener('popstate', handlePopState);
            resetCheckoutLifecycle();
            removeGoPayHistoryStateMarker();
            removeGoPayInlineCheckoutDomElements();
        };
    }, [
        checkoutLifecycleRef,
        goPayIframeId,
        handleInlineCheckoutCompletion,
        hasGoPayHistoryStateMarker,
        isPaymentGateActive,
        removeGoPayHistoryStateMarker,
        removeGoPayInlineCheckoutDomElements,
        resetCheckoutLifecycle,
    ]);
};
