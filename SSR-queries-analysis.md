# SSR Queries Analysis — Performance & Backend Optimization

> **Účel:** Přehled všech server-side GraphQL queries na storefrontu s měřením výkonu a doporučeními pro BE optimalizaci.
> **Kontext:** Všechny layout queries (NotificationBars, Navigation, Articles, Settings, Adverts, SeoPage, CurrentCustomerUser) běží paralelně přes `Promise.all` společně s page-specific queries v `prefetchLayoutQueries()`.

---

## Společné layout queries (na každé full-page stránce)

> **Poznámka k měření:** Měříme vždy druhý load (warm) — první load v dev má overhead on-demand kompilace, který v produkci neexistuje (stránky jsou předkompilované při buildu).

| Query                    | Před optimalizací | Po optimalizaci | Poznámka                              |
| ------------------------ | ----------------- | --------------- | ------------------------------------- |
| NotificationBarsQuery    | ~16ms             | ~10ms           | OK                                    |
| NavigationQuery          | ~17ms             | ~10ms           | OK                                    |
| ArticlesQuery            | ~17ms             | ~10ms           | OK (footer články)                    |
| SettingsQuery            | ~17ms             | ~10ms           | OK                                    |
| SeoPageQuery             | ~200ms            | ~249ms          | Pomalejší, konzistentně ~200-250ms    |
| CurrentCustomerUserQuery | ~222ms            | ~248ms          | Pomalejší, konzistentně ~200-250ms    |
| AdvertsQuery             | ~255ms            | ~255ms          | Pomalejší, zůstává v SSR (CLS riziko) |

---

## Stránky a jejich page-specific SSR queries

### 1. Homepage (`/`) — `pages/index.tsx`

| Query                     | Před optimalizací     | Po optimalizaci | Poznámka                            |
| ------------------------- | --------------------- | --------------- | ----------------------------------- |
| PromotedCategoriesQuery   | ~17ms                 | ~10ms           | OK                                  |
| SliderItemsQuery          | ~17ms                 | ~10ms           | OK                                  |
| BlogArticlesQuery         | ~16ms                 | ~10ms           | OK                                  |
| **PromotedProductsQuery** | **~404ms**            | **~282ms**      | **Bottleneck (2 roundtripy DB+ES)** |
| RecommendedProductsQuery  | podmíněně (LuigisBox) | —               |                                     |

**Celkový prefetch PŘED: ~405ms** | **PO: ~283ms** (úspora ~30%)

#### Zjištění: PromotedProductsQuery (~404ms)

**Backend flow:**

1. `TopProductFacade::getAll()` — Doctrine query na tabulku `products_top`, vrací `TopProduct` entity (eager load celých `Product` entit)
2. `ProductFacade::getSellableProductsByIds()` — druhý dotaz do **Elasticsearch** pro filtraci sellable produktů

**Problém:** 2 roundtripy (DB + ES), plus Doctrine loaduje celé Product entity jen kvůli ID.

**Doporučení pro BE:**

1. **Quick win:** Místo `TopProduct` entit vrátit jen product IDs z DB (jednoduchý SELECT bez eager load)
2. **Ideální:** Přidat `isPromoted` flag do ES indexu → jeden ES dotaz místo DB + ES
3. **Alternativa:** Redis cache na výsledek, invalidace při změně promoted products

---

### 2. Produktový detail (`/products/[productSlug]`) — `pages/products/[productSlug].tsx`

| Query                    | Paralelizace                     | Měření                  | Poznámka                                      |
| ------------------------ | -------------------------------- | ----------------------- | --------------------------------------------- |
| **ProductDetailQuery**   | `Promise.all` s layout           | **~288ms**              | **Bottleneck — pomalejší než layout**         |
| RecommendedProductsQuery | **SEKVENČNÍ** (po ProductDetail) | — (LuigisBox neaktivní) | Potřebuje product UUID z předchozího výsledku |

**Celkový TTFB: ~288ms** (= ProductDetailQuery, layout ~166ms skončí dřív)

**FE pattern:** ProductDetail + layout paralelně → pak sekvenčně RecommendedProducts (podmíněně, jen LuigisBox).
**FE optimalizace:** RecommendedProducts by šlo přesunout na client-side — není kritické pro SEO a blokuje TTFB.
**BE doporučení:** ProductDetailQuery (~288ms) — prozkoumat resolver, proč je tak pomalý.

