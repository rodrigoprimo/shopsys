# SSP-2260: Sjednocení error handlingu pro friendly URL stránky

## Context

Friendly URL stránky (categories, brands, flags, articles, blogArticles, blogCategories, stores) mají error handling obalený podmínkou `getIsRedirectedFromSsr()`, která kontroluje interní Next.js header `x-nextjs-data`. To způsobuje:

1. **Nekonzistentní chování** — při client-side navigaci se error handling přeskakuje, uživatel vidí rozbitou stránku místo 404/redirect
2. **Nekonzistence se stránkou produktu** — `products/[productSlug].tsx` už dnes volá error handling bezpodmínečně
3. **Závislost na nedokumentovaném Next.js headeru** v 10 souborech (snížíme na 2)
4. **Matoucí název funkce** — `getIsRedirectedFromSsr` neodpovídá tomu, co funkce dělá
5. **Degradovaná 404/500 při CSR** — `_error.tsx` při client-side renderingu nezíská `domainConfig`, zobrazí `MinimalErrorContent` (anglicky, bez layoutu) místo branded stránky
6. **Sekvenční getServerSideProps** — layout queries (navigation, adverts, settings…) čekají na dokončení page queries, i když jsou na sobě nezávislé → zbytečně pomalé TTFB

### Root cause analýza

Při CSR navigaci na neexistující slug:

1. `getServerSideProps` vrátí `{ notFound: true }`
2. Next.js vyvolá `_error.tsx` → `getInitialProps` běží **na klientovi**
3. Na klientovi není `context.req`/`context.res` → `getDomainConfig(context)` nelze zavolat
4. `_error.tsx` vrátí props bez `domainConfig` → `_app.tsx` přeskočí providery → `MinimalErrorContent`

**Řešení:** Na klientovi je `domainConfig` odvoditelný z `window.__ENV.domains` (nastavený `_document.tsx`) + `window.location.hostname`. Stačí přidat client-side branch do `_error.tsx`.

**Důkaz bezpečnosti:** `products/[productSlug].tsx` už dnes volá `handleServerSideErrorResponseForFriendlyUrls` bezpodmínečně (bez `getIsRedirectedFromSsr` guardu).

### Poznámka k MR !550 (GOSSP-1340)

Globus MR !550 řeší stejný problém sekvenčních queries, ale přístupem, který má nevýhody:

- Přidává `onBeforeExtractData` callback do `initServerSideProps` (complex API)
- `initServerSideProps` extrahuje SSR data předčasně → potřebuje workaround `withUrqlStateFromSsrExchange` (dvojitá extrakce)
- Plýtvá resources na error paths (layout queries běží i při 404)

Náš přístup: rozdělit `initServerSideProps` na dvě čisté funkce (`prefetchLayoutQueries` + `buildServerSideProps`), které se přirozeně paralelizují bez hacků.

---

Změny budou implementovány na větvi `tc-ssp-2260-ssr-redirect`.

**Pozn.:** Řádky uvedené u souborů odpovídají stavu na větvi `19.0`. Na větvi PR se mohou lišit — při implementaci vždy hledat podle obsahu, ne podle čísla řádku.

---

## Fáze 1: Testy pro existující chování (před jakoukoliv změnou kódu)

**Pravidlo:** Nejdříve napsat testy pro existující chování a ověřit, že procházejí. Bez zelených testů se nepokračuje na další fázi.

### 1.1 `vitest/utils/isFullPageRequest.test.ts` (nový)

Testuje aktuální `getIsRedirectedFromSsr` (po přejmenování v Fázi 3 jen upravit import):

- `true` když `x-nextjs-data` header chybí (přímý přístup / crawler)
- `true` když `x-nextjs-data` má jinou hodnotu než `'1'`
- `false` když `x-nextjs-data` je `'1'` (client-side navigace)
- `true` když `x-nextjs-data` je `undefined`

### 1.2 `vitest/utils/parsing/getSlugFromServerSideUrl.test.ts` (nový)

Testuje obě větve URL parsování:

- **Full page request** (bez `x-nextjs-data`):
    - Jednoduchá URL → správný slug
    - URL s query parametry → slug bez parametrů
    - URL s leading slash → slug bez slashe
    - Prázdná URL
- **Client-side navigace** (`x-nextjs-data: 1`):
    - Next.js data URL formát (`/_next/data/BUILD_ID/slug.json`) → správný slug
    - Data URL s query parametry
    - Slug s pomlčkami
    - Vnořená cesta → poslední segment

### 1.3 `vitest/utils/errors/handleServerSideErrorResponseForFriendlyUrls.test.ts` (nový)

Testuje error handler (mockuje `utils/errors/isWithErrorDebugging`):

- **Bez chyby, data existují** → `null`
- **401 (unauthorized)** → redirect na login
- **500 (server error, debugging off)** → throw `'Internal Server Error'`
- **500 (server error, debugging on)** → throw s JSON detailem chyby
- **Data neexistují (404)** → `{ notFound: true }`
- **Data neexistují + undefined error** → `{ notFound: true }`
- **503 (maintenance)** → `null` (nepřekrývá maintenance mode)
- **Price filter error** → redirect na URL bez filtru
- **Konzistence chování** — stejný výsledek bez ohledu na typ requestu

→ **Gate:** Všechny testy MUSÍ projít (`docker compose exec storefront pnpm run test--no-watch`) před pokračováním.

---

## Fáze 2: Client-side domainConfig resolution + úprava `_error.tsx`

### 2.1 Nová utilita `utils/domain/getClientDomainConfig.ts`

Klientová verze `getDomainConfig` — místo `context.req.headers.host` použije `window.location` + `window.__ENV.domains`:

```typescript
import { DomainConfig, getPublicConfigProperty } from 'envConfig';

/**
 * Resolves domainConfig on the client side using window.location and window.__ENV.domains.
 * Used by _error.tsx when getInitialProps runs on the client (CSR 404/500).
 */
export function getClientDomainConfig(): DomainConfig {
    const domainsConfig = getPublicConfigProperty('domains');
    const hostname = window.location.hostname;
    const port = window.location.port;
    const host = port ? `${hostname}:${port}` : hostname;

    // Normalize port (storefront :3000 → backend :8000, same as getDomainConfig)
    const normalizedHost = host.replace(':3000', ':8000');

    // Try to get locale from <html lang="..."> (set by next-translate)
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
        if (!parsed) continue;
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

    // Fallback: first domain matching the host
    const fallback = domainsConfig.find((dc) => {
        const parsed = parseHost(dc.url);
        if (!parsed) return false;
        return parsed.host === normalizedHost || parsed.host === host;
    });

    if (fallback) {
        return fallback;
    }

    throw new Error(`Cannot resolve domainConfig on client for host '${host}'`);
}
```

### 2.2 Úprava `pages/_error.tsx` — přidat client-side branch

Aktuální flow:

```
getInitialProps:
├── Server-side + NENÍ runtime error → getDomainConfig(context) → full rendering
├── Server-side + JE runtime error   → MinimalErrorContent
└── Client-side (žádný req/res)      → MinimalErrorContent
```

Nový flow:

```
getInitialProps:
├── Server-side + NENÍ runtime error → getDomainConfig(context) → full rendering (beze změny)
├── Server-side + JE runtime error   → MinimalErrorContent (beze změny)
├── Client-side                      → getClientDomainConfig() → full rendering (NOVÉ)
└── Fallback (cokoliv selže)         → MinimalErrorContent (beze změny)
```

Konkrétní změna v `getInitialProps` — za existující server-side `if` blok (řádky 54-89) přidat nový `if` blok:

```typescript
// Client-side: resolve domainConfig from window.__ENV + window.location
if (typeof window !== 'undefined') {
    try {
        const domainConfig = getClientDomainConfig();

        return {
            statusCode,
            err: errorMessage,
            domainConfig,
            customerUserRoles: [],
        };
    } catch (e) {
        // getClientDomainConfig failed - fall through to minimal rendering
    }
}
```

Přidat import nahoře:

```typescript
import { getClientDomainConfig } from 'utils/domain/getClientDomainConfig';
```

**Poznámky:**

- Na klientovi nepotřebujeme `loadNamespaces` — `Error404Content` používá namespace `common` (přímo) a `accessibility` (přes `CommonLayout`). Oba jsou načtené na každé stránce, takže `next-translate` je má v paměti z předchozí navigace.
- `cookiesStore` nepředáváme — viz 1.3 níže proč je to bezpečné
- Runtime errors na serveru zůstávají na `MinimalErrorContent` — bezpečný fallback, nechceme riskovat další chybu

### 2.3 Úprava `CookiesStoreProvider` — fallback pro undefined

**Problém:** Když `_error.tsx` na klientovi vrátí `domainConfig` ale ne `cookiesStore`, `_app.tsx` vykreslí providery včetně `CookiesStoreProvider`. Ten dostane `undefined` jako `cookieStoreStateFromServer` → `createCookiesStore(undefined)` → store bez správných defaults.

**Fix v `components/providers/CookiesStoreProvider.tsx`:**

Aktuální kód (řádek 15):

```typescript
const [store] = useState(() => createCookiesStore(cookieStoreStateFromServer));
```

Změnit na:

```typescript
const [store] = useState(() => createCookiesStore(cookieStoreStateFromServer ?? getDefaultCookiesStoreState()));
```

Přidat export `getDefaultCookiesStoreState` do `utils/cookies/cookiesStore.ts` — funkce `getDefaultInitState` tam existuje, ale je privátní. Je potřeba ji exportovat pod novým názvem:

```typescript
// utils/cookies/cookiesStore.ts — přidat export:
export const getDefaultCookiesStoreState = getDefaultInitState;
```

**Proč je fix nutný:** S novou client-side branch v `_error.tsx` vrátíme `domainConfig` BEZ `cookiesStore`. `_app.tsx` kontroluje jen `if (!domainConfig)` — takže providery se vykreslí, včetně `CookiesStoreProvider`. Ten dostane `undefined` → spreading `undefined` v JS je no-op (nespadne), ale store bude mít všechna pole `undefined` místo defaults.

### 2.4 Test `vitest/utils/domain/getClientDomainConfig.test.ts` (nový)

Testuje client-side domain resolution (mockuje `window.location` a `window.__ENV`):

- Jednoduchá doména → správný domainConfig
- Doména s portem `:3000` → normalizace na `:8000`
- Locale z `<html lang>` → správná doména pro daný jazyk
- Neznámá doména → throw Error
- Fallback na první matchující doménu

---

## Fáze 3: Přejmenování utility

### 3.1 Vytvořit nový soubor `utils/isFullPageRequest.ts`

```typescript
import { NextIncomingMessage } from 'next/dist/server/request-meta';

export const isFullPageRequest = (requestHeaders: NextIncomingMessage['headers']): boolean => {
    return requestHeaders['x-nextjs-data'] !== '1';
};
```

### 3.2 Smazat starý soubor `utils/getIsRedirectedFromSsr.ts`

---

## Fáze 4: Aktualizace souborů, které si PONECHÁVAJÍ funkci (přejmenování importu)

### 4.1 `utils/serverSide/initServerSideProps.ts`

Změnit import (řádek 36):

```typescript
// PŘED:
import { getIsRedirectedFromSsr } from 'utils/getIsRedirectedFromSsr';
// PO:
import { isFullPageRequest } from 'utils/isFullPageRequest';
```

Změnit použití (řádek 133):

```typescript
// PŘED:
const isRedirectedFromSsr = getIsRedirectedFromSsr(context.req.headers);
// PO:
const isFirstPageLoad = isFullPageRequest(context.req.headers);
```

