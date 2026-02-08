# Changelog

All notable changes to this project will be documented in this file.

## [1.0.0] - 2026-02-08

### Changed - OpenClaw Migration

Full migration from Clawdbot to OpenClaw plugin system:

- **Renamed** plugin manifest from `clawdbot.plugin.json` to `openclaw.plugin.json`
- **Renamed** package from `@mijia-life/clawdbot-wecom` to `@openclaw/wecom`
- **Renamed** plugin ID from `clawdbot-wecom` to `wecom`
- **Migrated** SDK imports from `clawdbot/plugin-sdk` to `openclaw/plugin-sdk`
- **Migrated** `package.json` metadata key from `"clawdbot"` to `"openclaw"`
- **Migrated** from JavaScript to TypeScript with full type annotations
- **Restructured** single 1390-line `src/index.js` into 12 focused modules:
  - `index.ts` — Plugin entry point (standard OpenClaw plugin object)
  - `src/channel.ts` — ChannelPlugin with full type-safe interface
  - `src/runtime.ts` — Runtime getter/setter pattern
  - `src/accounts.ts` — Multi-account configuration adapter
  - `src/crypto.ts` — Message encryption/decryption
  - `src/send.ts` — Outbound messaging (text/image/video/file)
  - `src/media.ts` — Media upload/download + access_token management
  - `src/monitor.ts` — Webhook callback handler
  - `src/process.ts` — Inbound message processing
  - `src/commands.ts` — Command system (/help /clear /status)
  - `src/text.ts` — Markdown conversion + text chunking
  - `src/rate-limiter.ts` — API rate limiter
  - `src/config-schema.ts` — Zod configuration schema
  - `src/types.ts` — TypeScript type definitions
- **Implemented** `ChannelPlugin<ResolvedWecomAccount>` with:
  - `config` adapter (listAccountIds, resolveAccount, setAccountEnabled, deleteAccount)
  - `security` adapter (dmPolicy with allowFrom)
  - `messaging` adapter (normalizeTarget)
  - `outbound` adapter (sendText, sendMedia)
  - `configSchema` with Zod validation
  - `reload` with configPrefixes
- **Removed** legacy Clawdbot-specific code:
  - `writeToTranscript()` — was directly writing to `~/.clawdbot/` state directory
  - `broadcastToChatUI()` — was using Clawdbot-specific broadcast context
  - Gateway methods `wecom.init` and `wecom.broadcast`
  - `clawdbot` CLI calls in `/clear` command (now uses `openclaw`)
- **Added** `openclaw.install` metadata in package.json for npm-based installation
- **Updated** configuration path from `~/.clawdbot/clawdbot.json` to `~/.openclaw/config.json`
- **Updated** recommended config format to use `channels.wecom` block directly

## [0.3.2] - 2026-01-29

### Added

#### Media Message Extensions
- Video message receiving: auto-download to temp directory
- Video message sending: `sendWecomVideo()` function
- File message receiving: auto-detect readable types (.txt, .md, .json, .pdf, etc.)
- File message sending: `sendWecomFile()` function
- Link sharing message: extract title, description, and URL

#### Chat UI Integration
- Message sync to transcript files
- Real-time broadcast via gateway
- Gateway methods: `wecom.init` and `wecom.broadcast`

### Changed
- Extended `processInboundMessage()` to support more message types
- HTTP route handler dispatches video, file, link messages

## [0.3.1] - 2026-01-28

### Fixed
- Message chunking now calculates by bytes (WeCom limits 2048 bytes, not characters)
- Added `getByteLength()` for accurate UTF-8 byte counting
- Binary search for precise byte split points

### Added
- Processing status hint on message receipt
- Detailed debug logging for chunk counts and byte lengths

## [0.3.0] - 2026-01-28

### Added

#### Phase 1: Core Stability
- Token concurrency safety with Promise lock
- Auto message chunking at natural breakpoints
- XML security: disabled entity processing (XXE prevention), 1MB body limit
- Complete error handling with full stack trace logging

#### Phase 2: Media
- `uploadWecomMedia()` for temp asset uploads
- `sendWecomImage()` for image messages
- Image Vision: download user images for AI analysis
- `deliverReply` supports `mediaUrl` and `mediaType`

#### Phase 3: User Experience
- Command system: `/help`, `/status`, `/clear`
- Markdown to plain text conversion for WeCom
- RateLimiter: max 3 concurrent, 200ms interval

#### Phase 4: Advanced
- Multi-account support with `WECOM_<ACCOUNT>_*` env vars
- Voice-to-text via WeCom Recognition field
- Group chat support (`wecom:group:<chatId>` sessions)

## [0.1.0] - 2026-01-27

### Added
- Initial version
- Basic text message send/receive
- Message encryption/decryption and signature verification
- access_token caching
- Image message receiving (URL only)
