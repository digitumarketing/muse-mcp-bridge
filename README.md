# Digitum Model Bridge

**Status:** prototype, mock-tested, not connected to a live Muse account. Research snapshot: 27 December 2026.

This is a separate implementation, not a fork or modification of Muse4AI. Its goal is to let a Muse-side agent initiate work with OpenAI, Anthropic Claude and Google Gemini models and receive their answers. It also offers an optional, verified-in-source integration with Muse4AI's employee task REST API for assigning work and sending a model answer back to an employee's existing, completed **Muse4AI task**.

It does not access consumer ChatGPT, Claude.ai or Gemini app chat histories or control the consumer applications. No private web endpoints, browser-cookie capture, session scraping or third-party proxy are included.

## What is here

| Route | Status |
| --- | --- |
| Muse Code -> bridge via stdio MCP -> model -> Muse Code | Implemented; official Muse Code MCP configuration documented; mock-tested, not live-tested |
| Muse Code -> local HTTP MCP -> model -> Muse Code | Implemented, bearer protected; mock-tested, not live-tested |
| Meta consumer Muse -> approved custom MCP/OpenAPI connector -> bridge -> model -> Muse | Connector contract implemented; Meta onboarding/review and reachability unresolved. No connector has been registered or approved. |
| Bridge -> Muse4AI local employee API -> selected Muse employee -> task status/result | Implemented using documented Muse4AI v2.1.1-beta.4 routes and mock-tested |
| Model response -> completed Muse4AI task -> Muse employee | Implemented as an explicit follow-up write, not an unsolicited push |
| Consumer ChatGPT/Claude/Gemini -> Muse4AI | Existing third-party project supports inbound MCP, REST, CLI. Consumer client eligibility, auth and networking are external prerequisites. |
| Live messages into existing ChatGPT/Claude.ai/Gemini consumer chats | Not implemented; no supported personal chat write/history API verified |
| Automatic OAuth enrollment, token refresh, customer account login | Not implemented; accepts authorized credentials provisioned by the operator later |
| Meta Muse Network integration or app installation | Not implemented; no programmatic network-management contract verified |

### Architecture

```text
                   USER / MUSE-FIRST ORCHESTRATOR
                                  |
                 +----------------+-----------------+
                 |                                  |
          Muse Code (local)                 Consumer Muse (cloud)
         MCP stdio / HTTP                  approved connector ONLY
                 |                         [not configured/tested]
                 +----------------+-----------------+
                                  |
                     Digitum Model Bridge
                 MCP tools / OpenAPI operations
                 local threads + idempotency ledger
                                  |
                  +---------------+--------------+
                  |               |              |
               OpenAI           Claude         Gemini
              Responses         Messages     generateContent
                  |               |              |
                  +---------------+--------------+
                                  |
                      answer to calling agent
                                  |
                   optional explicit return write
                                  |
             local Muse4AI REST -> selected Muse employee
                 (task_get / task_wait -> answer)
```

A model response is untrusted text. It cannot automatically invoke shell commands, provider tools, account operations or another task. Calling agents may decide what to do with output; preserve user approval before side effects. There is no automatic agent ping-pong.

## Hosted version (Cloudflare Worker)

`src/worker/` runs the same model tools on Cloudflare: `bridge_status`, `ask_model`, `get_thread`, `delete_thread`. Muse4AI tools stay local-only. It has been tested with mocks and in the local Workers runtime (`wrangler dev`), but not with a real provider key or a live Muse account.

- Endpoint: `POST /mcp` (Streamable HTTP, JSON replies), or the REST routes in `/openapi.json`. Public pages: `/`, `/privacy`, `/terms`, `/health`.
- Auth: `Authorization: Bearer <key>` or `x-api-key: <key>`. The `TOKEN_HASHES` secret maps a name to the SHA-256 hex of its key, for example `{"owner":"<hash>"}`. Each name gets its own isolated Durable Object.
- Provider secrets: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, each with its `OPENAI_MODEL`, `ANTHROPIC_MODEL` or `GEMINI_MODEL`. Consumer ChatGPT or Claude subscriptions do not work here.
- Limits: 100 `ask_model` calls per key per UTC day, replays included (`DAILY_CALL_LIMIT`). Inactive threads and saved answers are purged after 30 days.
- Deploy with `npx wrangler deploy`. The Worker already live as `digitum-model-bridge` is a different build (0.2.0-alpha.1) whose source is not in this repository, so `wrangler.jsonc` uses another name.

