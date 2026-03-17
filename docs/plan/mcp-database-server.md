# MCP Database Server Implementation Plan

## Overview

Implement a new reusable package that exposes a production MCP server over HTTPS for Shopsys projects. The server will allow superadministrators to connect their external AI agents to the project database through two MCP tools only: `getSchema()` and `executeQuery(sql)`.

The MCP server will not contain any built-in AI orchestration. Its responsibility is limited to authentication, schema introspection over an explicitly exposed schema, execution of validated read-only SQL through a dedicated read-only PostgreSQL user, and audit logging.

This plan targets the current official Symfony MCP integration model:

- install `symfony/mcp-bundle`
- configure the upstream bundle in `project-base/app/config/packages/mcp.yaml`
- expose the endpoint through `type: mcp` routing in `project-base/app/config/routes/mcp.yaml`
- use HTTP transport only in v1
- configure MCP HTTP session storage explicitly for production deployments

## Current State Analysis

- Shopsys already has a natural UI extension point for this feature in the existing superadmin section handled by `packages/framework/src/Controller/Admin/SuperadminController.php` and rendered in the side menu by `packages/framework/src/Model/AdminNavigation/SideMenuBuilder.php`.
- Global and per-domain settings are already supported through `packages/framework/src/Component/Setting/Setting.php`, but settings are not suitable for storing reusable secrets in plaintext.
- Shopsys already uses hashed secret storage for customer refresh token chains in `packages/framework/src/Model/Customer/User/CustomerUserRefreshTokenChainFacade.php`, which is the correct security precedent for MCP tokens.
- Shopsys already contains a Bearer-token authenticator pattern in `packages/frontend-api/src/Model/Token/TokenAuthenticator.php`.
- Shopsys package bundles typically prepend their own Doctrine migrations paths from the bundle extension, as shown in `packages/frontend-api/src/DependencyInjection/ShopsysFrontendApiExtension.php` and `packages/administration/src/DependencyInjection/ShopsysAdministrationExtension.php`.
- The repository does not currently contain an MCP server package, an MCP-specific firewall, or a dedicated read-only Doctrine connection.
- The repository does not currently contain a generic administrator API token subsystem that can be reused directly for this feature.
- Root monorepo autoload is hardcoded in the top-level `composer.json`, so adding new packages in this repository requires explicit PSR-4 wiring there as well.
- The current Doctrine DBAL config uses a single unnamed connection in `project-base/app/config/packages/doctrine.yaml`, so adding a dedicated MCP connection will require a small structural refactor to named connections.

## Desired End State

After implementation:

- A new package provides an MCP server for Shopsys projects over HTTPS.
- A superadministrator can generate, regenerate, and revoke one MCP token tied to their administrator account from a superadmin administration page.
- The raw token is shown only once on generation.
- Only a public token identifier and a hash of the token secret are stored.
- The MCP server authenticates incoming Bearer tokens with a dedicated firewall independent from the browser administration session.
- MCP HTTP transport session storage is configured explicitly and documented for production use.
- The server exposes only the schema that is explicitly marked as exposed in code or in tightening project configuration.
- Sensitive fields are deny-by-default and only become queryable when explicitly exposed.
- SQL is executed only through a dedicated read-only PostgreSQL user and only after server-side validation.
- Query execution is limited to a single read-only statement with a hard row limit and statement timeout.
- Every schema and query request is audit logged with administrator identity, token identity, SQL text, duration, and result metadata.

### Key Discoveries

- Superadmin-only admin pages are already a supported pattern in `packages/framework/src/Controller/Admin/SuperadminController.php`.
- Side menu extension should be done via menu events rather than by coupling a new package directly into framework menu construction. See `docs/administration/administration-menu.md`.
- The Superadmin submenu lives under the Settings menu in `packages/framework/src/Model/AdminNavigation/SideMenuBuilder.php`, so the MCP administration page should attach there through `ConfigureMenuEvent::SIDE_MENU_SETTINGS`.
- Domain-aware settings pages typically use the controller plus data factory plus facade pattern shown in `packages/framework/src/Controller/Admin/ContactFormSettingsController.php` and `packages/framework/src/Model/ContactForm/ContactFormSettingsFacade.php`.
- Secret persistence should follow the hashed-token approach used in `packages/framework/src/Model/Customer/User/CustomerUserRefreshTokenChainFacade.php`.
- Package bundle bootstrap should follow existing repo-local patterns from `packages/frontend-api` and `packages/administration`: bundle class, dependency injection extension, migrations-path prepend, and YAML service loading.
- Menu integration should follow the existing event-subscriber pattern used in `packages/administration/src/Component/Menu/CrudMenuSubscriber.php`.

## Resolved Design Constraints