Změnit referenci na proměnnou (řádek 142):

```typescript
// PŘED:
...(isRedirectedFromSsr ? queriesNotToBeFetchedDuringClientSideNavigation : []),
// PO:
...(isFirstPageLoad ? queriesNotToBeFetchedDuringClientSideNavigation : []),
```

### 4.2 `utils/parsing/getSlugFromServerSideUrl.ts`

Změnit import:

```typescript
// PŘED:
import { getIsRedirectedFromSsr } from 'utils/getIsRedirectedFromSsr';
// PO:
import { isFullPageRequest } from 'utils/isFullPageRequest';
```

Změnit použití:

```typescript
// PŘED:
if (getIsRedirectedFromSsr(requestHeaders)) {
// PO:
if (isFullPageRequest(requestHeaders)) {
```

---

## Fáze 5: Odstranění podmínky z page souborů (7 souborů)

Vzor změny: odstranit `if (getIsRedirectedFromSsr(...))` obalení, nechat error handling běžet bezpodmínečně, odstranit import.

### 5.1 `pages/stores/[storeSlug].tsx`

**Smazat import:**

```typescript
import { getIsRedirectedFromSsr } from 'utils/getIsRedirectedFromSsr';
```

**Nahradit blok (řádky 72-83):**

```typescript
// PŘED:
if (getIsRedirectedFromSsr(context.req.headers)) {
    const serverSideErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
        storeResponse.error,
        storeResponse.data?.store,
        context,
        domainConfig.url,
    );

    if (serverSideErrorResponse) {
        return serverSideErrorResponse;
    }
}
```

```typescript
// PO:
const serverSideErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
    storeResponse.error,
    storeResponse.data?.store,
    context,
    domainConfig.url,
);

if (serverSideErrorResponse) {
    return serverSideErrorResponse;
}
```

### 5.2 `pages/articles/[articleSlug].tsx`

**Smazat import:** `import { getIsRedirectedFromSsr } from 'utils/getIsRedirectedFromSsr';`

**Nahradit blok (řádky 99-110):** Stejný pattern — unwrapnout `if` guard, ponechat obsah.

```typescript
// PO:
const serverSideErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
    articleResponse.error,
    articleResponse.data?.article,
    context,
    domainConfig.url,
);

if (serverSideErrorResponse) {
    return serverSideErrorResponse;
}
```

### 5.3 `pages/blogArticles/[blogArticleSlug].tsx`

**Smazat import:** `import { getIsRedirectedFromSsr } from 'utils/getIsRedirectedFromSsr';`

**Nahradit blok (řádky 103-114):** Stejný pattern.

```typescript
// PO:
const serverSideErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
    blogArticleResponse.error,
    blogArticleResponse.data?.blogArticle,
    context,
    domainConfig.url,
);

if (serverSideErrorResponse) {
    return serverSideErrorResponse;
}
```

### 5.4 `pages/blogCategories/[blogCategorySlug].tsx`

**Smazat import:** `import { getIsRedirectedFromSsr } from 'utils/getIsRedirectedFromSsr';`

**Nahradit blok (řádky 96-108):** Pozor — tady je navíc lokální proměnná `isRedirectedFromSsr`.

```typescript
// PŘED:
const isRedirectedFromSsr = getIsRedirectedFromSsr(context.req.headers);
if (isRedirectedFromSsr) {
    const serverSideErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
        blogCategoryResponse.error,
        blogCategoryResponse.data?.blogCategory,
        context,
        domainConfig.url,
    );

    if (serverSideErrorResponse) {
        return serverSideErrorResponse;
    }
}
```

```typescript
// PO (smazat i proměnnou):
const serverSideErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
    blogCategoryResponse.error,
    blogCategoryResponse.data?.blogCategory,
    context,
    domainConfig.url,
);

if (serverSideErrorResponse) {
    return serverSideErrorResponse;
}
```

### 5.5 `pages/categories/[categorySlug].tsx`

**Smazat import:** `import { getIsRedirectedFromSsr } from 'utils/getIsRedirectedFromSsr';`

**Nahradit blok (řádky 136-160):** Dvě error response kontroly.

```typescript
// PŘED:
if (getIsRedirectedFromSsr(context.req.headers)) {
    const serverSideCategoryDetailErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
        categoryDetailResponse.error,
        categoryDetailResponse.data?.category,
        context,
        domainConfig.url,
        urlSlug,
    );

    if (serverSideCategoryDetailErrorResponse) {
        return serverSideCategoryDetailErrorResponse;
    }

    const serverSideCategoryProductsErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
        categoryProductsResponse.error,
        categoryProductsResponse.data?.products,
        context,
        domainConfig.url,
        urlSlug,
    );

    if (serverSideCategoryProductsErrorResponse) {
        return serverSideCategoryProductsErrorResponse;
    }
}
```

```typescript
// PO:
const serverSideCategoryDetailErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
    categoryDetailResponse.error,
    categoryDetailResponse.data?.category,
    context,
    domainConfig.url,
    urlSlug,
);

if (serverSideCategoryDetailErrorResponse) {
    return serverSideCategoryDetailErrorResponse;
}

const serverSideCategoryProductsErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
    categoryProductsResponse.error,
    categoryProductsResponse.data?.products,
    context,
    domainConfig.url,
    urlSlug,
);

if (serverSideCategoryProductsErrorResponse) {
    return serverSideCategoryProductsErrorResponse;
}
```

### 5.6 `pages/brands/[brandSlug].tsx`

**Smazat import:** `import { getIsRedirectedFromSsr } from 'utils/getIsRedirectedFromSsr';`

**Nahradit blok (řádky 139-163):** Dvě error response kontroly — identický pattern jako categories.

