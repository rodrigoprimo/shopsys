import { AuthConfig, AuthUtilities } from '@urql/exchange-auth';
import {
    RefreshTokensDocument,
    TypeRefreshTokens,
    TypeRefreshTokensVariables,
} from 'graphql/requests/auth/mutations/RefreshTokensMutation.generated';
import { GetServerSidePropsContext, NextPageContext, PreviewData } from 'next';
import { ParsedUrlQuery } from 'querystring';
import { CombinedError, makeOperation, Operation } from 'urql';
import { getTokensFromCookies } from 'utils/auth/getTokensFromCookies';
import { removeTokensFromCookies } from 'utils/auth/removeTokensFromCookies';
import { setTokensToCookies } from 'utils/auth/setTokensToCookies';
import { DomainConfigType } from 'utils/domain/domainConfig';

const DEBUG_PREFIX = '[COOKIE-DEBUG]:AUTH-EXCHANGE';

const isRefreshTokenMutation = (operation: Operation) => {
    return (
        operation.kind === 'mutation' &&
        operation.query.definitions.some((def) => {
            if ('name' in def) {
                return def.name?.value === 'RefreshTokens';
            }

            return false;
        })
    );
};

/**
 * Add access token to each request if authState is valid
 * Access token is not added to the RefreshTokens mutation (allows refreshing tokens with invalid access token)
 */
const addAuthToOperation = (
    operation: Operation,
    domainConfig: DomainConfigType,
    context?: GetServerSidePropsContext<ParsedUrlQuery, PreviewData> | NextPageContext | undefined,
): Operation => {
    const { accessToken, refreshToken } = getTokensFromCookies(domainConfig, context);

    if (!accessToken || !refreshToken || isRefreshTokenMutation(operation)) {
        return operation;
    }

    const fetchOptions =
        typeof operation.context.fetchOptions === 'function'
            ? operation.context.fetchOptions()
            : operation.context.fetchOptions || {};

    return makeOperation(operation.kind, operation, {
        ...operation.context,
        fetchOptions: {
            ...fetchOptions,
            headers: {
                ...fetchOptions.headers,
                'X-Auth-Token': 'Bearer ' + accessToken,
            },
        },
    });
};

/**
 * Check whether error returned from API is an authentication error
 */
const didAuthError = (error: CombinedError): boolean => {
    return error.response?.status === 401;
};

const doTryRefreshToken = async (
    refreshToken: string,
    mutate: AuthUtilities['mutate'],
    domainConfig: DomainConfigType,
    context?: GetServerSidePropsContext | NextPageContext,
): Promise<void> => {
    const { data: refreshTokenData } = await mutate<TypeRefreshTokens, TypeRefreshTokensVariables>(
        RefreshTokensDocument,
        { refreshToken },
    );

    if (!refreshTokenData?.RefreshTokens) {
        removeTokensFromCookies(domainConfig, context);

        if (typeof window !== 'undefined') {
            window.location.reload();
        }

        return;
    }

    setTokensToCookies(
        refreshTokenData.RefreshTokens.accessToken,
        refreshTokenData.RefreshTokens.refreshToken,
        domainConfig,
        context,
    );
};

const refreshAuth = async (
    authUtilities: AuthUtilities,
    domainConfig: DomainConfigType,
    context?: GetServerSidePropsContext | NextPageContext,
): Promise<void> => {
    const { refreshToken } = getTokensFromCookies(domainConfig, context);

    // Debug logging for SSP-3724: Cookie store reset analysis
    console.log(`${DEBUG_PREFIX}:refreshAuth`, {
        hasContext: !!context,
        hasRefreshToken: !!refreshToken,
        isClient: typeof window !== 'undefined',
    });

    try {
        if (!refreshToken) {
            console.warn(`${DEBUG_PREFIX}:refreshAuth - No refresh token, will reload`);
            if (typeof window !== 'undefined') {
                window.location.reload();
            }

            return;
        }

        await doTryRefreshToken(refreshToken, authUtilities.mutate, domainConfig, context);
    } catch (e) {
        // eslint-disable-next-line no-console
        console.error(e);
    }
};

const willAuthError = (
    domainConfig: DomainConfigType,
    context?: GetServerSidePropsContext | NextPageContext,
): boolean => {
    const { accessToken, refreshToken } = getTokensFromCookies(domainConfig, context);

    // If we have a refresh token but no access token, we should refresh
    // This handles the case where access token expired but backend returns 200 with null instead of 401
    const willError = !!refreshToken && !accessToken;

    // Debug logging for SSP-3724: Cookie store reset analysis
    console.log(`${DEBUG_PREFIX}:willAuthError`, {
        hasContext: !!context,
        hasAccessToken: !!accessToken,
        hasRefreshToken: !!refreshToken,
        willError,
    });

    return willError;
};

export const getAuthExchangeOptions =
    (domainConfig: DomainConfigType, context?: GetServerSidePropsContext | NextPageContext) =>
    async (authUtilities: AuthUtilities): Promise<AuthConfig> => ({
        addAuthToOperation: (operation) => addAuthToOperation(operation, domainConfig, context),
        didAuthError,
        willAuthError: () => willAuthError(domainConfig, context),
        refreshAuth: () => refreshAuth(authUtilities, domainConfig, context),
    });