## Requirements and offline tests

- Node.js 22 or newer. No packages or dependencies are required. No build tool, database service or install command is necessary.
- An optional user-operated Muse Code installation for direct Muse-first MCP use; optional Muse4AI app for employee tasks. Neither is bundled.
- Later, for actual inference, a permitted provider credential and a model identifier discovered from that provider's official catalog. API account billing, quotas, plan and geography can affect availability.

Extract the archive and open the project folder. **No account or credentials are required to run the tests**:

```sh
node --test
# or npm test
```

Tests inject in-memory fetch functions and simulated HTTP requests. No external requests, port listening, live provider keys or actual Muse4AI installation are needed. A subprocess test starts stdio with an isolated temporary state path and empty provider configuration, then exits. The static OpenAPI file is generated by:

```sh
node src/index.mjs openapi > openapi.json
```

## Configuration (only when you choose to authorize a real connection)

See `.env.example`. It is inert and contains no real secrets. Use a private environment or secret manager; never commit a real .env, put secrets in prompts, or share session cookies. The commands below are instructions for later; this project has not run them with real credentials.

- `OPENAI_MODEL`, `ANTHROPIC_MODEL`, `GEMINI_MODEL`: actual model IDs of your choice; no unverified model defaults. Gemini expects the bare model ID without `models/`.
- OpenAI standard: `OPENAI_AUTH_MODE=api_key`, `OPENAI_API_KEY`. Optional SIWC inference mode: `OPENAI_AUTH_MODE=siwc_token`, `OPENAI_SIWC_ACCESS_TOKEN` (see prerequisites below).
- Claude: `ANTHROPIC_API_KEY` from an authorized Claude Platform project.
- Gemini: `GEMINI_AUTH_MODE=api_key`, `GEMINI_API_KEY`; optional `oauth_token` with `GEMINI_OAUTH_ACCESS_TOKEN` and, where necessary, `GEMINI_QUOTA_PROJECT`.
- `MAX_OUTPUT_TOKENS` default 2048 for standard API modes; SIWC HTTP preview does not accept this field. `UPSTREAM_TIMEOUT_MS` default 60000.
- `BRIDGE_DATA_FILE` defaults to `./data/state.json`. All thread messages and local operation results are kept in this single-owner local file. It uses owner-only file permissions and atomic rename, **not encryption**. Use a managed encrypted disk and appropriate retention policy. Delete the local state manually while stopped if you want to erase all local conversations and request tracking; this does not delete upstream data. Clearing state also clears deduplication history.
- One process per state file. A lock contains the local PID. On abrupt termination the lock can remain; verify the owner no longer runs before removing the stale lock. Separate processes must use different state files. Do not use multiple replicas.
- HTTP requires a user-provided, non-placeholder bearer token of at least 24 characters; use a strong generated token later via your approved secret manager. It only binds `127.0.0.1` (or `::1`). No secret will be issued by this project.
- For Muse4AI set `MUSE4AI_BASE_URL` (local default `http://127.0.0.1:47821`), `MUSE4AI_TOKEN` and `MUSE4AI_EMPLOYEES` (comma-separated allowlist of existing handles). Leave unset to disable. Use a dedicated **generate** permission credential for task writes; use read-only for status only. Do not grant staff permission as a workaround for cross-credential task ownership.

### Path A: local Muse Code (recommended first)

Meta documents external MCP tools in Muse Code using `mcp_servers` with `stdio` or `streamable_http`. It is a different product from the consumer Muse app and uses its own Meta authentication and usage terms.

1. After you have explicitly authorized it, configure your private environment for model authentication.
2. Merge the server stanza from [examples/muse-code.settings.example.json](examples/muse-code.settings.example.json) into your Muse Code settings, replacing the absolute project path with the real path. Use the official settings-file location for your installed Muse Code version; never replace unrelated settings.
3. In a Muse Code session, check `/mcp` and inspect the tool inventory. First call `bridge_status` without making external requests.
4. Ask Muse Code, for example: "Use digitum_bridge ask_model with claude to review this ad copy. Give the result and its thread_id. Don't send it anywhere else." The answer is returned through MCP. To continue, use the existing bridge thread_id and a new request_id.
5. To hand a result into a Muse4AI employee task, see Path C.