```typescript
// PO:
const serverSideBrandDetailErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
    brandDetailResponse.error,
    brandDetailResponse.data?.brand,
    context,
    domainConfig.url,
    urlSlug,
);

if (serverSideBrandDetailErrorResponse) {
    return serverSideBrandDetailErrorResponse;
}

const serverSideBrandProductsErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
    brandProductsResponse.error,
    brandProductsResponse.data?.products,
    context,
    domainConfig.url,
    urlSlug,
);

if (serverSideBrandProductsErrorResponse) {
    return serverSideBrandProductsErrorResponse;
}
```

### 5.7 `pages/flags/[flagSlug].tsx`

**Smazat import:** `import { getIsRedirectedFromSsr } from 'utils/getIsRedirectedFromSsr';`

**Nahradit blok (řádky 127-151):** Dvě error response kontroly — identický pattern jako categories/brands.

```typescript
// PO:
const serverSideFlagDetailErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
    flagDetailResponse.error,
    flagDetailResponse.data?.flag,
    context,
    domainConfig.url,
    urlSlug,
);

if (serverSideFlagDetailErrorResponse) {
    return serverSideFlagDetailErrorResponse;
}

const serverSideFlagProductsErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
    flagProductsResponse.error,
    flagProductsResponse.data?.products,
    context,
    domainConfig.url,
    urlSlug,
);

if (serverSideFlagProductsErrorResponse) {
    return serverSideFlagProductsErrorResponse;
}
```

---

## Fáze 6: Refaktor `initServerSideProps` pro paralelizaci (TTFB improvement)

### Motivace

Aktuální flow v page souborech je sekvenční:

```
1. await page queries (categoryDetail, categoryProducts)    ~200ms
2. error handling
3. await initServerSideProps(layout queries + extractData)   ~300ms
                                                    TOTAL:  ~500ms
```

Cíl — layout queries běží paralelně s page queries:

```
1. Promise.all([page queries, layout queries])      ~max(200, 300) = ~300ms
2. error handling
3. buildServerSideProps(extractData + auth)          ~10ms
                                                    TOTAL:  ~310ms
```

### 6.1 Rozdělit `initServerSideProps` na dvě funkce

Soubor: `utils/serverSide/initServerSideProps.ts`

**Nový typ pro layout query výsledek:**

```typescript
export type LayoutQueryResult = {
    resolvedQueries: OperationResult<any, any>[];
    seoPageSlug: string | undefined;
};
```

**Nový helper pro layout-only queries (extrahovat z řádků 104-131):**

```typescript
const getLayoutOnlyQueries = (seoPageSlug: string | undefined): QueriesArray<any> => [
    { query: NotificationBarsDocument },
    { query: NavigationQueryDocument },
    {
        query: ArticlesQueryDocument,
        variables: {
            placement: [
                TypeArticlePlacementTypeEnum.Footer1,
                TypeArticlePlacementTypeEnum.Footer2,
                TypeArticlePlacementTypeEnum.Footer3,
                TypeArticlePlacementTypeEnum.Footer4,
            ],
            first: 100,
        },
    },
    { query: AdvertsQueryDocument, variables: { positionNames: ['header', 'footer'], categoryUuid: null } },
    { query: SettingsQueryDocument },
    ...(seoPageSlug ? [{ query: SeoPageQueryDocument, variables: { pageSlug: seoPageSlug } }] : []),
];
```

**`prefetchLayoutQueries`** — spustí layout queries, vrátí promise s výsledky:

```typescript
type PrefetchLayoutParams<VariablesType> = {
    client: Client;
    context: GetServerSidePropsContext;
    domainConfig: DomainConfigType;
    prefetchedQueries?: QueriesArray<VariablesType>;
};

export const prefetchLayoutQueries = async <VariablesType extends Variables>({
    client,
    context,
    domainConfig,
    prefetchedQueries: additionalPrefetchQueries = [],
}: PrefetchLayoutParams<VariablesType>): Promise<LayoutQueryResult> => {
    const seoPageSlug = extractSeoPageSlugFromUrl(context.resolvedUrl, domainConfig.url);
    const isFirstPageLoad = isFullPageRequest(context.req.headers);

    const queries: QueriesArray<any> = [
        { query: CurrentCustomerUserQueryDocument },
        ...(isFirstPageLoad ? getLayoutOnlyQueries(seoPageSlug) : []),
        ...additionalPrefetchQueries,
    ];

    const resolvedQueries = await Promise.all(queries.map((q) => client.query(q.query, q.variables).toPromise()));

    return { resolvedQueries, seoPageSlug };
};
```

**`buildServerSideProps`** — zpracuje výsledky, nastaví CSP hlavičky, extrahuje SSR data:

**Požadované importy** (navíc oproti stávajícím): `isEnvironment` z `utils/isEnvironment`, `applyStorefrontDevelopmentCspAppendices` z příslušného modulu (zkontrolovat stávající import v `initServerSideProps.ts`).