---

### 3. Kategorie (`/categories/[categorySlug]`) — `pages/categories/[categorySlug].tsx`

| Query                                   | Paralelizace           | Před optimalizací | Po optimalizaci    | Poznámka                     |
| --------------------------------------- | ---------------------- | ----------------- | ------------------ | ---------------------------- |
| CategoryDetailQuery                     | `Promise.all` s layout | ~248ms            | ~318ms             | Bottleneck                   |
| CategoryProductsQuery                   | `Promise.all` s layout | ~193ms            | ~237ms             |                              |
| ~~AdvertsQuery (productListSecondRow)~~ | ~~**SEKVENČNÍ**~~      | ~~TBD~~           | **odebrána z SSR** | **Přesunuta na client-side** |

**Celkový TTFB PŘED: ~248ms + AdvertsQuery(sekvenční) = ~400ms+** | **PO: ~318ms** (úspora ~20%+)

**FE pattern (po optimalizaci):** CategoryDetail + CategoryProducts + layout vše paralelně, bez sekvenční fáze.
**BE doporučení:** CategoryDetailQuery (~318ms) — prozkoumat resolver.

---

### 4. Brand (`/brands/[brandSlug]`) — `pages/brands/[brandSlug].tsx`

| Query              | Paralelizace           | Měření | Poznámka |
| ------------------ | ---------------------- | ------ | -------- |
| BrandDetailQuery   | `Promise.all` s layout | ~246ms |          |
| BrandProductsQuery | `Promise.all` s layout | ~217ms |          |

**Celkový TTFB: ~304ms** (= AdvertsQuery z layoutu je bottleneck)
**FE pattern:** Vše paralelně — OK.

---

### 5. Flag (`/flags/[flagSlug]`) — `pages/flags/[flagSlug].tsx`

| Query             | Paralelizace           | Měření | Poznámka   |
| ----------------- | ---------------------- | ------ | ---------- |
| FlagDetailQuery   | `Promise.all` s layout | ~171ms | Bottleneck |
| FlagProductsQuery | `Promise.all` s layout | ~167ms |            |

**Celkový TTFB: ~171ms** (= FlagDetailQuery)
**FE pattern:** Vše paralelně — OK.

---

### 6. Článek (`/articles/[articleSlug]`) — `pages/articles/[articleSlug].tsx`

| Query                  | Paralelizace                     | Měření | Poznámka                       |
| ---------------------- | -------------------------------- | ------ | ------------------------------ |
| ArticleDetailQuery     | `Promise.all` s layout           | ~190ms |                                |
| ProductsByCatnumsQuery | **SEKVENČNÍ** (po ArticleDetail) | ~172ms | Parsuje catnums z textu článku |

**Celkový TTFB: ~250ms (layout) + 172ms (sekvenční) = ~422ms** pro články s catnums
**FE pattern:** ArticleDetail + layout paralelně → pak sekvenčně ProductsByCatnums (jen pokud článek obsahuje catnums).
**Poznámka:** Sekvenční volání je zde nevyhnutelné — potřebujeme text článku pro parsování catnums.

---

### 7. Blog článek (`/blogArticles/[blogArticleSlug]`) — `pages/blogArticles/[blogArticleSlug].tsx`

| Query                  | Paralelizace                         | Měření | Poznámka                       |
| ---------------------- | ------------------------------------ | ------ | ------------------------------ |
| BlogArticleDetailQuery | `Promise.all` s layout               | ~247ms | Bottleneck paralelní fáze      |
| BlogCategoriesQuery    | `Promise.all` s layout               | ~23ms  | OK                             |
| ProductsByCatnumsQuery | **SEKVENČNÍ** (po BlogArticleDetail) | ~121ms | Parsuje catnums z textu článku |

**Celkový TTFB: ~247ms (BlogArticleDetail) + 121ms (sekvenční) = ~368ms** pro články s catnums
**FE pattern:** BlogArticleDetail + BlogCategories + layout paralelně → pak sekvenčně ProductsByCatnums.
**Poznámka:** Sekvenční volání nevyhnutelné (stejný důvod jako článek).

---

### 8. Blog kategorie (`/blogCategories/[blogCategorySlug]`) — `pages/blogCategories/[blogCategorySlug].tsx`

