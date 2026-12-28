# Consumer Muse integration boundary

This package implements a local, single-owner MCP/OpenAPI service. The Meta Muse Connector Platform guidelines identify MCP and OpenAPI as accepted formats, require credentials/auth documentation and review. **A live private connector installation path for this specific account is not verified or implemented.** No remote connection or live account test occurred.

Proposed later submission, contingent on Meta approval and user consent:

1. Confirm eligibility, applicable terms, ability to test privately, and accepted auth scheme with Meta. Use a distinct product name (Digitum Model Bridge), do not imply official Meta endorsement.
2. Set up the required organization verification, product/privacy terms, support/security contacts, data questionnaire and dedicated non-personal test account. Do not share personal accounts or third-party credentials with reviewers.
3. Add an approved HTTPS gateway with scoped OAuth 2.1 or a Meta-approved auth scheme. Integrate secure local worker routing (outbound authenticated connection) or approved hosted API architecture. The existing listener intentionally refuses non-loopback binding. Do not forward it publicly or disable Host/origin checks. A trusted proxy would have to rewrite Host to the loopback address; permission and identity enforcement must be in the gateway.
4. Submit the exact tools or OpenAPI operations, documented parameters, result fields, errors, usage/cost, scope/side effects and test workflow. The current schema must be adapted to the approved endpoint. Validate actual transport and version compatibility.
5. Tool classification: bridge_status, get_thread, list_muse_employees, get_muse_task are reads. ask_model is a write because it sends data out, consumes usage and stores a turn. assign_muse_task, reply_muse_task, return_model_result_to_muse are writes because they create or continue a Muse task and consume usage. Treat transmission of confidential/client information as a sensitive write where applicable; require explicit approval and enforce it at the gateway. Review all classifications with Meta. The local confirm flag is not proof of approval.
6. Review requirements around onward transfer to OpenAI, Anthropic and Google, API terms, model usage, data ownership, retention, service availability, and regional restrictions. If a plan doesn't permit this usage, do not use it.
7. Test with mock data first, then only approved authorized accounts and provider inference. Test revoked access, timeouts, billing limits, idempotency conflicts, multi-account separation and denial paths.
8. Only after approval enable the connector in Muse. Its tool response is the verified return mechanism, not an unsolicited message to a consumer Muse conversation. For later multi-user operation, replace the single-user state file and static bearer with authenticated tenant isolation and per-user secrets/permissions.

None of the above integration prerequisites have been completed. The local Muse Code MCP path is the simplest separately documented alternative and has no requirement to publish a consumer Muse connector.

## Update, 28 December 2026

- The public guidelines (section 5.4) accept OAuth client credentials or an API key, so an external OAuth server is not strictly required.
- A public listing still needs business verification, the data questionnaire, a maintained test account and tool review.
- `src/worker/` is the hosted adaptation described in step 3. See "Hosted version" in the README.