```typescript
type BuildServerSidePropsParams = {
    layoutResult: LayoutQueryResult;
    client: Client;
    ssrExchange: SSRExchange;
    context: GetServerSidePropsContext;
    domainConfig: DomainConfigType;
    authenticationConfig?: {
        authenticationRequired?: boolean;
        authorizedRoles?: TypeCustomerUserRoleEnum[];
        authorizedAreas?: CustomerUserAreaEnum[];
    };
    additionalProps?: Record<string, any>;
    pageQueryResults?: OperationResult<any, any>[];
};

export const buildServerSideProps = async ({
    layoutResult,
    client,
    ssrExchange,
    context,
    domainConfig,
    authenticationConfig = { authenticationRequired: false },
    additionalProps = {},
    pageQueryResults = [],
}: BuildServerSidePropsParams): Promise<GetServerSidePropsResult<Omit<ServerSidePropsType, 'cookiesStore'>>> => {
    const { resolvedQueries } = layoutResult;

    // CSP header — must run before any early return
    const allResults = [...pageQueryResults, ...resolvedQueries];
    const settingsResult = allResults.find((query) => query.data?.settings?.cspHeader !== undefined);
    let cspHeaderValue = settingsResult?.data?.settings?.cspHeader;

    if (cspHeaderValue) {
        if (isEnvironment('development')) {
            cspHeaderValue = applyStorefrontDevelopmentCspAppendices(cspHeaderValue);
        }

        context.res.setHeader('Content-Security-Policy', cspHeaderValue);
    }

    // Slug redirect (301) — slug data comes from @friendlyUrl directive on PAGE queries,
    // not layout queries. We search both pageQueryResults and resolvedQueries.
    const slugResult = allResults.find((query) => !!query.data?.slug?.slug);
    const parsedSlug = slugResult?.data.slug.slug;

    const { trimmedUrlWithoutQueryParams, queryParams } = getServerSideInternationalizedStaticUrl(
        context,
        domainConfig.url,
    );

    if (parsedSlug && parsedSlug !== trimmedUrlWithoutQueryParams) {
        return {
            redirect: {
                statusCode: 301,
                destination: `${parsedSlug}${queryParams ?? ''}`,
            },
        };
    }

    // Auth check — reads from urql cache (populated by prefetchLayoutQueries)
    if (authenticationConfig.authenticationRequired) {
        const isUserLoggedIn = isUserLoggedInSSR(client);

        if (!isUserLoggedIn) {
            return getUnauthenticatedRedirectSSR(
                getUrlWithoutGetParameters(context.resolvedUrl),
                domainConfig.url,
                context,
            );
        }
    }

    // Authorization check
    let isForbidden = false;
    const customerUserRoles = getCurrentCustomerUserRoles(client);

    if (authenticationConfig.authorizedRoles || authenticationConfig.authorizedAreas) {
        const isUserAuthorized = getIsUserAuthorizedToViewPage(
            customerUserRoles,
            domainConfig.type,
            authenticationConfig.authorizedRoles,
            authenticationConfig.authorizedAreas,
        );

        if (!isUserAuthorized) {
            context.res.statusCode = 403;
            isForbidden = true;
        }
    }

    // Maintenance check — check all queries (layout + page)
    const isMaintenance = allResults.some((query) => query.error?.response?.status === 503);
    if (isMaintenance) {
        context.res.statusCode = 503;
    }

    // Extract SSR data — runs AFTER all queries (page + layout) are completed
    return {
        props: {
            ...(await loadNamespaces({
                locale: domainConfig.defaultLocale,
                pathname: trimmedUrlWithoutQueryParams,
                namespaces: ['common', 'accessibility'],
            })),
            domainConfig,
            urqlState: JSON.parse(JSON.stringify(ssrExchange.extractData())),
            isMaintenance,
            isForbidden,
            customerUserRoles,
            ...additionalProps,
        },
    };
};
```

### 6.2 Zachovat `initServerSideProps` jako wrapper (zpětná kompatibilita)

Stávající `initServerSideProps` se zachová jako convenience wrapper. Použijí ho stránky, které nepotřebují paralelizaci (~35 stránek: cart, login, search, customer/_, contact-form, order/_, registration, reset-password, …):

```typescript
export const initServerSideProps = async <VariablesType extends Variables>({
    domainConfig,
    context,
    redisClient,
    t,
    authenticationConfig = { authenticationRequired: false },
    prefetchedQueries: additionalPrefetchQueries = [],
    client: clientOverride,
    ssrExchange: ssrExchangeOverride,
    additionalProps = {},
}: InitServerSidePropsParameters<VariablesType>): Promise<
    GetServerSidePropsResult<Omit<ServerSidePropsType, 'cookiesStore'>>
> => {
    const currentSsrCache = ssrExchangeOverride ?? ssrExchange({ isClient: false });
    const currentClient =
        clientOverride ??
        createClient({
            t,
            ssrExchange: currentSsrCache,
            domainConfig,
            redisClient,
            context,
        });

    const layoutResult = await prefetchLayoutQueries({
        client: currentClient,
        context,
        domainConfig,
        prefetchedQueries: additionalPrefetchQueries,
    });

    // Wrapper nevolá s pageQueryResults — ~35 jednoduchých stránek nemá page queries,
    // takže slug redirect a maintenance check prohledává jen layout query výsledky.
    // To je OK: tyto stránky nemají @friendlyUrl queries a slug data v layout queries neexistují.
    return buildServerSideProps({
        layoutResult,
        client: currentClient,
        ssrExchange: currentSsrCache,
        context,
        domainConfig,
        authenticationConfig,
        additionalProps,
    });
};
```

### 6.3 Aktualizace page souborů — paralelizace

**Důležitý kontext:** Všechny page soubory jsou obaleny `getServerSidePropsWrapper` (soubor `utils/serverSide/getServerSidePropsWrapper.ts`), který vytváří a předává tyto proměnné do callbacku:

- `domainConfig` — z `getDomainConfig(context)`
- `ssrExchange` — z `ssrExchange({ isClient: false })`
- `redisClient` — připojený Redis klient
- `t` — překladová funkce z `next-translate`
- `cookiesStoreState` — z `getCookiesStoreState(domainConfig, context)`

Wrapper také po dokončení callbacku:

- Odpojí `redisClient`
- Přidá `cookiesStore` do výsledných props (pokud callback vrátil `{ props }`)

V patternech níže proměnné `client`, `ssrExchange`, `domainConfig`, `context`, `t`, `redisClient` a `cookiesStoreState` pochází z tohoto wrapperu.

#### Pattern A: Stránky bez dependent queries (stores)

