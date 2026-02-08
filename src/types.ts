import type { IncomingMessage, ServerResponse } from "node:http";

/** 企业微信单账户配置 */
export type WecomAccountConfig = {
  corpId: string;
  corpSecret: string;
  agentId: number;
  callbackToken?: string;
  callbackAesKey?: string;
  webhookPath?: string;
  enabled?: boolean;
};

/** 已解析的账户对象（传给 ChannelConfigAdapter） */
export type ResolvedWecomAccount = {
  accountId: string;
  config: WecomAccountConfig;
};

/** Cloudflare Tunnel 配置 */
export type TunnelCloudflareConfig = {
  apiToken: string;
  accountId: string;
  zoneId: string;
  hostname: string;
};

/** Tunnel 配置 */
export type TunnelConfig = {
  enabled?: boolean;
  provider?: "cloudflare";
  cloudflare?: TunnelCloudflareConfig;
  cloudflaredPath?: string;
};

/** Tunnel 持久化状态 */
export type TunnelState = {
  tunnelId: string;
  tunnelToken: string;
  tunnelName: string;
  dnsRecordId: string | null;
  hostname: string;
  createdAt: string;
  lastHealthy: string | null;
};

/** channels.wecom 配置块 */
export type WecomChannelConfig = {
  corpId?: string;
  corpSecret?: string;
  agentId?: number | string;
  callbackToken?: string;
  callbackAesKey?: string;
  webhookPath?: string;
  enabled?: boolean;
  accounts?: Record<string, WecomAccountConfig>;
  allowFrom?: Array<string | number>;
  tunnel?: TunnelConfig;
};

/** 解密后的企业微信消息 */
export type DecryptedMessage = {
  msg: string;
  corpId: string;
};

/** access_token 缓存项 */
export type AccessTokenCache = {
  token: string | null;
  expiresAt: number;
  refreshPromise: Promise<string> | null;
};

/** 入站消息参数 */
export type InboundMessageParams = {
  api: any;
  fromUser: string;
  content?: string;
  msgType: string;
  mediaId?: string;
  picUrl?: string;
  recognition?: string;
  thumbMediaId?: string;
  fileName?: string;
  fileSize?: string | number;
  linkTitle?: string;
  linkDescription?: string;
  linkUrl?: string;
  linkPicUrl?: string;
  chatId?: string | null;
  isGroupChat?: boolean;
};

/** 命令处理上下文 */
export type CommandContext = {
  api: any;
  fromUser: string;
  corpId: string;
  corpSecret: string;
  agentId: number;
  chatId?: string | null;
  isGroupChat?: boolean;
};

/** 简单 Logger 接口 */
export type WecomLogger = {
  info?: (...args: unknown[]) => void;
  warn?: (...args: unknown[]) => void;
  error?: (...args: unknown[]) => void;
};

/** HTTP 请求/响应 (用于 webhook handler) */
export type HttpRequest = IncomingMessage;
export type HttpResponse = ServerResponse;