For stdio, run `node src/index.mjs stdio` as the MCP process. Newline-framed JSON-RPC; stdout contains only protocol replies. Supply credentials through a protected environment; use Node's `--env-file` only with a private local file you create yourself. Do not run the same state file from a separate HTTP server simultaneously.

For HTTP, after your later approval:

```sh
node --env-file=.env src/index.mjs http
```

Default `http://127.0.0.1:47822/mcp` with Authorization: Bearer your-authorized-bridge-token.
OpenAPI: `GET http://127.0.0.1:47822/openapi.json`. The schema has the local default server URL; replace it in a separately approved submission copy if needed. See [examples/requests.md](examples/requests.md).

MCP supports the 2025-11-25 and 2025-06-18 initialization-based versions, tools/list, tools/call and ping over stdio and stateless Streamable HTTP JSON responses. It does not implement SSE notifications, resumption, sessions, resources, prompts, sampling, client elicitation, OAuth discovery or the newer 2026-07-28 protocol. Interoperation with a real client has not been tested. GET /mcp returns 405 because server-initiated streams are not offered. Standard tool schema and annotation metadata are provided. Write annotations are advisory; rely on a real human approval mechanism in the hosting client.

### Path B: consumer Meta Muse connector (isolated dependency)

The official Meta Muse Connector Platform documents MCP servers or OpenAPI endpoints; its review process covers authentication, business verification, user data, tool classification and end-to-end QA. This provides an **official candidate integration point**. I cannot confirm that an arbitrary private/custom connector can be installed in your consumer Muse account or that this bridge will pass approval. The consumer Muse VM runs remotely, so its localhost is not your Mac.

The bridge-specific integration contract is in [docs/MUSE-CONNECTOR-SUBMISSION.md](docs/MUSE-CONNECTOR-SUBMISSION.md). Do not expose the current local service directly to the internet. A future approved design would need an HTTPS gateway with real OAuth or another Meta-approved auth mechanism, enforcement of user identity/permissions/consent, data retention controls, request limits and a secured route to a user-owned local worker. The local bearer implementation is not an OAuth authorization server or a multi-tenant public connector. No portal operation, tunnel or gateway has been attempted.

Using a provider model behind a Muse tool is **not** access to the consumer ChatGPT, Claude or Gemini app or their existing chats, projects, memory, subscriptions, personal data or connected services.

### Path C: Muse4AI employee tasks and a return path