```typescript
// stores/[storeSlug].tsx
const storePromise = client!.query(StoreDetailQueryDocument, { urlSlug }).toPromise();

const [storeResponse, layoutResult] = await Promise.all([
    storePromise,
    prefetchLayoutQueries({ client, context, domainConfig }),
]);

const serverSideErrorResponse = handleServerSideErrorResponseForFriendlyUrls(
    storeResponse.error,
    storeResponse.data?.store,
    context,
    domainConfig.url,
);
if (serverSideErrorResponse) return serverSideErrorResponse;

return buildServerSideProps({
    layoutResult,
    client,
    ssrExchange,
    context,
    domainConfig,
    pageQueryResults: [storeResponse],
});
```

#### Pattern B1: Stránky s dvěma paralelními page queries + sekvenční category adverts (categories)

```typescript
// categories/[categorySlug].tsx
// Pozn.: categories používá `await createClient(...)` (na rozdíl od ostatních stránek, kde je createClient synchronní)
const client = await createClient({ domainConfig, ssrExchange, redisClient, context, t });

const [categoryDetailResponse, categoryProductsResponse, layoutResult] = await Promise.all([
    categoryDetailResponsePromise,
    categoryProductsResponsePromise,
    prefetchLayoutQueries({ client, context, domainConfig }),
]);

// error handling (unwrapped)...

// Category-specific adverts — must be sequential (needs categoryUuid from response)
const categoryUuid = categoryDetailResponse.data?.category?.uuid || null;
await client
    .query(AdvertsQueryDocument, {
        positionNames: ['productListSecondRow'],
        categoryUuid,
    })
    .toPromise();

return buildServerSideProps({
    layoutResult,
    client,
    ssrExchange,
    context,
    domainConfig,
    pageQueryResults: [categoryDetailResponse, categoryProductsResponse],
});
```

**Pozn. k categories:** Proměnná `categoryUuid` závisí na `categoryDetailResponse`, proto nelze adverts query paralelizovat s layout queries. Místo toho se category-specific adverts fetchnou sekvenčně po `Promise.all`, jakmile známe `categoryUuid`. Tím se zachová SSR prefetch adverts pro správnou kategorii a nedojde k CLS (layout shift).

#### Pattern B2: Stránky s dvěma paralelními page queries bez prefetchedQueries (brands, flags)

```typescript
// brands/[brandSlug].tsx, flags/[flagSlug].tsx — nemají prefetchedQueries
const client = createClient({ t, ssrExchange, domainConfig, redisClient, context });

const [brandDetailResponse, brandProductsResponse, layoutResult] = await Promise.all([
    brandDetailResponsePromise,
    brandProductsResponsePromise,
    prefetchLayoutQueries({ client, context, domainConfig }),
]);

// error handling (unwrapped — dvě kontroly)...

return buildServerSideProps({
    layoutResult,
    client,
    ssrExchange,
    context,
    domainConfig,
    pageQueryResults: [brandDetailResponse, brandProductsResponse],
});
```

#### Pattern C: Stránky s dependent queries (articles)

```typescript
// articles/[articleSlug].tsx — žádné prefetchedQueries
const [articleResponse, layoutResult] = await Promise.all([
    articlePromise,
    prefetchLayoutQueries({ client, context, domainConfig }),
]);

// error handling (unwrapped)...

// Dependent query — runs AFTER article is resolved
const parsedCatnums = parseCatnums(article?.text ?? '');
if (parsedCatnums.length > 0) {
    await client!.query(ProductsByCatnumsDocument, { catnums: parsedCatnums }).toPromise();
}

// extractData() in buildServerSideProps captures ALL queries including dependent ones
return buildServerSideProps({
    layoutResult,
    client,
    ssrExchange,
    context,
    domainConfig,
    pageQueryResults: [articleResponse],
});
```

#### Pattern C2: Stránky s dependent queries + prefetchedQueries (blogArticles)

```typescript
// blogArticles/[blogArticleSlug].tsx — má prefetchedQueries: BlogCategoriesDocument
const [blogArticleResponse, layoutResult] = await Promise.all([
    blogArticlePromise,
    prefetchLayoutQueries({
        client,
        context,
        domainConfig,
        prefetchedQueries: [{ query: BlogCategoriesDocument }],
    }),
]);

// error handling (unwrapped)...

// Dependent query — runs AFTER blogArticle is resolved
const parsedCatnums = parseCatnums(blogArticleResponse.data?.blogArticle?.text ?? '');
if (parsedCatnums.length > 0) {
    await client!.query(ProductsByCatnumsDocument, { catnums: parsedCatnums }).toPromise();
}

return buildServerSideProps({
    layoutResult,
    client,
    ssrExchange,
    context,
    domainConfig,
    pageQueryResults: [blogArticleResponse],
});
```

#### Pattern D: Stránky s dependent queries + prefetchedQueries (blogCategories)

```typescript
// blogCategories/[blogCategorySlug].tsx
const [blogCategoryResponse, layoutResult] = await Promise.all([
    blogCategoryPromise,
    prefetchLayoutQueries({
        client,
        context,
        domainConfig,
        prefetchedQueries: [{ query: BlogCategoriesDocument }],
    }),
]);

// error handling (unwrapped)...

// Dependent query
const blogCategoryUuid = blogCategoryResponse.data?.blogCategory?.uuid;
if (blogCategoryUuid) {
    await client!
        .query(BlogCategoryArticlesDocument, {
            uuid: blogCategoryUuid,
            endCursor: getEndCursor(page),
            pageSize: DEFAULT_PAGE_SIZE,
        })
        .toPromise();
}

return buildServerSideProps({
    layoutResult,
    client,
    ssrExchange,
    context,
    domainConfig,
    pageQueryResults: [blogCategoryResponse],
});
```

#### Pattern E: Products (conditional prefetchedQueries)

