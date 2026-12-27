# Verified source references (27 December 2026)

These links were consulted for API and product boundaries. Product capabilities and policies can change; recheck before live use.

## Muse / Muse4AI
- [Muse4AI main at inspected commit](https://github.com/andrew-babo/muse4ai/tree/d3ff10effb40c4deb8289aefa5e690e887e430f3) (commit 22 Dec 2026; README identifies v2.1.1-beta.4).
- [Employee/task REST and MCP contract](https://github.com/andrew-babo/muse4ai/blob/d3ff10effb40c4deb8289aefa5e690e887e430f3/agent-kit/muse4ai/references/employees.md).
- [Authentication, scopes and transport](https://github.com/andrew-babo/muse4ai/blob/d3ff10effb40c4deb8289aefa5e690e887e430f3/agent-kit/muse4ai/references/setup.md).
- [Task API implementation, ApiTask and task methods](https://github.com/andrew-babo/muse4ai/blob/d3ff10effb40c4deb8289aefa5e690e887e430f3/desktop/src/main/api/staff.ts#L78-L106), and [OpenAPI task routes](https://github.com/andrew-babo/muse4ai/blob/d3ff10effb40c4deb8289aefa5e690e887e430f3/desktop/src/shared/api/openapiStaff.ts).
- [Employee tasks dispatched as account-pinned Muse chat jobs](https://github.com/andrew-babo/muse4ai/blob/d3ff10effb40c4deb8289aefa5e690e887e430f3/desktop/src/main/employee/tasks.ts#L31-L52).
- [Meta Muse Connector Guidelines](https://platform.muse.ai/docs).
- [Muse Code extending and automating, MCP config](https://dev.meta.ai/docs/muse-code/extending).
- [Muse Code authentication](https://dev.meta.ai/docs/muse-code/auth).
- [Meta Muse Network announcement](https://about.fb.com/news/2026/12/muse-network-connect-your-muses-and-get-more-done-together/).
- [Muse secure VM and personal agent](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/).

## OpenAI
- [Text/Responses API](https://developers.openai.com/api/docs/guides/text), [conversation state](https://developers.openai.com/api/docs/guides/conversation-state), [API keys](https://developers.openai.com/api/docs/guides/api-keys).
- [Sign in with ChatGPT for local open-source apps](https://developers.openai.com/siwc/token-sharing-open-source), [inference endpoint and streaming](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference), [preview limits](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).
- [Custom MCP servers in ChatGPT](https://developers.openai.com/api/docs/guides/custom-mcp-server), [consumer history export](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data).
- [Enterprise/Edu Compliance Platform](https://help.openai.com/en/articles/9261474-openai-compliance-platform-for-enterprise-and-edu-customers), [consumer terms](https://openai.com/policies/terms-of-use/).

## Anthropic
- [Claude API authentication](https://platform.claude.com/docs/en/manage-claude/authentication), [Messages API](https://platform.claude.com/docs/en/api/messages/create).
- [Sign in with Claude](https://platform.claude.com/docs/en/manage-claude/oauth-apps/sign-in-with-claude), [Linked Billing](https://platform.claude.com/docs/en/manage-claude/oauth-apps/linked-billing), [Claude Code integration terms](https://code.claude.com/docs/en/legal-and-compliance).
- [Claude remote MCP custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), [export](https://support.claude.com/en/articles/9450526-export-your-claude-data), [enterprise compliance chat content](https://platform.claude.com/docs/en/manage-claude/compliance-content-data).

## Google
- [Gemini API setup](https://ai.google.dev/gemini-api/docs/get-started), [generateContent contract](https://ai.google.dev/api/generate-content), [OAuth](https://ai.google.dev/gemini-api/docs/oauth).
- [Gemini CLI terms (no reuse of underlying service OAuth through third-party tools)](https://geminicli.com/docs/resources/tos-privacy/), [transition to Antigravity](https://geminicli.com/).
- [Gemini Apps custom MCP apps](https://support.google.com/gemini/answer/17209137?hl=en) (at research time: US only, 18+, personal Google account, history on, English; availability in Pakistan or another location not confirmed for your account), [Google Takeout export](https://support.google.com/gemini/answer/16920332?hl=en).

## MCP
- [2025-11-25 lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle).
- [2025-11-25 transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports).
- [Current revision changes](https://modelcontextprotocol.io/specification/2026-07-28/changelog) (new protocol not implemented here).
