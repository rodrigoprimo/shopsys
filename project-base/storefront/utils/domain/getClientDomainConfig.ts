import { DomainConfig, getPublicConfigProperty } from 'envConfig';

export function getClientDomainConfig(): DomainConfig {
    const domainsConfig = getPublicConfigProperty('domains');
    const hostname = window.location.hostname;
    const port = window.location.port;
    const host = port ? `${hostname}:${port}` : hostname;

    const normalizedHost = host.replace(':3000', ':8000');

    const locale = document.documentElement.lang || undefined;

    const parseHost = (url: string): { host: string; pathname: string } | null => {
        try {
            const parsed = new URL(url);
            return { host: parsed.host, pathname: parsed.pathname };
        } catch {
            return null;
        }
    };

    for (const domainConfig of domainsConfig) {
        const parsed = parseHost(domainConfig.url);
        if (!parsed) {
            continue;
        }
        const { host: configHost, pathname: configPath } = parsed;

        if (locale && domainConfig.defaultLocale === locale) {
            if (configHost === normalizedHost || configHost === host) {
                if (configPath === '/' || configPath.startsWith(`/${locale}`)) {
                    return domainConfig;
                }
            }
        }

        if (!locale) {
            if (configHost === normalizedHost || configHost === host) {
                if (configPath === '/' || configPath === '') {
                    return domainConfig;
                }
            }
        }
    }

    const fallback = domainsConfig.find((dc) => {
        const parsed = parseHost(dc.url);
        if (!parsed) {
            return false;
        }
        return parsed.host === normalizedHost || parsed.host === host;
    });

    if (fallback) {
        return fallback;
    }

    throw new Error(`Cannot resolve domainConfig on client for host '${host}'`);
}
