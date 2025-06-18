import { useLogoutMutation } from 'graphql/requests/auth/mutations/LogoutMutation.generated';
import { useRouter } from 'next/router';
import { startTransition } from 'react';
import { usePersistStore } from 'store/usePersistStore';
import { useSessionStore } from 'store/useSessionStore';
import { removeTokensFromCookies } from 'utils/auth/removeTokensFromCookies';
import { dispatchBroadcastChannel } from 'utils/useBroadcastChannel';

export const useLogout = () => {
    const [, logoutMutation] = useLogoutMutation();

    const resetContactInformation = usePersistStore((s) => s.resetContactInformation);
    const updateAuthLoadingState = usePersistStore((s) => s.updateAuthLoadingState);
    const updatePageLoadingState = useSessionStore((s) => s.updatePageLoadingState);
    const updateProductListUuids = usePersistStore((s) => s.updateProductListUuids);

    const router = useRouter();

    const logout = async () => {
        const logoutResult = await logoutMutation({});

        if (logoutResult.data?.Logout) {
            removeTokensFromCookies();

            // Wrap state updates in startTransition to prevent hydration conflicts
            startTransition(() => {
                resetContactInformation();
                updateProductListUuids({});
                updatePageLoadingState({ isPageLoading: true, redirectPageType: 'homepage' });
                updateAuthLoadingState('logout-loading');
            });

            dispatchBroadcastChannel('reloadPage');
            router.reload();
        }
    };

    return logout;
};