| Query                     | Paralelizace                    | Měření | Poznámka                     |
| ------------------------- | ------------------------------- | ------ | ---------------------------- |
| BlogCategoryQuery         | `Promise.all` s layout          | ~236ms | Bottleneck paralelní fáze    |
| BlogCategoriesQuery       | `Promise.all` s layout          | ~20ms  | OK                           |
| BlogCategoryArticlesQuery | **SEKVENČNÍ** (po BlogCategory) | ~130ms | Potřebuje `blogCategoryUuid` |

**Celkový TTFB: ~236ms (BlogCategoryQuery) + 130ms (sekvenční) = ~366ms**
**FE pattern:** BlogCategory + BlogCategories + layout paralelně → pak sekvenčně BlogCategoryArticles.
**⚠️ FE optimalizace:** Pokud by BE uměl přijmout `blogCategorySlug` místo `uuid`, šlo by vše paralelizovat → TTFB by byl ~236ms místo ~366ms.

---

### 9. Store detail (`/stores/[storeSlug]`) — `pages/stores/[storeSlug].tsx`

| Query            | Paralelizace           | Měření | Poznámka   |
| ---------------- | ---------------------- | ------ | ---------- |
| StoreDetailQuery | `Promise.all` s layout | ~243ms | Bottleneck |

**Celkový TTFB: ~243ms** (= StoreDetailQuery)
**FE pattern:** Vše paralelně — OK.

---

### 10. Stores listing (`/stores`) — `pages/stores.tsx`

| Query           | Paralelizace           | Měření     | Poznámka       |
| --------------- | ---------------------- | ---------- | -------------- |
| **StoresQuery** | `Promise.all` s layout | **~407ms** | **Bottleneck** |

**Celkový TTFB: ~415ms** (= StoresQuery)
**FE pattern:** Vše paralelně — OK.
**BE doporučení:** StoresQuery (~407ms) — prozkoumat resolver, proč je tak pomalý.

---

### 11. Brands overview (`/brands-overview`) — `pages/brands-overview.tsx`

| Query           | Paralelizace           | Měření     | Poznámka       |
| --------------- | ---------------------- | ---------- | -------------- |
| **BrandsQuery** | `Promise.all` s layout | **~307ms** | **Bottleneck** |

**Celkový TTFB: ~309ms** (= BrandsQuery)
**FE pattern:** Vše paralelně — OK.
**BE doporučení:** BrandsQuery (~307ms) — prozkoumat resolver.

---

### 12. Search (`/search`) — `pages/search.tsx`

Žádné page-specific queries, jen layout.

**Celkový TTFB: ~244ms** (= AdvertsQuery z layoutu)

---

### 13. Objednávkový flow

#### `/order/contact-information`

| Query                      | Měření | Poznámka |
| -------------------------- | ------ | -------- |
| CountriesQuery             | TODO   |          |
| AdvertsQuery (cartPreview) | TODO   |          |

#### `/order/transport-and-payment`

| Query                      | Měření | Poznámka |
| -------------------------- | ------ | -------- |
| AdvertsQuery (cartPreview) | TODO   |          |

#### `/order-confirmation`

| Query                     | Měření | Poznámka |
| ------------------------- | ------ | -------- |
| OrderSentPageContentQuery | TODO   |          |

---

### 14. Customer sekce

#### `/customer/orders`

| Query       | Měření | Poznámka |
| ----------- | ------ | -------- |
| OrdersQuery | TODO   |          |

#### `/customer/order-detail`

| Query                       | Měření    | Poznámka |
| --------------------------- | --------- | -------- |
| OrderDetailQuery            | TODO      |          |
| OrderAvailablePaymentsQuery | podmíněně |          |

#### `/customer/complaints`

| Query           | Měření | Poznámka |
| --------------- | ------ | -------- |
| ComplaintsQuery | TODO   |          |

#### `/customer/complaint-detail`

| Query          | Měření | Poznámka |
| -------------- | ------ | -------- |
| ComplaintQuery | TODO   |          |

#### `/customer/new-complaint`

| Query                    | Měření | Poznámka |
| ------------------------ | ------ | -------- |
| OrderedItemsQuery        | TODO   |          |
| ComplaintResolutionQuery | TODO   |          |

---

## Kritické zjištění: graphcache na serveru způsobuje kolize při paralelních queries

### Problém

