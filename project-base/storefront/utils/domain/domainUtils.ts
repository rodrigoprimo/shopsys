import { STATIC_REWRITE_PATHS } from 'config/staticRewritePaths';

export const DEFAULT_LOCALE = 'default';

export const getBaseUrlWithLocale = (baseUrl: string, locale = DEFAULT_LOCALE) => {
    const differentHostDetected = isDifferentHost();

    if (differentHostDetected) {
        return baseUrl;
    }

    const domainWithLocale = `${baseUrl}${locale !== DEFAULT_LOCALE ? `/${locale}` : ''}`;
    return domainWithLocale;
};

export const getBasePathWithLocale = (basePath: string, locale = DEFAULT_LOCALE) => {
    const differentHostDetected = isDifferentHost();

    if (differentHostDetected) {
        return basePath;
    }

    return `${locale !== DEFAULT_LOCALE ? `/${locale}` : ''}${basePath}`;
};

export const getInternalGraphqlEndpoint = (internalEndpoint: string | undefined, locale = DEFAULT_LOCALE) => {
    const differentHostDetected = isDifferentHost();

    if (!internalEndpoint) {
        return undefined;
    }

    if (differentHostDetected) {
        return `${internalEndpoint}graphql/`;
    }

    return `${internalEndpoint}${locale !== DEFAULT_LOCALE ? `${locale}/` : ''}graphql/`;
};

const isDifferentHost = () => {
    const domainsUrl = Object.keys(STATIC_REWRITE_PATHS);
    console.log("🚀 -> isDifferentHost -> domainsUrl:", domainsUrl)
    const firstDomainHost = new URL(domainsUrl[0]).host;

    const isDifferentHost = domainsUrl.some((domainUrl) => {
        const domainHost = new URL(domainUrl).host;

        return firstDomainHost !== domainHost;
    });

    return isDifferentHost;
};

export const getHostFromDomain = (domain: string): string => {
    const url = new URL(domain);
    return `${url.protocol}//${url.host}/`;
};