Before implementation starts, the following constraints are fixed by this plan:

- MCP token values must contain a stable public identifier plus a secret portion so verification does not require scanning all stored hashes.
- The token format should be opaque but lookup-friendly, for example `<public_id>.<secret>`.
- v1 exposure scope is limited to Doctrine-mapped tables and scalar columns. Views or non-Doctrine structures are out of scope unless a separate explicit metadata mechanism is added later.
- SQL safety does not rely on keyword blacklists alone. Application validation is only one layer; the database connection must also enforce read-only behavior.
- Row limiting must be deterministic and semantics-safe for supported query shapes. If arbitrary SQL cannot be wrapped safely, the validator must require caller-supplied `LIMIT` or reject unsupported statements.
- Symfony MCP HTTP transport is not treated as a pure stateless pipe because the upstream transport uses its own session storage. Authentication still remains independent from the admin browser session.

## What We're NOT Doing

- No built-in LLM, prompt handling, or natural-language-to-SQL generation inside Shopsys.
- No support for non-superadmin administrators in v1.
- No role-based schema reduction by administrator permissions in v1.
- No domain-based restriction logic in v1. Superadmins may access the full exposed schema.
- No `stdio` transport in v1.
- No token expiration in v1. Tokens remain valid until regenerated or revoked.
- No support for multiple active MCP tokens per administrator in v1.
- No write operations, data modifications, or administrative SQL commands.
- No expose-by-default schema mode.
- No support for arbitrary SQL views unless a separate explicit metadata source is added later.

## Implementation Approach

Build two packages:

- `shopsys/mcp-attributes`, a minimal package that contains only shared MCP exposure attributes and related lightweight value objects needed by other packages
- `shopsys/mcp`, with bundle namespace `Shopsys\McpBundle\` and bundle class `ShopsysMcpBundle`, that integrates `symfony/mcp-bundle` as the protocol server and provides Shopsys-specific authentication, schema exposure metadata consumption, query validation, read-only DB access, and superadmin administration UI

This split is required to keep dependency direction correct. `shopsys/mcp` depends on `shopsys/framework`, so MCP marker attributes that need to be used in `packages/framework` cannot live inside `shopsys/mcp`. The framework must instead depend only on the minimal attributes package.

Use repo-local package patterns as the structural reference:

- follow `packages/frontend-api` and `packages/administration` for `composer.json`, bundle class, dependency injection extension, and migrations registration
- follow existing admin menu event-subscriber patterns instead of editing core menu construction directly
- use Doctrine metadata plus explicit configuration for exposure discovery; do not assume Doctrine entities can be discovered via the same compiler-pass mechanics as tagged Symfony services

Do not introduce any internal AI orchestration, OpenAI clients, vector stores, or prompt execution concerns into this package. The MCP server is only a protocol and data-access boundary.

Security must use defense in depth:

1. Effective schema is deny-by-default and built from explicit exposure metadata.
2. The MCP endpoint uses a dedicated Bearer-token firewall independent from the browser administration session.
3. Tokens are stored hashed and regenerated atomically.
4. Tokens use a lookup-friendly opaque format so the database can find a single token row before verifying the hashed secret.
5. SQL is validated server-side before execution.
6. SQL is executed through a separate read-only PostgreSQL user with restricted grants to the exposed schema only, inside a read-only transaction or equivalent connection-level protection.
7. Query timeout and row count limits are enforced server-side even when the SQL omits them.
8. HTTP transport session storage required by Symfony MCP is configured explicitly and kept separate from administrator login state.
9. Full audit logging is enabled.

The v1 tool contract is intentionally small:

- `getSchema()`
  Returns the effective exposed schema only: tables, columns, data types, nullability, primary keys, and basic foreign-key relationships where available.
- `executeQuery(sql)`
  Accepts a single SQL string, validates it, executes it through the read-only connection, and returns normalized rows with metadata such as applied limit and duration.

## Commit Checkpoints

The phases below describe implementation areas. For day-to-day execution and atomic commits, use the following smaller checkpoints. Each checkpoint should be implemented, verified, and committed independently before moving to the next one.

## Progress Tracking

Update this section throughout implementation so any agent can resume safely after interruption or handoff.

### Current State

- Current checkpoint: `Checkpoint 2: Upstream MCP Bundle Integration And Route`
- Current status: `in progress`
- Last completed checkpoint: `Checkpoint 1: Package Skeleton And Monorepo Wiring`
- Last committed checkpoint: `Checkpoint 1: Package Skeleton And Monorepo Wiring`
- Awaiting user verification: `none`

### Status Values

Use only these values in the checkpoint table below:

- `not started`
- `in progress`
- `awaiting user verification`
- `verified`
- `committed`
- `blocked`

### Checkpoint Status Table

| Checkpoint | Status | Commit done | Notes |
| --- | --- | --- | --- |
| Checkpoint 1: Package Skeleton And Monorepo Wiring | `committed` | `yes` | Package skeletons added, monorepo autoload updated, and container warmup passed. |
| Checkpoint 2: Upstream MCP Bundle Integration And Route | `in progress` | `no` | WIP persisted after Symfony route wiring; external HTTP check still needs running service reload in dev. |
| Checkpoint 3: MCP Firewall And Authentication Skeleton | `not started` | `no` | |
| Checkpoint 4: Token Persistence And Migration | `not started` | `no` | |
| Checkpoint 5: Superadmin Token Management UI | `not started` | `no` | |
| Checkpoint 6: Read-Only DB Connection And Grant Generator | `not started` | `no` | |
| Checkpoint 7: Exposure Metadata Resolution | `not started` | `no` | |
| Checkpoint 8: `getSchema()` Tool | `not started` | `no` | |
| Checkpoint 9: SQL Validator | `not started` | `no` | |
| Checkpoint 10: Query Executor And `executeQuery(sql)` Tool | `not started` | `no` | |
| Checkpoint 11: Audit Logging And Rate Limiting | `not started` | `no` | |
| Checkpoint 12: Final Docs And End-To-End Tests | `not started` | `no` | |

### Commit Protocol

For every checkpoint, the implementation agent must follow this commit protocol:

1. implement only the scope of the current checkpoint
2. run the checkpoint verification gate
3. present the completed changes and verification results to the user
4. explicitly ask the user to verify the current state
5. wait for user confirmation before creating a commit

Rules:

- Do not commit immediately after local verification alone.
- Do not batch multiple checkpoints into one commit unless the user explicitly asks for it.
- If the user requests adjustments during verification, apply them within the same checkpoint and ask for verification again before committing.
- If verification cannot be completed locally, state that clearly and still wait for user direction before committing.
- After each status change, update the `Progress Tracking` section in this plan before continuing.

### Checkpoint 1: Package Skeleton And Monorepo Wiring

**Goal**:
- Create `packages/mcp-attributes` and `packages/mcp` with bundle skeletons and root `composer.json` PSR-4 wiring.

**Includes**:
- package `composer.json` files
- bundle classes and dependency injection extensions
- root autoload and autoload-dev updates
- empty service configuration
- package README placeholders

**Must Not Include**:
- firewall changes
- DB schema changes
- MCP tools

**Verification Gate**:
- Composer autoload resolves the new namespaces.
- Container compilation succeeds with the new bundles registered.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

### Checkpoint 2: Upstream MCP Bundle Integration And Route

**Goal**:
- Wire `symfony/mcp-bundle`, add `mcp:` configuration, and expose the MCP HTTP endpoint through `type: mcp` routing.

**Includes**:
- `project-base/app/config/packages/mcp.yaml`
- `project-base/app/config/routes/mcp.yaml`
- bundle registration
- explicit MCP HTTP session-storage configuration

**Must Not Include**:
- token persistence
- SQL execution

**Verification Gate**:
- `debug:router` shows the MCP endpoint.
- MCP endpoint is reachable in a development environment.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

### Checkpoint 3: MCP Firewall And Authentication Skeleton

**Goal**:
- Protect the MCP endpoint with a dedicated Bearer-token firewall and a minimal authenticator flow.

**Includes**:
- `security.yaml` firewall wiring
- `McpTokenAuthenticator` skeleton
- unauthorized response handling

**Must Not Include**:
- full token management UI
- query tools

**Verification Gate**:
- Unauthenticated MCP requests return 401 and do not redirect to admin login.
- Security config compiles cleanly.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

### Checkpoint 4: Token Persistence And Migration

**Goal**:
- Introduce the administrator MCP token entity, repository, facade, and migration.

**Includes**:
- token entity and related factory/data/facade classes
- token public-id plus hashed-secret model
- migration for persistence

**Must Not Include**:
- admin UI
- schema exposure
- SQL execution

**Verification Gate**:
- Migration generates and applies successfully.
- Unit or functional coverage proves lookup by public id plus secret verification works.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

### Checkpoint 5: Superadmin Token Management UI

**Goal**:
- Add the superadmin page for generating, regenerating, revoking, and displaying one-time tokens.

**Includes**:
- admin controller
- form classes
- Twig templates
- menu subscriber under `ConfigureMenuEvent::SIDE_MENU_SETTINGS`

**Must Not Include**:
- read-only DB connection
- MCP query tools

**Verification Gate**:
- Superadmin can generate and revoke a token.
- Non-superadmins cannot access the page.
- The raw token is shown only once.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

### Checkpoint 6: Read-Only DB Connection And Grant Generator

**Goal**:
- Add the dedicated MCP DBAL connection and SQL generation for readonly grants.

**Includes**:
- Doctrine named-connection refactor
- MCP connection env vars
- grant SQL generator and command
- deployment docs for readonly DB user setup

**Must Not Include**:
- `getSchema()`
- `executeQuery(sql)`

**Verification Gate**:
- Container compiles with both DBAL connections.
- Grant SQL generation is deterministic.
- Manual verification shows the MCP DB user cannot write.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

### Checkpoint 7: Exposure Metadata Resolution

**Goal**:
- Implement attribute-based exposure metadata plus configuration overrides and the effective schema resolver.

**Includes**:
- MCP exposure attributes
- Doctrine metadata scanning
- configured override merging
- effective schema resolver

**Must Not Include**:
- SQL execution

**Verification Gate**:
- Unit tests prove deny-by-default behavior.
- Unit tests prove override precedence.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

### Checkpoint 8: `getSchema()` Tool

**Goal**:
- Expose the resolved schema through the MCP tool interface.

**Includes**:
- `GetSchemaTool`
- output normalization for tables, columns, keys, and relationships

**Must Not Include**:
- `executeQuery(sql)`

**Verification Gate**:
- Functional tests show `getSchema()` returns only exposed fields.
- Hidden fields remain absent.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

### Checkpoint 9: SQL Validator

**Goal**:
- Implement conservative SQL validation for the supported query subset.

**Includes**:
- `SqlQueryValidator`
- validation result object
- unsupported-shape rejection
- exposed table/column checks

**Must Not Include**:
- actual DB execution path

**Verification Gate**:
- Unit tests cover accepted and rejected SQL examples.
- Data-modifying CTEs and stacked statements are rejected.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

### Checkpoint 10: Query Executor And `executeQuery(sql)` Tool

**Goal**:
- Execute validated SQL through the readonly connection with timeout and row-limit enforcement.

**Includes**:
- query executor
- read-only transaction or equivalent connection guard
- `ExecuteQueryTool`
- normalized result payload

**Must Not Include**:
- audit log polishing
- rollout docs

**Verification Gate**:
- Functional tests prove readonly execution path.
- Timeout and row-limit behavior are covered.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

### Checkpoint 11: Audit Logging And Rate Limiting

**Goal**:
- Add structured audit logging and production guardrails.

**Includes**:
- dedicated `mcp` Monolog channel
- audit logger
- request throttling or rate limiting
- related config wiring

**Must Not Include**:
- broad docs rewrite

**Verification Gate**:
- Logs are emitted for schema and query calls.
- Token secrets are absent from logs.
- Rate limiting behaves as configured.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

### Checkpoint 12: Final Docs And End-To-End Tests

**Goal**:
- Complete rollout documentation and final package-level verification.

**Includes**:
- package README finalization
- deployment docs
- MCP client example config
- end-to-end functional and manual verification updates

**Verification Gate**:
- Unit and functional test suites for the package pass.
- Manual production-like test covers token generation, `getSchema()`, and `executeQuery(sql)`.
- User reviews the current checkpoint result and explicitly confirms it is ready to commit.

## Phase 1: Package Foundation, Endpoint, And Authentication

### Overview

Create the new foundational packages, wire the MCP bundle into the application, and expose a production MCP server endpoint over HTTPS with authentication and transport session storage configured from the start.

### Changes Required

#### 1. Create the new package skeletons
**Files**:
- `packages/mcp-attributes/composer.json`
- `packages/mcp-attributes/src/Attribute/AsMcpQueryableEntity.php`
- `packages/mcp-attributes/src/Attribute/AsMcpQueryableField.php`
- `packages/mcp-attributes/src/Attribute/AsMcpSensitiveField.php`
- `packages/mcp-attributes/README.md`
- `packages/mcp/composer.json`
- `packages/mcp/src/ShopsysMcpBundle.php`
- `packages/mcp/src/DependencyInjection/ShopsysMcpExtension.php`
- `packages/mcp/src/Resources/config/services.yaml`
- `packages/mcp/README.md`
- top-level `composer.json`

**Changes**:
- Create a minimal attributes package, tentatively with namespace `Shopsys\McpAttributes\`, containing only reusable marker attributes and any tiny metadata DTOs that do not depend on framework or MCP server runtime code.
- Create the MCP runtime package with PSR-4 namespace `Shopsys\McpBundle\`.
- Make `shopsys/framework` depend on `shopsys/mcp-attributes` if framework entities are annotated directly.
- Make `shopsys/mcp` depend on both `shopsys/framework` and `shopsys/mcp-attributes`, plus `symfony/mcp-bundle`.
- Load MCP package services and configuration through a bundle extension.
- Add the new package namespaces to the root monorepo `composer.json` autoload and autoload-dev sections so the repository can actually load and test the new packages.
- Follow the bundle bootstrap and migrations-path prepend style already used by existing packages in this repository.

#### 2. Register the packages in the application
**Files**:
- `project-base/app/config/bundles.php`
- `project-base/app/config/packages/mcp.yaml`
- `project-base/app/config/packages/shopsys_mcp.yaml`
- `project-base/app/config/routes/mcp.yaml`
- `project-base/app/config/packages/security.yaml`

**Changes**:
- Register the new bundle in the project application.
- Configure the upstream `mcp:` section in `project-base/app/config/packages/mcp.yaml`.
- Configure the Shopsys-specific `shopsys_mcp:` section for row limit, timeout, exposure providers, and audit settings.
- Add MCP routing via `type: mcp` and configure the HTTP path there through upstream MCP config, for example `/mcp/database`.
- Add the dedicated MCP firewall here so the endpoint is protected from the first usable build.

#### 3. Integrate Symfony MCP server support
**Files**:
- `packages/mcp/src/Mcp/`
- `project-base/app/config/packages/mcp.yaml`
- `project-base/app/config/routes/mcp.yaml`

**Changes**:
- Wire the package around `symfony/mcp-bundle`.
- Expose MCP tools over HTTP transport only in v1.
- Configure MCP HTTP transport session storage explicitly according to upstream bundle capabilities.
- Keep MCP authentication and authorization separate from the browser-based administration firewall even though the transport itself uses MCP session storage.

#### 4. Add the dedicated MCP firewall and token authenticator
**Files**:
- `project-base/app/config/packages/security.yaml`
- `packages/mcp/src/Component/Security/McpTokenAuthenticator.php`

**Changes**:
- Add a dedicated firewall for the MCP endpoint path before the administration firewall can capture the request.
- Authenticate only `Authorization: Bearer ...` credentials.
- Return MCP-safe unauthorized responses and do not redirect to the administration login form.
- Reuse the existing local Bearer authenticator style from the frontend API where useful.

### Success Criteria

#### Automated Verification:
- [ ] Composer autoload and dependency resolution succeed for the new packages.
- [ ] The bundle is registered successfully in `project-base/app/config/bundles.php`.
- [ ] Container compilation succeeds: `docker compose exec php-fpm php project-base/app/bin/console cache:warmup`
- [ ] Routes contain the MCP endpoint: `docker compose exec php-fpm php project-base/app/bin/console debug:router | grep mcp`
- [ ] Security configuration compiles successfully with the new firewall.
- [ ] Code standards pass: `docker compose exec php-fpm php phing standards-fix`

#### Manual Verification:
- [ ] MCP endpoint is reachable over HTTPS in the target deployment environment.
- [ ] Unauthenticated requests are rejected and do not fall through to the administration login.
- [ ] MCP HTTP session storage works across repeated requests in the target environment.

---

## Phase 2: Administrator MCP Token Management UI And Persistence

### Overview

Add one MCP token per administrator with hashed persistence, lookup-friendly token format, and superadmin-only management UI.

### Changes Required

#### 1. Add MCP token persistence model
**Files**:
- `packages/mcp/src/Model/Administrator/McpToken/AdministratorMcpToken.php`
- `packages/mcp/src/Model/Administrator/McpToken/AdministratorMcpTokenData.php`
- `packages/mcp/src/Model/Administrator/McpToken/AdministratorMcpTokenDataFactory.php`
- `packages/mcp/src/Model/Administrator/McpToken/AdministratorMcpTokenFactory.php`
- `packages/mcp/src/Model/Administrator/McpToken/AdministratorMcpTokenRepository.php`
- `packages/mcp/src/Model/Administrator/McpToken/AdministratorMcpTokenFacade.php`
- `packages/mcp/src/Migrations/Version*.php`

**Changes**:
- Introduce a new entity tied to `Administrator`.
- Store a public token identifier plus a hash of the secret portion, along with metadata such as creation time, last usage time, revoked/replaced time, and optional token label if added later.
- Enforce one active token per administrator in the facade and database constraints.
- Follow package entity rules: keep entity/data objects extendable and without typed properties where required by package conventions.

#### 2. Add token generation and verification services
**Files**:
- `packages/mcp/src/Component/Security/McpTokenGenerator.php`
- `packages/mcp/src/Component/Security/McpTokenHasher.php`
- `packages/mcp/src/Component/Security/McpTokenLookup.php`
- `packages/mcp/src/Component/Security/McpTokenAuthenticator.php`

**Changes**:
- Generate a high-entropy opaque token in a format such as `<public_id>.<secret>`.
- Hash only the secret portion before persistence and verify incoming tokens against the matched row selected by public id.
- Regeneration invalidates the old token immediately.
- Update token usage metadata after successful authentication.

#### 3. Add superadmin UI for token lifecycle
**Files**:
- `packages/mcp/src/Controller/Admin/McpServerController.php`
- `packages/mcp/src/Form/Admin/Mcp/McpServerTokenFormType.php`
- `packages/mcp/src/Form/Admin/Mcp/McpServerTokenData.php`
- `packages/mcp/src/Resources/views/`
- `packages/mcp/src/EventSubscriber/AdminMenuSubscriber.php`

**Changes**:
- Add a new superadmin page under the existing Superadmin section.
- The page must show current token status, generation/regeneration, revoke action, endpoint URL, and usage guidance for external agents.
- Show the raw token only once immediately after generation.
- Add the menu item through admin menu events rather than by editing framework menu construction directly.
- Attach the page to the existing Superadmin subsection under Settings by listening to `ConfigureMenuEvent::SIDE_MENU_SETTINGS`.

### Success Criteria

#### Automated Verification:
- [ ] Migration is generated correctly: `docker compose exec php-fpm php phing db-migrations-generate`
- [ ] Database migration applies successfully: `docker compose exec php-fpm php phing db-migrations`
- [ ] Functional tests cover token generation, regeneration, revoke, and verification.
- [ ] Code standards pass: `docker compose exec php-fpm php phing standards-fix`
- [ ] Static analysis passes: `docker compose exec php-fpm php phing phpstan`

#### Manual Verification:
- [ ] Superadmin can generate a token from administration.
- [ ] Generated token is shown once and cannot be recovered from the UI later.
- [ ] Regenerating the token invalidates the previous token immediately.
- [ ] Non-superadmins cannot access the token management page.

---

## Phase 3: Read-Only Connection And Database Privilege Model

### Overview

Introduce a dedicated read-only PostgreSQL user and connection used exclusively by MCP query execution.

### Changes Required

#### 1. Add a dedicated read-only DBAL connection
**Files**:
- `project-base/app/config/packages/doctrine.yaml`
- `project-base/app/.env`
- deployment documentation in `docs/`

**Changes**:
- Refactor Doctrine DBAL config to named connections with a `default_connection` for the application and a second dedicated MCP connection for query execution.
- Configure it with dedicated environment variables such as `MCP_DATABASE_HOST`, `MCP_DATABASE_PORT`, `MCP_DATABASE_NAME`, `MCP_DATABASE_USER`, and `MCP_DATABASE_PASSWORD`.
- Carry over required connection options such as `server_version` and charset explicitly to the MCP connection.
- Keep ORM on the primary application connection; MCP query execution should use DBAL directly.

#### 2. Define the privilege model for the read-only user
**Files**:
- `packages/mcp/src/Component/Database/GrantSqlGenerator.php`
- `packages/mcp/src/Command/GenerateMcpReadonlyGrantSqlCommand.php`
- deployment documentation in `docs/`

**Changes**:
- Generate SQL grants for the MCP read-only user from the effective exposed-schema metadata.
- Grant `SELECT` only on explicitly exposed tables.
- Use column-level `SELECT` grants so deny-by-default sensitive fields are enforced by PostgreSQL as well as by the application.
- Document required schema-level privileges such as `USAGE`, revocation of broader defaults where needed, and how `SELECT *` behaves when some columns are not granted.
- Document how production projects create and rotate the read-only DB user.

### Success Criteria

#### Automated Verification:
- [ ] Application container compiles with the additional DBAL connection.
- [ ] Grant SQL generation command produces deterministic output.
- [ ] Functional tests execute queries through the read-only connection only.
- [ ] Static analysis passes: `docker compose exec php-fpm php phing phpstan`

#### Manual Verification:
- [ ] The MCP DB user cannot modify data.
- [ ] The MCP DB user cannot read non-exposed tables.
- [ ] The MCP DB user cannot read non-exposed columns from exposed tables.

---

## Phase 4: Exposed Schema Metadata Model

### Overview

Define which Doctrine-mapped tables and scalar columns are visible to MCP and expose only that effective schema through `getSchema()`.

### Changes Required

#### 1. Add attribute-based metadata
**Files**:
- `packages/mcp-attributes/src/Attribute/AsMcpQueryableEntity.php`
- `packages/mcp-attributes/src/Attribute/AsMcpQueryableField.php`
- `packages/mcp-attributes/src/Attribute/AsMcpSensitiveField.php`
- `packages/mcp/src/Component/Schema/AttributeExposureLoader.php`

**Changes**:
- Add PHP attributes in the separate minimal attributes package so they can be used from `packages/framework` without introducing a circular dependency on `shopsys/mcp`.
- Mark Doctrine entities and scalar fields as visible to MCP through these shared attributes.
- Keep field exposure opt-in only.
- Allow sensitive fields to be marked explicitly even on otherwise exposed entities.
- Load exposure metadata by scanning Doctrine ORM metadata and reflected entity attributes at runtime or cache-warmup time; do not rely on compiler passes that only see Symfony services.

#### 2. Add code-based central overrides
**Files**:
- `packages/mcp/src/Component/Schema/ExposedSchemaProviderInterface.php`
- `packages/mcp/src/Component/Schema/ConfiguredExposedSchemaProvider.php`
- `project-base/app/config/packages/shopsys_mcp.yaml`

**Changes**:
- Support central configuration-based allowlisting and overrides in addition to attributes.
- Merge attribute metadata and configured overrides into one effective exposure model.
- Define deterministic precedence rules:
  - explicit deny wins over explicit allow
  - project configuration can tighten package defaults
  - nothing is exposed unless allowed explicitly
- Keep v1 limited to Doctrine-mapped tables and scalar columns.

#### 3. Build the schema introspection service and MCP tool
**Files**:
- `packages/mcp/src/Component/Schema/EffectiveSchemaResolver.php`
- `packages/mcp/src/Mcp/Tool/GetSchemaTool.php`

**Changes**:
- Resolve the effective exposed schema from Doctrine metadata plus configured exposure rules.
- Return only exposed tables and columns.
- Include primary key, foreign key, and data type metadata where reasonably available from Doctrine/DBAL.
- Keep the payload intentionally simple so external agents can use it directly.

### Success Criteria

#### Automated Verification:
- [ ] Unit tests cover attribute discovery and config override precedence.
- [ ] Unit tests confirm deny-by-default behavior.
- [ ] `getSchema()` returns only exposed schema in functional tests.
- [ ] Code standards pass: `docker compose exec php-fpm php phing standards-fix`

#### Manual Verification:
- [ ] Newly annotated entities and fields appear in `getSchema()`.
- [ ] Non-annotated fields do not appear in `getSchema()`.
- [ ] Sensitive fields remain hidden even when their table is exposed.

---

## Phase 5: SQL Validation And Query Execution

### Overview

Implement the `executeQuery(sql)` MCP tool with strict validation, enforced limits, normalized result output, and database-enforced read-only execution.

### Changes Required

#### 1. Implement SQL validation
**Files**:
- `packages/mcp/src/Component/Query/SqlQueryValidator.php`
- `packages/mcp/src/Component/Query/SqlQueryValidationResult.php`

**Changes**:
- Accept only a single statement.
- Allow only read-only statements starting with `SELECT` or `WITH`.
- Reject comments, stacked statements, and obviously non-read-only constructs.
- Do not rely on a keyword blacklist alone. Validation must explicitly account for PostgreSQL-specific read/write edge cases such as data-modifying CTEs and unsafe function calls, or else reject unsupported query shapes conservatively.
- Reject access to non-exposed tables and columns using the effective exposure metadata.
- Treat SQL validation as application-layer defense in depth, not as the only safety mechanism.

#### 2. Implement query execution service
**Files**:
- `packages/mcp/src/Component/Query/McpQueryExecutor.php`
- `packages/mcp/src/Mcp/Tool/ExecuteQueryTool.php`

**Changes**:
- Execute validated SQL through the dedicated MCP read-only DBAL connection only.
- Enforce read-only execution at the database level for every request, for example with a read-only transaction or equivalent connection/session guard.
- Enforce `statement_timeout` on the session for every request.
- Enforce maximum row count with a strategy that is explicitly documented and semantics-safe for supported query shapes. If arbitrary wrapping is not safe, require caller SQL to already contain `LIMIT` or reject unsupported statements.
- Return a normalized payload containing rows, column names, row count, execution time, and whether the hard limit truncated the result.

#### 3. Standardize error handling
**Files**:
- `packages/mcp/src/Component/Query/Exception/`
- `packages/mcp/src/Mcp/Response/`

**Changes**:
- Distinguish between validation failures, forbidden-schema failures, and database execution failures.
- Return safe error messages suitable for external AI agents and human debugging without leaking secrets.

### Success Criteria

#### Automated Verification:
- [ ] Unit tests cover accepted and rejected SQL examples.
- [ ] Functional tests verify that only read-only SQL is accepted.
- [ ] Functional tests verify hard limit of 100 rows.
- [ ] Functional tests verify query timeout behavior.
- [ ] Functional tests verify that hidden columns and tables are rejected before or during execution.

#### Manual Verification:
- [ ] `executeQuery(sql)` works from a real MCP client using a valid token.
- [ ] Invalid SQL returns clear errors.
- [ ] Queries against hidden schema are rejected.
- [ ] Large result sets are truncated deterministically to 100 rows.

---

## Phase 6: Observability, Rate Limiting, And Audit Logging

### Overview

Harden the MCP endpoint for production use and ensure all access is auditable.

### Changes Required

#### 1. Add audit logging
**Files**:
- `packages/mcp/src/Component/Logging/McpAuditLogger.php`
- `project-base/app/config/packages/monolog.yaml`

**Changes**:
- Add a dedicated `mcp` Monolog channel.
- Log administrator ID, token ID, remote IP if available, tool name, SQL text, effective limit, execution duration, row count, and failure type.
- Exclude raw token values from logs entirely.

#### 2. Add operational guardrails
**Files**:
- `packages/mcp/src/Component/Security/`
- `project-base/app/config/packages/shopsys_mcp.yaml`

**Changes**:
- Add simple rate limiting or request throttling for the endpoint.
- Add explicit endpoint configuration for timeout, row limit, and logging toggles.
- Document reverse-proxy, HTTPS, and MCP HTTP session-storage requirements for production use.

### Success Criteria

#### Automated Verification:
- [ ] Functional tests verify unauthorized requests receive 401 or 403.
- [ ] Functional tests verify revoked tokens stop working immediately.
- [ ] Functional tests verify audit log records are produced on schema and query calls.

#### Manual Verification:
- [ ] Valid token access works without an admin browser session.
- [ ] Revoked or replaced tokens fail immediately.
- [ ] Production logs capture MCP activity without exposing token secrets.
- [ ] Rate limiting behaves as documented.

---

## Phase 7: Documentation, Testing, And Rollout

### Overview

Document the package, validate the integration end to end, and prepare rollout guidance for production projects.

### Changes Required

#### 1. Add package and deployment documentation
**Files**:
- `packages/mcp/README.md`
- `docs/` pages for deployment and security guidance

**Changes**:
- Document package installation and bundle registration.
- Document token generation workflow for superadmins.
- Document required production infrastructure: HTTPS endpoint, readonly DB user, grants, firewall expectations, and MCP HTTP session storage requirements.
- Document example MCP client configuration for remote HTTP usage.

#### 2. Add automated tests
**Files**:
- `packages/mcp/tests/Unit/`
- `packages/mcp/tests/Functional/`
- project-level functional wiring tests if needed

**Changes**:
- Cover token lifecycle, metadata resolution, SQL validation, endpoint auth, and audit logging.
- Include integration tests that exercise the real MCP endpoint over HTTP where practical.

### Success Criteria

#### Automated Verification:
- [ ] Unit tests pass: `docker compose exec php-fpm php phing tests-unit`
- [ ] Functional tests covering the package pass: `docker compose exec php-fpm php phing tests-functional`
- [ ] Static analysis passes: `docker compose exec php-fpm php phing phpstan`
- [ ] Code standards pass: `docker compose exec php-fpm php phing standards-fix`

#### Manual Verification:
- [ ] A superadmin can configure a token and connect an external MCP client to a production-like environment.
- [ ] The client can call `getSchema()` and `executeQuery(sql)` successfully.
- [ ] Hidden schema stays inaccessible.
- [ ] Regenerating the token breaks existing client connections until reconfigured.

## Testing Strategy

### Unit Tests

- Token generation, hashing, lookup, and verification
- One-token-per-administrator regeneration logic
- Effective schema resolution from attributes plus configuration
- Deny-by-default field exposure
- SQL validation acceptance and rejection cases
- Audit logger payload normalization

### Functional Tests

- MCP endpoint authentication with valid and invalid Bearer tokens
- MCP HTTP session storage behavior for repeated requests
- `getSchema()` output for exposed and hidden schema
- `executeQuery(sql)` success path through the read-only connection
- Immediate invalidation after token regeneration
- Read-only privilege failures for hidden columns or hidden tables
- Row limit and timeout enforcement
- Audit log emission

### Manual Testing Steps

1. Create a superadministrator MCP token from administration.
2. Configure a local MCP client on a workstation to connect to the HTTPS endpoint with the token.
3. Call `getSchema()` and confirm only explicitly exposed tables and columns are returned.
4. Execute a valid read-only query against exposed schema and verify the result.
5. Execute a query against a hidden column and verify access is denied.
6. Execute a query returning more than 100 rows and verify truncation metadata.
7. Regenerate the token and verify the previous token stops working immediately.
8. Inspect logs and verify the request was recorded without exposing token secrets.

## Performance Considerations

- Schema resolution should be cached because the effective exposed schema changes only when code or configuration changes.
- Query execution must use a strict statement timeout to protect production databases.
- Result size must be capped to protect both database and MCP client memory usage.
- Audit logging must be structured and lightweight enough to be enabled in production permanently.
