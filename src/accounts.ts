import type { WecomAccountConfig, ResolvedWecomAccount, WecomChannelConfig } from "./types.js";

/** 将值转为数字，失败返回 fallback */
function asNumber(v: unknown, fallback: number | null = null): number | null {
  if (v == null) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** 从进程环境变量读取值 */
function requireEnv(name: string, fallback?: string): string | undefined {
  const v = process.env[name];
  if (v == null || v === "") return fallback;
  return v;
}

/** 获取 channels.wecom 配置块 */
function getChannelConfig(cfg: any): WecomChannelConfig | undefined {
  return cfg?.channels?.wecom as WecomChannelConfig | undefined;
}

/**
 * 解析企业微信配置（支持多账户）。
 *
 * 优先级:
 *   1. channels.wecom (顶层，default 账户)
 *   2. channels.wecom.accounts[accountId]
 *   3. env.vars 环境变量（兼容旧配置）
 *   4. process.env 进程环境变量
 */
export function resolveWecomConfig(
  cfg: any,
  accountId: string | null = null,
): ResolvedWecomAccount | null {
  const targetAccountId = accountId || "default";
  const channelConfig = getChannelConfig(cfg);

  // 1. 顶层配置 (default 账户)
  if (channelConfig && targetAccountId === "default") {
    const corpId = channelConfig.corpId;
    const corpSecret = channelConfig.corpSecret;
    const agentId = channelConfig.agentId;

    if (corpId && corpSecret && agentId) {
      return {
        accountId: targetAccountId,
        config: {
          corpId,
          corpSecret,
          agentId: asNumber(agentId)!,
          callbackToken: channelConfig.callbackToken,
          callbackAesKey: channelConfig.callbackAesKey,
          webhookPath: channelConfig.webhookPath || "/wecom/callback",
          enabled: channelConfig.enabled !== false,
        },
      };
    }
  }

  // 2. 多账户配置
  const accountConfig = channelConfig?.accounts?.[targetAccountId];
  if (accountConfig) {
    const { corpId, corpSecret, agentId } = accountConfig;
    if (corpId && corpSecret && agentId) {
      return {
        accountId: targetAccountId,
        config: {
          corpId,
          corpSecret,
          agentId: asNumber(agentId)!,
          callbackToken: accountConfig.callbackToken,
          callbackAesKey: accountConfig.callbackAesKey,
          webhookPath: accountConfig.webhookPath || "/wecom/callback",
          enabled: accountConfig.enabled !== false,
        },
      };
    }
  }

  // 3. env.vars（兼容旧配置）
  const envVars: Record<string, string> = (cfg?.env?.vars as Record<string, string>) ?? {};
  const accountPrefix =
    targetAccountId === "default" ? "WECOM" : `WECOM_${targetAccountId.toUpperCase()}`;

  let corpId =
    envVars[`${accountPrefix}_CORP_ID`] ||
    (targetAccountId === "default" ? envVars.WECOM_CORP_ID : undefined);
  let corpSecret =
    envVars[`${accountPrefix}_CORP_SECRET`] ||
    (targetAccountId === "default" ? envVars.WECOM_CORP_SECRET : undefined);
  let agentIdRaw =
    envVars[`${accountPrefix}_AGENT_ID`] ||
    (targetAccountId === "default" ? envVars.WECOM_AGENT_ID : undefined);
  let callbackToken =
    envVars[`${accountPrefix}_CALLBACK_TOKEN`] ||
    (targetAccountId === "default" ? envVars.WECOM_CALLBACK_TOKEN : undefined);
  let callbackAesKey =
    envVars[`${accountPrefix}_CALLBACK_AES_KEY`] ||
    (targetAccountId === "default" ? envVars.WECOM_CALLBACK_AES_KEY : undefined);
  const webhookPath =
    envVars[`${accountPrefix}_WEBHOOK_PATH`] ||
    (targetAccountId === "default" ? envVars.WECOM_WEBHOOK_PATH : undefined) ||
    "/wecom/callback";

  // 4. 进程环境变量回退
  if (!corpId) corpId = requireEnv(`${accountPrefix}_CORP_ID`) || requireEnv("WECOM_CORP_ID");
  if (!corpSecret)
    corpSecret = requireEnv(`${accountPrefix}_CORP_SECRET`) || requireEnv("WECOM_CORP_SECRET");
  if (!agentIdRaw)
    agentIdRaw = requireEnv(`${accountPrefix}_AGENT_ID`) || requireEnv("WECOM_AGENT_ID");
  if (!callbackToken)
    callbackToken =
      requireEnv(`${accountPrefix}_CALLBACK_TOKEN`) || requireEnv("WECOM_CALLBACK_TOKEN");
  if (!callbackAesKey)
    callbackAesKey =
      requireEnv(`${accountPrefix}_CALLBACK_AES_KEY`) || requireEnv("WECOM_CALLBACK_AES_KEY");

  if (corpId && corpSecret && agentIdRaw) {
    return {
      accountId: targetAccountId,
      config: {
        corpId,
        corpSecret,
        agentId: asNumber(agentIdRaw)!,
        callbackToken,
        callbackAesKey,
        webhookPath,
      },
    };
  }

  return null;
}

/** 列出所有已配置的企业微信账户 ID */
export function listWecomAccountIds(cfg: any): string[] {
  const accountIds = new Set<string>(["default"]);
  const channelConfig = getChannelConfig(cfg);

  // 从 channels.wecom.accounts 读取
  if (channelConfig?.accounts) {
    for (const id of Object.keys(channelConfig.accounts)) {
      accountIds.add(id);
    }
  }

  // 从 env.vars 读取（兼容旧配置）
  const envVars: Record<string, string> = (cfg?.env?.vars as Record<string, string>) ?? {};
  for (const key of Object.keys(envVars)) {
    const match = key.match(/^WECOM_([A-Z0-9]+)_CORP_ID$/);
    if (match && match[1] !== "CORP") {
      accountIds.add(match[1].toLowerCase());
    }
  }

  return Array.from(accountIds);
}

/** 获取默认账户 ID */
export function resolveDefaultWecomAccountId(_cfg: any): string {
  return "default";
}