```typescript
// products/[productSlug].tsx
const [productResponse, layoutResult] = await Promise.all([
    productPromise,
    prefetchLayoutQueries({ client, context, domainConfig }),
]);

// error handling (already unconditional)...
// variant redirect...

// Dependent conditional query
if (domainConfig.isLuigisBoxActive && productData?.__typename === 'RegularProduct') {
    await client!
        .query(RecommendedProductsQueryDocument, {
            itemUuids: [productData.uuid],
            userIdentifier: cookiesStoreState.userIdentifier,
            recommendationType: TypeRecommendationType.ItemDetail,
            recommenderClientIdentifier: getRecommenderClientIdentifier(FriendlyPagesDestinations.product),
            limit: 10,
        })
        .toPromise();
}

return buildServerSideProps({
    layoutResult,
    client,
    ssrExchange,
    context,
    domainConfig,
    pageQueryResults: [productResponse],
});
```

### 6.4 Testy pro nové funkce

#### `vitest/utils/serverSide/prefetchLayoutQueries.test.ts` (nový)

Testuje novou funkci (mockuje urql client):

- Při SSR (full page load) fetchuje layout queries (Navigation, NotificationBars, Adverts, Articles, Settings) + CurrentCustomerUser
- Při CSR navigaci fetchuje jen CurrentCustomerUser (přeskakuje layout queries)
- Přidává prefetchedQueries do query listu
- SEO page slug se správně extrahuje a SeoPageQuery se přidá do query listu
- Vrací `LayoutQueryResult` se správnou strukturou

#### `vitest/utils/serverSide/buildServerSideProps.test.ts` (nový)

Testuje novou funkci (mockuje urql client cache):

- Slug redirect (301) když parsedSlug !== aktuální URL
- Auth redirect na login když `authenticationRequired` a uživatel nepřihlášen
- 403 forbidden flag když uživatel nemá správnou roli
- 503 maintenance detection
- `extractData()` vrací správný urqlState
- `loadNamespaces` se volá se správným locale a pathname

### Výhody oproti MR !550:

- **Žádný `onBeforeExtractData` callback** — dependent queries se řeší přirozeně sekvenčně po `Promise.all`
- **Žádný `withUrqlStateFromSsrExchange` workaround** — `extractData()` se volá jen jednou v `buildServerSideProps`, ve správný čas (po VŠECH queries)
- **Čitelné API** — `prefetchLayoutQueries` + `buildServerSideProps` místo jedné monolitické funkce s callbacks
- **Zpětná kompatibilita** — `initServerSideProps` wrapper zůstává pro ~35 jednoduchých stránek
- **Auth funguje správně** — `buildServerSideProps` dostává `client` referenci, takže `isUserLoggedInSSR(client)` a `getCurrentCustomerUserRoles(client)` čtou z urql cache, kde je `CurrentCustomerUser` query z `prefetchLayoutQueries`

---

## Fáze 7: Aktualizace dokumentace

### 7.1 `docs/storefront/error-handling.md` (řádky 286-306)

- Odstranit `if (isRedirectedFromSsr(context.req.headers))` obalení z ukázkového kódu
- Aktualizovat příklad s novým API (`prefetchLayoutQueries` + `buildServerSideProps`)

---

## Soubory k úpravě (shrnutí)

| Soubor                                                                     | Akce                                                                                  | Fáze |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---- |
| `vitest/utils/isFullPageRequest.test.ts`                                   | **Nový** test pro existující chování                                                  | 1    |
| `vitest/utils/parsing/getSlugFromServerSideUrl.test.ts`                    | **Nový** test pro existující chování                                                  | 1    |
| `vitest/utils/errors/handleServerSideErrorResponseForFriendlyUrls.test.ts` | **Nový** test pro existující chování                                                  | 1    |
| `utils/domain/getClientDomainConfig.ts`                                    | **Nový** (client-side domain resolution)                                              | 2    |
| `vitest/utils/domain/getClientDomainConfig.test.ts`                        | **Nový** test                                                                         | 2    |
| `pages/_error.tsx`                                                         | Přidat client-side branch + import                                                    | 2    |
| `components/providers/CookiesStoreProvider.tsx`                            | Fallback pro undefined cookiesStore                                                   | 2    |
| `utils/cookies/cookiesStore.ts`                                            | Export `getDefaultCookiesStoreState` (existující privátní `getDefaultInitState`)      | 2    |
| `utils/isFullPageRequest.ts`                                               | **Nový** (přejmenovaná utility)                                                       | 3    |
| `utils/getIsRedirectedFromSsr.ts`                                          | **Smazat**                                                                            | 3    |
| `utils/serverSide/initServerSideProps.ts`                                  | Přejmenovat import (Fáze 4) + rozdělit na 3 funkce (Fáze 6)                           | 4, 6 |
| `utils/parsing/getSlugFromServerSideUrl.ts`                                | Přejmenovat import                                                                    | 4    |
| `pages/stores/[storeSlug].tsx`                                             | Unwrap guard + paralelizace (Pattern A)                                               | 5, 6 |
| `pages/articles/[articleSlug].tsx`                                         | Unwrap guard + paralelizace (Pattern C)                                               | 5, 6 |
| `pages/blogArticles/[blogArticleSlug].tsx`                                 | Unwrap guard + paralelizace (Pattern C2)                                              | 5, 6 |
| `pages/blogCategories/[blogCategorySlug].tsx`                              | Unwrap guard + proměnná + paralelizace (Pattern D)                                    | 5, 6 |
| `pages/categories/[categorySlug].tsx`                                      | Unwrap guard (2× error check) + paralelizace (Pattern B1, sekvenční category adverts) | 5, 6 |
| `pages/brands/[brandSlug].tsx`                                             | Unwrap guard (2× error check) + paralelizace (Pattern B2)                             | 5, 6 |
| `pages/flags/[flagSlug].tsx`                                               | Unwrap guard (2× error check) + paralelizace (Pattern B2)                             | 5, 6 |
| `pages/products/[productSlug].tsx`                                         | Paralelizace (Pattern E, guard neexistuje)                                            | 6    |
| `vitest/utils/serverSide/prefetchLayoutQueries.test.ts`                    | **Nový** test                                                                         | 6    |
| `vitest/utils/serverSide/buildServerSideProps.test.ts`                     | **Nový** test                                                                         | 6    |
| `docs/storefront/error-handling.md`                                        | Aktualizovat příklad                                                                  | 7    |

