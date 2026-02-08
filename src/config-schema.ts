import { z } from "zod";

/** 单个企业微信账户配置 schema */
const WecomAccountSchema = z.object({
  corpId: z.string().optional(),
  corpSecret: z.string().optional(),
  agentId: z.union([z.string(), z.number()]).optional(),
  callbackToken: z.string().optional(),
  callbackAesKey: z.string().optional(),
  webhookPath: z.string().default("/wecom/callback"),
  enabled: z.boolean().default(true),
  allowFrom: z.array(z.union([z.string(), z.number()])).optional(),
});

/** Cloudflare Tunnel 配置 schema */
const TunnelCloudflareSchema = z.object({
  apiToken: z.string(),
  accountId: z.string(),
  zoneId: z.string(),
  hostname: z.string(),
});

/** Tunnel 配置 schema */
const TunnelSchema = z.object({
  enabled: z.boolean().default(false),
  provider: z.literal("cloudflare").default("cloudflare"),
  cloudflare: TunnelCloudflareSchema.optional(),
  cloudflaredPath: z.string().optional(),
});

/** channels.wecom 配置 schema */
export const WecomConfigSchema = z.object({
  corpId: z.string().optional(),
  corpSecret: z.string().optional(),
  agentId: z.union([z.string(), z.number()]).optional(),
  callbackToken: z.string().optional(),
  callbackAesKey: z.string().optional(),
  webhookPath: z.string().default("/wecom/callback"),
  enabled: z.boolean().default(true),
  allowFrom: z.array(z.union([z.string(), z.number()])).optional(),
  accounts: z.record(z.string(), WecomAccountSchema).optional(),
  tunnel: TunnelSchema.optional(),
});

export type WecomConfig = z.infer<typeof WecomConfigSchema>;
