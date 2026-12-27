# Example request shapes (placeholders only)

Run only after future authorization/configuration. Do not paste provider keys into requests. The bridge bearer token is separate from provider keys. These calls are examples, not live test evidence.

## MCP (JSON-RPC 2.0)

Initialize:
```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"example","version":"0"}}}
```

After initialization send notifications/initialized, then tools/list. A model call:
```json
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"ask_model","arguments":{"provider":"claude","prompt":"Review the supplied campaign copy.","request_id":"example-model-001"}}}
```

The actual reply provides a bridge thread ID. Use it when asking a follow-up with a different request ID.

## OpenAPI REST

Use an already authorized environment variable for the local **bridge** token, not a provider token.
```sh
curl -H "Authorization: Bearer ${BRIDGE_TOKEN}" http://127.0.0.1:47822/v1/tools/bridge_status
curl -H "Authorization: Bearer ${BRIDGE_TOKEN}" -H 'Content-Type: application/json' \
  -d '{"provider":"openai","prompt":"Review the proposed brief.","request_id":"example-openai-001"}' \
  http://127.0.0.1:47822/v1/tools/ask_model
```

## Optional employee return (after explicit permission)
```json
{"employee":"YOUR_EXISTING_EMPLOYEE_HANDLE","prompt":"Review the campaign direction.","request_id":"example-muse-001","confirm":true}
```
Call assign_muse_task with that payload, then get_muse_task with the returned task_id. Wait for done. Pass the actual bridge thread_id and actual completed task_id to return_model_result_to_muse with a NEW unique request_id and confirm:true, only if the owner approved sharing. No placeholder IDs should be sent to a real service.
