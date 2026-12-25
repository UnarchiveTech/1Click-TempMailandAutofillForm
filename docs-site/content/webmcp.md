# WebMCP

WebMCP exposes a small, permission-aware tool surface for compatible in-browser AI agents. The bridge keeps page-side tool invocation separate from background operations.

## Available capabilities

The current surface includes read-oriented mailbox and address operations, including listing addresses, searching email, reading a message, and retrieving recent verification information. Mutating operations are guarded and rate-limited by the background layer.

## Security model

- Tool arguments are validated before they reach background handlers.
- Page messages cross a dedicated bridge rather than directly accessing extension storage.
- Sensitive values should only be returned when the requesting tool and permission policy allow them.
- Experimental browser WebMCP support may change; keep the extension and browser current.

See the repository's [WebMCP engineering notes](https://github.com/UnarchiveTech/1click/blob/main/audit/WEBMCP.md) for implementation details.
