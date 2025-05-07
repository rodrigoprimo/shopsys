import { getBaseUrlWithLocale } from './domainUtils';
import getConfig from 'next/config';
import { CustomerUserAreaEnum } from 'types/customer';

export type PublicRuntimeConfig = { publicRuntimeConfig: { domains: DomainConfigType[]; cdnDomain: string } };

const {
    publicRuntimeConfig: { domains: domainsConfig, cdnDomain },
} = getConfig() as PublicRuntimeConfig;

export type DomainConfigType = {
    url: string;
    publicGraphqlEndpoint: string;
    defaultLocale: string;
    currencyCode: string;
    fallbackTimezone: string;
    domainId: number;
    mapSetting: {
        latitude: number;
        longitude: number;
        zoom: number;
    };
    gtmId?: string;
    isLuigisBoxActive: boolean;
    type: CustomerUserAreaEnum;
};

export function getDomainConfig(domainUrl: string, locale: string | undefined): DomainConfigType {
    const replacedDomain = domainUrl.replace(':3000', ':8000');
    const host = getBaseUrlWithLocale(replacedDomain, locale);

    for (const domain of domainsConfig) {
        const isDefaultLocale = locale === 'default';
        const publicDomainUrl = new URL(domain.url || '').host;

        if (!isDefaultLocale && domain.defaultLocale === locale) {
            if (publicDomainUrl !== replacedDomain) {
                // eslint-disable-next-line no-console
                //                 console.warn(`
                // 🚨 Please check the domain config of domain: ${replacedDomain} for the locale: ${locale}
                // 🚨 It is possible that you have two domains with the same locale: ${locale}
                // 🚨 The config domain url is: ${publicDomainUrl}
                // 🚨 The current domain url is: ${replacedDomain}
                //                 `);
                continue;
            }
            return domain;
        }

        if (isDefaultLocale) {
            // on default locale, compare host with replacedDomain to select the correct config
            if (publicDomainUrl === replacedDomain) {
                return domain;
            }
        }
    }

    // Return first domain for CDN domain to properly render error page
    const cdnDomainHost = getBaseUrlWithLocale(new URL(cdnDomain).host, locale);

    if (host === cdnDomainHost) {
        return domainsConfig[0];
    }

    throw new Error('Domain `' + host + '` is not known domain');
}
