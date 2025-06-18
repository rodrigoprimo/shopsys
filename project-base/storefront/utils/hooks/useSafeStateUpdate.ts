import { startTransition } from 'react';

/**
 * Custom hook to safely update state during hydration to prevent React error #421
 * Wraps state updates in startTransition to avoid hydration conflicts
 */
export const useSafeStateUpdate = () => {
    const safeUpdate = (updateFn: () => void) => {
        startTransition(() => {
            updateFn();
        });
    };

    return { safeUpdate };
};