`@urql/exchange-graphcache` (normalizovaný cache) byl zapnutý i na serveru (SSR). Při paralelním spuštění layout queries a page-specific queries docházelo ke **kolizi normalizovaných entit**, což způsobovalo, že detail query vracela prázdná data (`{}`).

**Konkrétní příklad:** Při paralelním běhu `CategoryDetailQuery` a `NavigationQuery` (layout):

1. Obě queries vrací `Category` entity (NavigationQuery vrací kategorie v navigačním menu)
2. Graphcache normalizuje entity podle klíče `Category:<uuid>`
3. Pokud `NavigationQuery` dorazí dřív, zapíše `Category` s omezeným počtem polí (`uuid`, `name`, `slug`, `mainImage`)
4. `CategoryDetailQuery` pak z cache čte neúplná data → vrací `null` → stránka zobrazí 404

**Reprodukce:** Na stránce kategorie spustit `CategoryDetailQuery` + `prefetchLayoutQueries()` v `Promise.all`. Problém se projevil pouze při hard refresh (Cmd+Shift+R), ne při client-side navigaci.

**Potvrzení:**

- Po oddělení queries do sekvenčního běhu (nejdřív category, pak layout) problém zmizel
- Po vypnutí graphcache na serveru problém zmizel i při paralelním běhu
- Problém je reprodukovatelný pro jakoukoliv entitu, která se vyskytuje jak v navigaci, tak v detail query (aktuálně `Category`, potenciálně jakýkoliv typ přidaný do navigačního menu)

### Proč graphcache na serveru nepotřebujeme

- Na serveru se pro **každý request vytvoří nový urql client** — cache je vždy prázdná, naplní se a hned se zahodí
- **Žádný benefit cachování** — data se nepřenáší mezi requesty, každý SSR request je izolovaný
- **Redis cache** ve fetcheru (`fetcher.ts`) už řeší server-side cachování na úrovni HTTP requestů pomocí `@redisCache` direktivy — to je efektivnější vrstva
- **Graphcache funkce** (normalizace, optimistic updates, automatická invalidace po mutacích) dávají smysl **pouze na klientovi**, kde uživatel interaguje se stránkou
- **Na serveru graphcache aktivně škodí** — normalizuje entity a při paralelních queries způsobuje kolize

### Co říká urql dokumentace

