import type { ChannelPlugin, OpenClawConfig } from "openclaw/plugin-sdk";
import { buildChannelConfigSchema, DEFAULT_ACCOUNT_ID } from "openclaw/plugin-sdk";
import {
  resolveWecomConfig,
  listWecomAccountIds,
  resolveDefaultWecomAccountId,
} from "./accounts.js";
import { sendWecomText } from "./send.js";
import { sendWecomImage } from "./send.js";
import { uploadWecomMedia, fetchMediaFromUrl } from "./media.js";
import { markdownToWecomText } from "./text.js";
import { WecomConfigSchema } from "./config-schema.js";
import type { ResolvedWecomAccount, WecomChannelConfig } from "./types.js";

// ──────────────────────────────────────────────────────────────────
// Channel Metadata
// ──────────────────────────────────────────────────────────────────

const meta = {
  id: "wecom" as const,
  label: "WeCom",
  selectionLabel: "WeCom (企业微信自建应用)",
  docsPath: "/channels/wecom",
  docsLabel: "wecom",
  blurb: "Enterprise WeChat internal app via callback + send API.",
  aliases: ["wework", "qiwei", "wxwork"],
  order: 80,
  quickstartAllowFrom: true,
};

// ──────────────────────────────────────────────────────────────────
// ChannelPlugin 定义
// ──────────────────────────────────────────────────────────────────

export const wecomPlugin: ChannelPlugin<ResolvedWecomAccount> = {
  id: "wecom",
  meta,

  capabilities: {
    chatTypes: ["direct", "group"],
    media: true,
    reactions: false,
    threads: false,
    polls: false,
    nativeCommands: false,
    blockStreaming: true,
  },

  reload: { configPrefixes: ["channels.wecom"] },

  configSchema: buildChannelConfigSchema(WecomConfigSchema),

  config: {
    listAccountIds: (cfg: OpenClawConfig) => listWecomAccountIds(cfg),

    resolveAccount: (cfg: OpenClawConfig, accountId?: string | null): ResolvedWecomAccount => {
      const resolved = resolveWecomConfig(cfg, accountId ?? null);
      if (resolved) return resolved;
      // 返回空壳以免崩溃
      return {
        accountId: accountId ?? "default",
        config: {
          corpId: "",
          corpSecret: "",
          agentId: 0,
        },
      };
    },

    defaultAccountId: (cfg: OpenClawConfig) => resolveDefaultWecomAccountId(cfg),

    setAccountEnabled: ({ cfg, accountId, enabled }) => {
      const wecomConfig = ((cfg as any).channels?.wecom ?? {}) as WecomChannelConfig;
      if (accountId === DEFAULT_ACCOUNT_ID || accountId === "default") {
        return {
          ...cfg,
          channels: {
            ...(cfg as any).channels,
            wecom: { ...wecomConfig, enabled },
          },
        } as OpenClawConfig;
      }
      return {
        ...cfg,
        channels: {
          ...(cfg as any).channels,
          wecom: {
            ...wecomConfig,
            accounts: {
              ...wecomConfig.accounts,
              [accountId]: {
                ...wecomConfig.accounts?.[accountId],
                enabled,
              },
            },
          },
        },
      } as OpenClawConfig;
    },

    deleteAccount: ({ cfg, accountId }) => {
      const wecomConfig = ((cfg as any).channels?.wecom ?? {}) as WecomChannelConfig;
      if (accountId === DEFAULT_ACCOUNT_ID || accountId === "default") {
        const { corpId, corpSecret, agentId, callbackToken, callbackAesKey, ...rest } =
          wecomConfig as any;
        return {
          ...cfg,
          channels: { ...(cfg as any).channels, wecom: rest },
        } as OpenClawConfig;
      }
      const accounts = { ...wecomConfig.accounts };
      delete accounts[accountId];
      return {
        ...cfg,
        channels: {
          ...(cfg as any).channels,
          wecom: { ...wecomConfig, accounts },
        },
      } as OpenClawConfig;
    },

    resolveAllowFrom: ({ cfg, accountId }) => {
      const resolved = resolveWecomConfig(cfg, accountId);
      return (resolved?.config as any)?.allowFrom?.map(String) ?? [];
    },

    isConfigured: (account: ResolvedWecomAccount) => {
      return !!(account.config.corpId && account.config.corpSecret && account.config.agentId);
    },

    unconfiguredReason: () =>
      "WeCom not configured — add corpId, corpSecret, and agentId under channels.wecom in your config.",
  },

  security: {
    dmPolicy: (cfg: OpenClawConfig) => {
      const wecomCfg = (cfg as any).channels?.wecom as WecomChannelConfig | undefined;
      return {
        policy: wecomCfg?.allowFrom?.length ? "allowlist" : "open",
        allowFrom: wecomCfg?.allowFrom?.map(String) ?? null,
        policyPath: "channels.wecom.allowFrom",
        allowFromPath: "channels.wecom.allowFrom",
        approveHint: "Add the user ID to channels.wecom.allowFrom in your config.",
      };
    },
  },

  messaging: {
    normalizeTarget: (raw: string) => {
      const trimmed = raw?.trim();
      if (!trimmed) return undefined;
      return trimmed.replace(/^(wecom|wework|qiwei|wxwork):/i, "");
    },
  },

  outbound: {
    sendText: async ({ to, text, cfg, accountId }) => {
      const account = resolveWecomConfig(cfg, accountId);
      if (!account?.config.corpId || !account?.config.corpSecret || !account?.config.agentId) {
        return {
          ok: false,
          error: new Error("WeCom not configured (check channels.wecom in config)"),
        };
      }
      const formattedText = markdownToWecomText(text);
      await sendWecomText({
        corpId: account.config.corpId,
        corpSecret: account.config.corpSecret,
        agentId: account.config.agentId,
        toUser: to,
        text: formattedText,
      });
      return { ok: true, provider: "wecom" };
    },

    sendMedia: async ({ to, url, mediaType, cfg, accountId }) => {
      const account = resolveWecomConfig(cfg, accountId);
      if (!account?.config.corpId || !account?.config.corpSecret || !account?.config.agentId) {
        return {
          ok: false,
          error: new Error("WeCom not configured"),
        };
      }
      const { corpId, corpSecret, agentId } = account.config;

      if (mediaType === "image" && url) {
        try {
          const { buffer } = await fetchMediaFromUrl(url);
          const mediaId = await uploadWecomMedia({
            corpId,
            corpSecret,
            type: "image",
            buffer,
            filename: "image.jpg",
          });
          await sendWecomImage({ corpId, corpSecret, agentId, toUser: to, mediaId });
          return { ok: true };
        } catch (err: any) {
          return { ok: false, error: err };
        }
      }

      return { ok: false, error: new Error(`Unsupported media type: ${mediaType}`) };
    },
  },
};