### Stránky, které ZŮSTANOU na `initServerSideProps` wrapperu (~35 stránek)

Všechny page soubory, které nepoužívají friendly URL error handling — nepotřebují paralelizaci, protože nemají page-specific queries PŘED `initServerSideProps`:

- `pages/index.tsx`, `pages/cart.tsx`, `pages/search.tsx`, `pages/stores.tsx`
- `pages/login.tsx`, `pages/registration.tsx`, `pages/reset-password.tsx`, `pages/new-password.tsx`
- `pages/contact-form.tsx`, `pages/personal-data-export.tsx`, `pages/user-consent.tsx`
- `pages/customer/*.tsx` (orders, edit-profile, complaints, change-password, ...)
- `pages/order/*.tsx` (transport-and-payment, contact-information)
- `pages/order-confirmation.tsx`, `pages/order-detail/[urlHash].tsx`
- `pages/brands-overview.tsx`, `pages/product-comparison.tsx`, `pages/wishlist.tsx`
- `pages/social-login.tsx`, `pages/styleguide.tsx`, `pages/grapesjs-template.tsx`
- atd.

---

## Pořadí implementace

Fáze se implementují v pořadí 1 → 7. Každá fáze obsahuje příslušné testy. Bez zelených testů se nepokračuje na další fázi.

**Gate po každé fázi:**

- `docker compose exec storefront pnpm run test--no-watch` (testy)
- `docker compose exec storefront pnpm run typecheck` (TypeScript — 0 errors)
- `docker compose exec storefront pnpm run check--fix` (ESLint + Prettier — 0 warnings/errors)

### Fáze 1 → Fáze 2–5 → Fáze 6 → Fáze 7

1. **Fáze 1** — testy pro existující chování (před jakoukoliv změnou kódu)
2. **Fáze 2–5** — error handling, přejmenování, unwrap guardů (+ test getClientDomainConfig v Fázi 2)
3. **Fáze 6** — refaktor initServerSideProps (+ testy prefetchLayoutQueries, buildServerSideProps)
4. **Fáze 7** — dokumentace

### Web Vitals a SEO verifikace (po implementaci)

- Baseline měření PŘED nasazením změn (na `19.0` větvi) — Lighthouse audit na klíčových stránkách
- Měření PO nasazení na `tc-ssp-2260-ssr-redirect` — stejné stránky
- Porovnání: LCP, CLS, INP, TTFB
- SEO: ověřit HTTP status kódy (301 redirecty, 404, 200) přes curl

---

## Commit strategie

Dva commity:

1. `friendly URL error handling now runs unconditionally during both SSR and client-side navigation` (Fáze 1–5)
2. `refactor initServerSideProps into prefetchLayoutQueries + buildServerSideProps for parallel SSR fetching` (Fáze 6)

Fáze 7 (docs) se přidá do příslušného commitu.

---

## Kvalitativní požadavky

- **Web Vitals** — primární cíl je co nejlepší Core Web Vitals (LCP, CLS, INP). Měříme přes Chrome DevTools MCP (Lighthouse audit).
- **SEO** — nesmí se nic ztratit. Všechny redirecty (301), 404ky, kanonické URL a crawlabilita musí fungovat identicky nebo lépe.
- **Zero tolerance** — žádné ESLint warnings/errors, žádné TypeScript warnings/errors, všechny testy procházejí. Kód musí být 100% čistý.

---

## Verifikace

### Automatická (po každém kroku)

1. **Testy:** `docker compose exec storefront pnpm run test--no-watch`
2. **TypeScript:** `docker compose exec storefront pnpm run typecheck` — 0 errors
3. **Lint:** `docker compose exec storefront pnpm run check--fix` — 0 warnings/errors

### SEO verifikace

1. `curl -I https://domain/existujici-kategorie` → HTTP 200
2. `curl -I https://domain/neexistujici-slug` → HTTP 404
3. `curl -I https://domain/stary-slug-s-redirectem` → HTTP 301 + správná Location
4. `curl -I https://domain/kategorie?price_filter=...` (nepřihlášený) → redirect
5. Ověřit na všech 3 doménách

### Web Vitals (Chrome DevTools MCP — Lighthouse audit)

1. **Baseline na `19.0`:** Lighthouse audit na klíčových stránkách (kategorie, produkt, 404, homepage)
2. **Po implementaci na `tc-ssp-2260-ssr-redirect`:** Stejné stránky
3. **Porovnat:** LCP, CLS, INP, TTFB — nesmí se zhoršit, cíl je zlepšení TTFB díky paralelizaci

### Ruční test na všech 3 doménách

- Přímý přístup na existující kategorii → stránka se zobrazí
- Přímý přístup na neexistující slug → plná branded 404 stránka
- Client-side navigace na existující kategorii → stránka se zobrazí
- Client-side navigace na smazanou kategorii → plná branded 404 stránka (dříve rozbitá stránka)
- Client-side navigace na neexistující slug → plná branded 404 stránka (dříve MinimalErrorContent)
- Přímý přístup s price filtrem (nepřihlášený) → redirect
- Stránky s auth (customer/orders) → redirect na login pokud nepřihlášen
- Stránka s auth + špatnými rolemi → 403 forbidden

### TTFB check

- Porovnat response time před/po na kategorii s mnoha queries (DevTools Network → document request timing)