Urql SSR dokumentace (https://github.com/urql-graphql/urql/blob/main/docs/advanced/server-side-rendering.md) ve všech SSR příkladech používá **základní `cacheExchange`** z urql core (jednoduchý document cache), **nikoliv** `@urql/exchange-graphcache` (normalizovaný cache). Dokumentace graphcache na serveru explicitně nezakazuje, ale v žádném SSR příkladu ho nepoužívá.

Důležité: `cacheExchange` (urql core) ≠ `cacheExchange` z `@urql/exchange-graphcache`. Jsou to dva různé moduly. Náš projekt používal ten normalizovaný (graphcache), který pro SSR není určený.

### Řešení

Graphcache se na serveru přeskočí — podmíněně se přidá do exchange pipeline jen na klientovi:

**Dotčené soubory:**

- `project-base/storefront/urql/exchanges.ts`

**Změna:**

```typescript
// PŘED — graphcache běží i na serveru
export const getUrqlExchanges = (...): ClientOptions['exchanges'] => [
    devtoolsExchange,
    dedupExchange,
    cache,  // ← @urql/exchange-graphcache vždy
    ...
];

// PO — graphcache jen na klientovi
import { isClient } from 'utils/isClient';

export const getUrqlExchanges = (...): ClientOptions['exchanges'] => [
    devtoolsExchange,
    dedupExchange,
    ...(isClient ? [cache] : []),  // ← graphcache jen na klientovi
    ...
];
```

### Dopad

- **Umožňuje bezpečnou paralelizaci** všech SSR queries (layout + page-specific v `Promise.all`)
- **Odstraňuje riziko budoucích kolizí** — jakákoliv entita přidaná do navigace (produkty, brandy...) by bez tohoto fixu mohla rozbít odpovídající detail stránku
- **Žádný negativní dopad** — na klientovi se nic nemění, server graphcache nikdy efektivně nevyužíval

---

## Poznámky k architektuře

### Jak funguje SSR prefetch

- `prefetchLayoutQueries()` v `initServerSideProps.ts` spouští **všechny queries paralelně** přes `Promise.all`
- Layout queries se volají jen při **full page load** (ne při client-side navigaci)
- Některé stránky (slug stránky) dělají queries **sekvenčně** — nejdřív detail query, pak na základě výsledku další queries

### Sekvenční query pattern (blokuje TTFB)

Některé stránky nemůžou spustit všechny queries paralelně, protože potřebují data z předchozího výsledku:

| Stránka                  | Sekvenční query           | Důvod                        | Řešitelné na FE?                                         |
| ------------------------ | ------------------------- | ---------------------------- | -------------------------------------------------------- |
| `/categories/[slug]`     | AdvertsQuery              | potřebuje `categoryUuid`     | **ANO** — přesunout na client-side nebo BE přijmout slug |
| `/products/[slug]`       | RecommendedProductsQuery  | potřebuje product UUID       | **ANO** — přesunout na client-side                       |
| `/articles/[slug]`       | ProductsByCatnumsQuery    | parsuje catnums z textu      | NE — závisí na obsahu                                    |
| `/blogArticles/[slug]`   | ProductsByCatnumsQuery    | parsuje catnums z textu      | NE — závisí na obsahu                                    |
| `/blogCategories/[slug]` | BlogCategoryArticlesQuery | potřebuje `blogCategoryUuid` | **ANO** — BE přijmout slug místo UUID                    |

---

## FE optimalizace (můžeme udělat sami)

### 1. Kategorie — přesun AdvertsQuery na client-side

**Problém:**
Na stránce detailu kategorie se `AdvertsQuery` pro pozici `productListSecondRow` volá **sekvenčně** až po `CategoryDetailQuery`, protože potřebuje `categoryUuid` z odpovědi. Tím blokuje TTFB o celou dobu trvání AdvertsQuery.

**Proč to můžeme přesunout:**
Reklama v `productListSecondRow` není kritická pro SEO — vyhledávače nepotřebují vidět reklamu v úvodním HTML. Uživatel ji uvidí po client-side načtení s minimálním zpožděním.

**Dotčené soubory:**

- `project-base/storefront/pages/categories/[categorySlug].tsx` — odebrat sekvenční volání
- Komponenta zobrazující adverts v kategorii — přidat client-side fetch

**Aktuální stav (PŘED):**

```typescript
// pages/categories/[categorySlug].tsx — getServerSideProps
// Fáze 1: paralelně
const [categoryDetailResponse, categoryProductsResponse, layoutResult] = await Promise.all([
    categoryDetailResponsePromise,
    categoryProductsResponsePromise,
    prefetchLayoutQueries({ client, context, domainConfig }),
]);

// ... error handling ...

// Fáze 2: SEKVENČNÍ — čeká na categoryUuid z předchozího výsledku
const categoryUuid = categoryDetailResponse.data?.category?.uuid || null;
await client!
    .query(AdvertsQueryDocument, {
        positionNames: ['productListSecondRow'],
        categoryUuid,
    })
    .toPromise();
```

**Cílový stav (PO):**

```typescript
// pages/categories/[categorySlug].tsx — getServerSideProps
// Fáze 1: paralelně (BEZ sekvenční fáze 2)
const [categoryDetailResponse, categoryProductsResponse, layoutResult] = await Promise.all([
    categoryDetailResponsePromise,
    categoryProductsResponsePromise,
    prefetchLayoutQueries({ client, context, domainConfig }),
]);

// ... error handling ...

// AdvertsQuery pro productListSecondRow ODEBRÁNO z SSR
// → načítá se client-side v komponentě přes useAdvertsQuery hook
```

**Úspora:** Celý čas AdvertsQuery (TBD — naměřit) odstraněn z TTFB kategorie.

---

### 2. Product detail — přesun RecommendedProductsQuery na client-side

**Problém:**
Na stránce produktového detailu se `RecommendedProductsQuery` volá **sekvenčně** po `ProductDetailQuery`, protože potřebuje `product.uuid` z odpovědi. Volá se jen podmíněně pokud je aktivní LuigisBox.

**Proč to můžeme přesunout:**
Doporučené produkty nejsou SEO-critical — zobrazují se typicky pod hlavním obsahem produktu. Uživatel je uvidí po client-side načtení.

**Dotčené soubory:**

- `project-base/storefront/pages/products/[productSlug].tsx` — odebrat sekvenční volání
- Komponenta zobrazující doporučené produkty — přidat client-side fetch

**Aktuální stav (PŘED):**

```typescript
// pages/products/[productSlug].tsx — getServerSideProps
// Fáze 1: paralelně
const [productResponse, layoutResult] = await Promise.all([
    productPromise,
    prefetchLayoutQueries({ client, context, domainConfig }),
]);

// ... error handling, redirect logika ...

// Fáze 2: SEKVENČNÍ — čeká na product UUID z předchozího výsledku
const productData = productResponse.data?.product;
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
```

**Cílový stav (PO):**

```typescript
// pages/products/[productSlug].tsx — getServerSideProps
// Fáze 1: paralelně (BEZ sekvenční fáze 2)
const [productResponse, layoutResult] = await Promise.all([
    productPromise,
    prefetchLayoutQueries({ client, context, domainConfig }),
]);

// ... error handling, redirect logika ...

// RecommendedProductsQuery ODEBRÁNO z SSR
// → načítá se client-side v komponentě
```

**Úspora:** Celý čas RecommendedProductsQuery (TBD — naměřit) odstraněn z TTFB produktového detailu. Platí jen pro projekty s aktivním LuigisBox.

---

### 3. Blog kategorie — potřeba BE změny pro paralelizaci

**Problém:**
Na stránce blog kategorie se `BlogCategoryArticlesQuery` volá **sekvenčně** po `BlogCategoryQuery`, protože potřebuje `blogCategoryUuid` z odpovědi.

**Proč to nelze vyřešit jen na FE:**
Seznam článků v kategorii je hlavní obsah stránky — musí být v SSR pro SEO. Přesun na client-side není vhodný.

**Řešení:**
BE by měl přijmout `blogCategorySlug` jako alternativu k `uuid` v `BlogCategoryArticlesQuery`. Tím bychom mohli na FE spustit oba requesty paralelně.

**Dotčené soubory:**

- BE: resolver pro `BlogCategoryArticlesQuery` — přidat podporu pro slug
- `project-base/storefront/pages/blogCategories/[blogCategorySlug].tsx` — paralelizovat queries

**Aktuální stav (PŘED):**

```typescript
// pages/blogCategories/[blogCategorySlug].tsx — getServerSideProps
// Fáze 1: paralelně
const [blogCategoryResponse, layoutResult] = await Promise.all([
    blogCategoryPromise,
    prefetchLayoutQueries({ client, context, domainConfig, prefetchedQueries: [{ query: BlogCategoriesDocument }] }),
]);

// ... error handling ...

// Fáze 2: SEKVENČNÍ — čeká na blogCategoryUuid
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
```

**Cílový stav (PO — vyžaduje BE změnu):**

```typescript
// pages/blogCategories/[blogCategorySlug].tsx — getServerSideProps
// Vše paralelně díky použití slug místo uuid
const blogCategoryArticlesPromise = client!
    .query(BlogCategoryArticlesDocument, {
        urlSlug, // NOVÉ — slug místo uuid
        endCursor: getEndCursor(page),
        pageSize: DEFAULT_PAGE_SIZE,
    })
    .toPromise();

const [blogCategoryResponse, blogCategoryArticlesResponse, layoutResult] = await Promise.all([
    blogCategoryPromise,
    blogCategoryArticlesPromise,
    prefetchLayoutQueries({ client, context, domainConfig, prefetchedQueries: [{ query: BlogCategoriesDocument }] }),
]);
```

**Úspora:** Celý čas BlogCategoryArticlesQuery (TBD — naměřit) odstraněn z TTFB blog kategorie.

---

## BE doporučení (pro BE deva)

> **Kontext:** Všechny SSR queries běží paralelně (layout + page-specific). TTFB stránky = nejpomalejší query. Pokud BE sníží pomalé queries z ~200-400ms na ~50-100ms, TTFB většiny stránek může klesnout **pod 100ms**.

### Priorita 1 — Layout queries (ovlivňují KAŽDOU stránku)

Tyto queries běží na **každém full page loadu** a jsou bottleneck na většině stránek (~200-255ms). Snížení na ~50ms by zrychlilo TTFB **všech stránek** o ~150-200ms.

1. **CurrentCustomerUserQuery (~200-250ms)**
    - Volá se na každém full page load
    - Návrhy: Redis cache na session data, optimalizace DB dotazu na customer user, lazy loading nepotřebných relací

2. **SeoPageQuery (~200-250ms)**
    - Vyhledává SEO stránku podle URL slugu
    - Návrhy: přidat DB index na slug, Redis cache (SEO data se mění zřídka), případně Elasticsearch

3. **AdvertsQuery (~200-255ms)**
    - Zůstává v SSR kvůli CLS riziku (header/footer pozice jsou above-the-fold, komponenta nemá skeleton). Pouze `productListSecondRow` na kategorii přesunuta na client-side
    - Návrhy: Redis cache s invalidací při změně reklam v admin (reklamy se mění zřídka), optimalizace DB dotazu

### Priorita 2 — Pomalé page-specific queries

4. **PromotedProductsQuery (~404ms)** — homepage bottleneck
    - **Zjištěný problém:** 2 roundtripy — `TopProductFacade::getAll()` (Doctrine query na `products_top` + eager load celých Product entit) → `ProductFacade::getSellableProductsByIds()` (Elasticsearch)
    - Návrhy:
        - **Quick win:** Vrátit jen product IDs z DB bez eager load celých entit (jednoduchý SELECT)
        - **Ideální:** Přidat `isPromoted` flag + `promotedPosition` do ES indexu → jeden ES dotaz místo DB + ES
        - **Alternativa:** Redis cache na výsledek, invalidace při změně promoted products v admin

5. **StoresQuery (~407ms)** — stores listing bottleneck
    - Návrhy: Redis cache (pobočky se mění zřídka), optimalizace DB dotazu, lazy loading relací (opening hours, images)

6. **BrandsQuery (~307ms)** — brands overview bottleneck
    - Návrhy: Redis cache, Elasticsearch (pokud nejsou v ES)

7. **ProductDetailQuery (~288ms)** — product detail
    - Návrhy: optimalizace resolver (lazy loading nepotřebných relací pro SSR), Elasticsearch pro základní data

8. **CategoryDetailQuery (~318ms)** — category detail
    - Návrhy: optimalizace resolver, Redis cache na kategorie (mění se zřídka)

9. **BlogArticleDetailQuery (~247ms)** — blog article detail
    - Návrhy: Redis cache, optimalizace DB dotazu

10. **BlogCategoryQuery (~236ms)** — blog category detail
    - Návrhy: Redis cache

11. **BrandDetailQuery (~246ms)** — brand detail
    - Návrhy: Redis cache, Elasticsearch

12. **StoreDetailQuery (~243ms)** — store detail
    - Návrhy: Redis cache

### Priorita 3 — API design pro paralelizaci

13. **BlogCategoryArticlesQuery** — přijmout `blogCategorySlug` jako alternativu k `uuid`
    - Aktuálně FE musí nejdřív fetchnout BlogCategory (kvůli UUID), pak sekvenčně BlogCategoryArticles
    - Pokud by BE přijal slug → FE může spustit oba requesty paralelně → úspora ~130ms na TTFB blog kategorie

### Očekávaný dopad BE optimalizací

| Stránka            | TTFB aktuálně | Cíl po BE optimalizaci | Bottleneck k řešení                   |
| ------------------ | ------------- | ---------------------- | ------------------------------------- |
| Homepage           | ~405ms        | **~100ms**             | PromotedProductsQuery (404ms → 100ms) |
| Stores listing     | ~415ms        | **~100ms**             | StoresQuery (407ms → 100ms)           |
| Článek (s catnums) | ~422ms        | **~150ms**             | Layout + ProductsByCatnums sekvenční  |
| Blog kategorie     | ~366ms        | **~80ms**              | BlogCategoryQuery + sekvenční fáze    |
| Kategorie          | ~318ms        | **~80ms**              | CategoryDetailQuery (318ms → 50ms)    |
| Brands overview    | ~309ms        | **~80ms**              | BrandsQuery (307ms → 80ms)            |
| Brand              | ~304ms        | **~80ms**              | BrandDetailQuery (246ms → 50ms)       |
| Produktový detail  | ~288ms        | **~80ms**              | ProductDetailQuery (288ms → 80ms)     |
| Store detail       | ~243ms        | **~50ms**              | StoreDetailQuery (243ms → 50ms)       |
| Search             | ~244ms        | **~50ms**              | Layout queries (250ms → 50ms)         |
| Flag               | ~171ms        | **~50ms**              | FlagDetailQuery (171ms → 50ms)        |

---

## Provedené optimalizace

### 1. Vypnutí graphcache na serveru

Viz sekce "Kritické zjištění" výše. Umožnilo bezpečnou paralelizaci všech SSR queries.

### 2. Přesun AdvertsQuery `productListSecondRow` na client-side (kategorie)

Na stránce kategorie se `AdvertsQuery` pro pozici `productListSecondRow` volala **sekvenčně** po `CategoryDetailQuery` (potřebovala `categoryUuid`). Tato reklama se zobrazuje mezi prvním a druhým řádkem produktů — není above-the-fold, není SEO-critical.

**Důvod proč jen tato pozice:** Header/footer adverts zůstávají v SSR, protože jsou above-the-fold a jejich client-side načítání by způsobovalo **CLS (Cumulative Layout Shift)** — obsah by se posunul, když se reklama doloaduje. Komponenta `Adverts` nemá skeleton/placeholder — pokud nemá data, vrací `null`.

**Dotčené soubory:**

- `project-base/storefront/pages/categories/[categorySlug].tsx` — odebrána sekvenční AdvertsQuery (pozice `productListSecondRow`)

**Co zůstává v SSR:**

- Layout adverts (`header`, `footer`) — v `initServerSideProps.ts`, běží paralelně s ostatními layout queries
- Cart adverts (`cartPreview`) — v `contact-information.tsx` a `transport-and-payment.tsx`, běží paralelně

**Dopad na kategorii:** Odebrání sekvenční fáze zrychluje TTFB kategorie o celý čas AdvertsQuery (~200-250ms). Reklama `productListSecondRow` se načte client-side přes existující `useAdvertsQuery` hook.

### 3. Fix hydration erroru na článku `/for-press`

**Problém:** `ArticleDataFixture.php` obalovala celý text článku do `<div class="gjs-text-ckeditor">`, čímž vnořila produktový slider (`gjs-products`) dovnitř text bloku. Prohlížeč při parsování normalizoval DOM jinak než React očekával → hydration mismatch.

**Root cause:** Řádek v `createArticleFromArray`:

```php
// PŘED — obalí vše do jednoho wrapperu (špatně pro články s produkty)
$articleData->text = '<div class="gjs-text-ckeditor">' . $data[self::ATTRIBUTE_TEXT_KEY] . '</div>';

// PO — text se nebalí, zůstává jak ho vygeneruje GrapesJS editor
$articleData->text = $data[self::ATTRIBUTE_TEXT_KEY];
```

**Dotčené soubory:**

- `project-base/app/src/DataFixtures/Demo/ArticleDataFixture.php`

---

## Shrnutí TTFB po stránkách

### Po optimalizaci

Hlavní zlepšení přichází z:

1. **Vypnutí graphcache na serveru** — umožnilo paralelizaci page queries s layout queries
2. **Odebrání sekvenční AdvertsQuery na kategorii** — eliminace sekvenční fáze

| Stránka                 | TTFB před | TTFB po    | Bottleneck                               |
| ----------------------- | --------- | ---------- | ---------------------------------------- |
| Kategorie               | ~400ms+   | **~318ms** | CategoryDetailQuery (bez sekvenční fáze) |
| Homepage                | ~405ms    | ~405ms     | PromotedProductsQuery                    |
| Článek (s catnums)      | ~422ms    | ~422ms     | Layout + ProductsByCatnums               |
| Stores listing          | ~415ms    | ~415ms     | StoresQuery                              |
| Blog článek (s catnums) | ~368ms    | ~368ms     | BlogArticleDetail + ProductsByCatnums    |
| Blog kategorie          | ~366ms    | ~366ms     | BlogCategoryQuery + BlogCategoryArticles |
| Brands overview         | ~309ms    | ~309ms     | BrandsQuery                              |
| Brand                   | ~304ms    | ~304ms     | BrandDetailQuery                         |
| Produktový detail       | ~288ms    | ~288ms     | ProductDetailQuery                       |
| Store detail            | ~243ms    | ~243ms     | StoreDetailQuery                         |
| Search                  | ~244ms    | ~244ms     | AdvertsQuery (layout)                    |
| Flag                    | ~171ms    | ~171ms     | FlagDetailQuery                          |

Hlavní přínos je na kategorii (odebrání sekvenční fáze) a systémová bezpečnost (graphcache fix umožňující budoucí paralelizaci bez rizika kolizí normalizovaných entit).