Muse4AI is an independent research project, not Meta's official API. The README describes it as non-commercial (despite an MIT source license); verify its and Meta's terms before any agency/business use. This bridge does not copy or modify its source. Native signed-in Muse use on macOS is experimental in the inspected release, and Apple-silicon builds do not have the bundled tunnel/domain helper. Do not assume Intel support. See upstream [README at inspected commit](https://github.com/andrew-babo/muse4ai/blob/d3ff10effb40c4deb8289aefa5e690e887e430f3/README.md) and [macOS notes](https://github.com/andrew-babo/muse4ai/blob/d3ff10effb40c4deb8289aefa5e690e887e430f3/desktop/macos/README.txt).

Native incoming agent auth: Muse4AI listens locally on port 47821 when enabled, supports a scoped API bearer key or its own OAuth 2.1 (PKCE, pairing with six-digit code); that token is permission to access **Muse4AI**, not a Meta or provider consumer session. The bridge uses only a dedicated existing bearer key supplied later, not pairing or account credentials.

The local REST integration points (verified against its guide and source at commit d3ff10effb40c4deb8289aefa5e690e887e430f3):

| Bridge tool | Upstream method/route | Scope |
| --- | --- | --- |
| list_muse_employees | GET /v1/employees | read |
| assign_muse_task | POST /v1/tasks, Idempotency-Key header, employee/prompt, autonomous:false | generate |
| get_muse_task | GET /v1/tasks/{code} or /wait?timeout={seconds} | read (visibility applies) |
| reply_muse_task | POST /v1/tasks/{code}/messages, message | generate |
| return_model_result_to_muse | read task, check status and allowlist, then same reply route | generate |

All employees returned are limited to the configured allowlist. Task identity and employee handle must match before proceeding. Muse4AI non-staff keys can only access tasks assigned by that same credential, including follow-ups. This means an arbitrary pre-existing task from another key or the GUI may not be accessible; a 404 does not justify bypassing ownership. Do not elevate scope just to make an inaccessible task visible. Muse4AI task codes are distinct from consumer Muse thread IDs.

Example loop:
1. `list_muse_employees` -> choose an employee.
2. `assign_muse_task` -> returns a task code. `confirm:true` records that the caller asserts user approval.
3. `get_muse_task` -> wait/poll the same task until done; do not reassign on timeout.
4. `ask_model` -> model response and local thread ID.
5. Review and obtain user approval for sharing the model answer.
6. `return_model_result_to_muse` -> sends the stored last assistant response as an explicitly labeled external reference to the **completed** Muse4AI task. `reply_muse_task` supports another explicitly approved text follow-up.
7. Poll that task again. If the task switched Muse accounts, upstream may create a new Muse conversation with a short summary. This bridge does not move any chat history.

Multiple Muse accounts: Muse4AI binds an employee to one account at a time. Configure multiple allowlisted handles and the calling Muse Code agent can route tasks, collect results, and explicitly return results. This is a managed task network, not native Meta Muse Network. On 21 December 2026 Meta announced invite-based Muse-to-Muse communication; support for linking several accounts owned by one person or controlling it through a public API was not verified. No native network management is implemented.

### Reverse consumer-client route (existing project, conditional)

- ChatGPT supports custom MCP server connections that can invoke read/write tools in conversations, with OAuth or other documented configuration depending on the client/account/workspace. The existing Muse4AI OAuth surface, not this bridge's local static bearer, is the candidate to connect. A cloud client needs an approved reachable HTTPS endpoint or the supported private tunnel mechanism. Do not assume your current plan/workspace permits it.
- Claude supports custom remote MCP connectors with OAuth enrollment where supported; Claude Code can also be configured locally. The Muse4AI guide documents both. For consumer Claude, a remote connector is required rather than your machine's localhost.
- Gemini Apps has an official custom connected-app MCP route. At the research date the documented consumer feature required a US user aged 18+, a personal Google account, history enabled, and English. Do not attempt to circumvent regional eligibility. Gemini API remains a separate integration.
- Neither inbound MCP nor account OAuth permits unsolicited writes into the client's old consumer conversations. A tool result returns to the conversation that initiated it. This code does not implement an OAuth server compatible with consumer clients, external push, or a reverse tunnel.

## Provider authentication facts and limitations

| Service | Implemented inference | What existing account sign-in actually means |
| --- | --- | --- |
| OpenAI | POST https://api.openai.com/v1/responses, API key or documented SIWC access-token preview | Standard Platform billing is separate. Eligible ChatGPT Plus/Pro plans may authorize limited inference via Sign in with ChatGPT. OSS/local eligibility, registered OAuth client, permission scope, account model and usage limits must be verified. No chat history access. |
| Anthropic | POST https://api.anthropic.com/v1/messages, API key and anthropic-version | Sign in with Claude OIDC identifies a user; not model access. Claude Platform Linked Billing is an eligible API-organization beta, not ordinary subscription sharing. Official Claude Code can be used with own eligible subscription credentials under its published integration terms, but that CLI is not invoked here. |
| Google | POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent, developer API key or valid Generative Language API OAuth access token | Google sign-in alone is not API authorization. Needs enabled Cloud project, applicable OAuth scopes/consent and quota/billing. Gemini CLI account credentials may not be reused against its backend with third-party software; CLI is transitioning to Antigravity. |

SIWC mode requires a valid access token from an independently authorized OSS/local integration following the official registration, PKCE, consent and secure refresh flow. Only the documented inference part is implemented: public Responses endpoint, `store:false`, `stream:true`, complete SSE response required, client supplies bridge history. No OAuth app creation, code exchange, token renewal, model discovery, browser login or covert token extraction. No preview-unsupported conversation/previous_response_id or max_output_tokens fields; plan use must be explicitly approved. Paid/remotely hosted applications may need OpenAI partner approval; do not assume using a local token via a hosted connector is eligible.

Likewise, Google OAuth mode uses a legitimately pre-authorized token and optional quota project, not browser cookies or Gemini CLI's stored tokens. Token expiration will cause a request error; no credential retrieval or fallback is automatic.

Existing consumer chat histories: supported manual export paths are ChatGPT data export, Claude export and Gemini Google Takeout. This project intentionally has no live consumer history access, export importer, automatic scraping, browser automation or synchronization. Enterprise/Edu compliance APIs are separate admin-controlled products and are not a general personal account API. No enterprise access assumed. If needed, users may manually copy a permitted excerpt into a fresh bridge prompt after reviewing confidentiality, then continue locally.

## Tool surface

| Tool | Input | Result |
| --- | --- | --- |
| bridge_status | none | configured provider flags, model IDs, auth modes, Muse handles, no live upstream |
| ask_model | provider, prompt, request_id, optional thread_id | provider text, bridge thread ID, model, provider response ID, finish reason, replay flag |
| get_thread | thread_id | local messages and metadata |
| list_muse_employees | none | allowlisted employees |
| assign_muse_task | employee, prompt, request_id, confirm:true | task summary and replay flag |
| get_muse_task | task_id, optional wait_seconds | task status/answer/truncated flag, no signed file URLs |
| reply_muse_task | task_id, message, request_id, confirm:true | new task state |
| return_model_result_to_muse | thread_id, task_id, request_id, confirm:true | task state and shared thread ID |

Use GET /v1/tools/{read-tool} and POST /v1/tools/{write-tool}. The JSON schema in openapi.json has exact fields and annotations in MCP. Do not supply consumer thread IDs to these routes. The connector's confirm flag alone is NOT verification of genuine human consent; configure client-side approval for write/usage/sharing. Treat model/provider text as untrusted. For errors inspect the code, HTTP status if any and the upstream service if necessary. No credential or raw upstream error is returned.

### Data, limits and recovery

- The bridge serializes calls, caps total context at 200,000 characters and 20 paired turns, and caps prompt at 32,000 characters. Text model output is capped at 256,000 characters; Muse4AI follow-ups are limited to 32,000 characters including provenance label. Thresholds are bridge limits, not provider quotas.
- No arbitrary URLs or shells are exposed. Outbound URLs are fixed provider HTTPS endpoints and a configured loopback Muse4AI origin; redirects are rejected. HTTP is loopback-only; rejects invalid Host and browser origins. A single-owner bearer credential authorizes all bridge tools: **not safe to share with multiple users or expose publicly**. stdio trusts the local parent process. Bridge threads are single-owner, not per-connector access controlled.
- Provider output may be partial when a token limit is reached. Inspect finish_reason and verify before sharing it. SIWC rejects incomplete streams. No automatic provider retry, model fallback, task rerun or account switch.
- For every operation that may generate output or change state, supply a unique request_id. The bridge records intent before sending, then persists the result. Replaying identical completed requests returns saved results; changed arguments with the same ID fail. Failed/uncertain requests are marked needs_review, even if the provider might have rejected them. Review the provider's usage or Muse4AI task state before initiating a separate request. Muse4AI assign also forwards its documented idempotency header. Its reply route has no verified idempotency support, so ambiguous replies are never resent automatically.
- Read-only calls may be repeated. The user can inspect state and local Muse4AI's UI to resolve ambiguity, but do not edit request ledger entries to bypass protections. All local prompts/results remain until manual deletion. API providers may retain content according to their own terms regardless of local store:false. Do not send customer PII, sensitive account data or client data across providers without permission.
- No model tool execution, media attachments, image generation, web search, local account automation, automatic callbacks, task cancellation, subscription purchase, CLI-agent invocation, user export import, or multi-user service. These are distinct future extensions. No claim of production readiness or full MCP compliance.

## Project files

- src/: configuration, fixed-endpoint providers, local state, task adapter, validation and tools, MCP, HTTP, OpenAPI, CLI entrypoint.
- openapi.json: generated schema (checked in with source).
- examples/: example Muse Code settings and placeholder-only requests.
- docs/: connector submission checklist, verified references, test evidence.
- test/: offline mock tests using node:test.

No Git repository was initialized; no destination has been chosen; no bundling of third-party Muse4AI source.
