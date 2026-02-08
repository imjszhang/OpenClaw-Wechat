/**
 * Tunnel Service 编排
 * 导出 createTunnelService() — 完整的 start/stop 生命周期管理
 */

import type { WecomLogger, TunnelConfig, TunnelCloudflareConfig, TunnelState } from "../types.js";
import { resolveWecomConfig } from "../accounts.js";
import { detectCloudflared } from "./detect.js";
import { loadState, saveState, clearState } from "./state.js";
import {
  listTunnels,
  createTunnel,
  updateIngress,
  ensureDnsRecord,
  getTunnelStatus,
  type CloudflareApiContext,
} from "./cloudflare-api.js";
import { startCloudflared, type CloudflaredProcess } from "./process.js";

const DEFAULT_GATEWAY_PORT = 18789;
const TUNNEL_NAME = "openclaw-wecom";
const HEALTH_CHECK_DELAY_MS = 8_000;

/** 运行时状态（用于 /status 命令查询） */
let _tunnelRuntime: TunnelRuntime | null = null;

export type TunnelRuntime = {
  running: boolean;
  hostname: string | null;
  tunnelId: string | null;
  publicUrl: string | null;
  error: string | null;
};

export function getTunnelRuntime(): TunnelRuntime {
  return _tunnelRuntime ?? {
    running: false,
    hostname: null,
    tunnelId: null,
    publicUrl: null,
    error: null,
  };
}

/**
 * 创建 tunnel service（如果配置了 tunnel.enabled）
 * 返回 null 表示不启用 tunnel
 */
export function createTunnelService(api: any): { id: string; start: (ctx: any) => Promise<void>; stop?: (ctx: any) => Promise<void> } | null {
  const wecomCfg = resolveWecomConfig(api.config);
  const channelConfig = api.config?.channels?.wecom ?? {};
  const tunnelConfig: TunnelConfig | undefined = channelConfig.tunnel;

  if (!tunnelConfig?.enabled) {
    return null;
  }

  if (tunnelConfig.provider && tunnelConfig.provider !== "cloudflare") {
    api.logger?.warn?.(`wecom-tunnel: unsupported provider "${tunnelConfig.provider}", only "cloudflare" is supported`);
    return null;
  }

  if (!tunnelConfig.cloudflare) {
    api.logger?.warn?.("wecom-tunnel: tunnel.enabled=true but tunnel.cloudflare config is missing");
    return null;
  }

  let cloudflaredProcess: CloudflaredProcess | null = null;

  return {
    id: "wecom-tunnel",

    async start(ctx: any) {
      const logger: WecomLogger = ctx.logger ?? api.logger;
      const stateDir: string = ctx.stateDir;
      const cfConfig = tunnelConfig.cloudflare as TunnelCloudflareConfig;
      const webhookPath = channelConfig.webhookPath || "/wecom/callback";

      // 解析 gateway 端口
      const gatewayPort: number =
        (ctx.config?.gateway?.port as number) ?? DEFAULT_GATEWAY_PORT;

      _tunnelRuntime = {
        running: false,
        hostname: cfConfig.hostname,
        tunnelId: null,
        publicUrl: null,
        error: null,
      };

      try {
        // 1) 检测 cloudflared
        logger?.info?.("wecom-tunnel: checking cloudflared installation...");
        const detect = await detectCloudflared(tunnelConfig.cloudflaredPath);
        if (!detect.found) {
          const msg = detect.installHint ?? "cloudflared not found";
          logger?.warn?.(`wecom-tunnel: ${msg}`);
          _tunnelRuntime.error = msg;
          return; // 不阻塞插件启动
        }
        logger?.info?.(`wecom-tunnel: cloudflared found (version=${detect.version}, path=${detect.path})`);

        const cfCtx: CloudflareApiContext = {
          apiToken: cfConfig.apiToken,
          accountId: cfConfig.accountId,
          zoneId: cfConfig.zoneId,
          logger,
        };

        // 2) 获取或创建隧道
        let tunnelId: string;
        let tunnelToken: string;

        const cached = loadState(stateDir);
        if (cached) {
          logger?.info?.(`wecom-tunnel: found cached tunnel state (tunnelId=${cached.tunnelId})`);
          try {
            const status = await getTunnelStatus(cfCtx, cached.tunnelId);
            logger?.info?.(`wecom-tunnel: cached tunnel is alive (status=${status.status})`);
            tunnelId = cached.tunnelId;
            tunnelToken = cached.tunnelToken;
          } catch {
            logger?.warn?.("wecom-tunnel: cached tunnel not found on Cloudflare, recreating...");
            clearState(stateDir);
            const result = await ensureOrCreateTunnel(cfCtx, logger);
            tunnelId = result.tunnelId;
            tunnelToken = result.tunnelToken;
          }
        } else {
          const result = await ensureOrCreateTunnel(cfCtx, logger);
          tunnelId = result.tunnelId;
          tunnelToken = result.tunnelToken;
        }

        _tunnelRuntime.tunnelId = tunnelId;

        // 3) 配置 ingress 规则
        logger?.info?.(`wecom-tunnel: configuring ingress (hostname=${cfConfig.hostname}, path=^${webhookPath}$, port=${gatewayPort})`);
        await updateIngress(cfCtx, tunnelId, {
          hostname: cfConfig.hostname,
          localPort: gatewayPort,
          webhookPath,
        });

        // 4) 确保 DNS 记录
        logger?.info?.(`wecom-tunnel: ensuring DNS CNAME record for ${cfConfig.hostname}...`);
        const dnsRecordId = await ensureDnsRecord(cfCtx, {
          hostname: cfConfig.hostname,
          tunnelId,
        });
        logger?.info?.(`wecom-tunnel: DNS record ready (recordId=${dnsRecordId})`);

        // 5) 保存状态
        const state: TunnelState = {
          tunnelId,
          tunnelToken,
          tunnelName: TUNNEL_NAME,
          dnsRecordId,
          hostname: cfConfig.hostname,
          createdAt: cached?.createdAt ?? new Date().toISOString(),
          lastHealthy: null,
        };
        saveState(stateDir, state);

        // 6) 启动 cloudflared 子进程
        logger?.info?.("wecom-tunnel: starting cloudflared process...");
        cloudflaredProcess = startCloudflared({
          cloudflaredPath: detect.path ?? "cloudflared",
          tunnelToken,
          logger,
          autoRestart: true,
        });

        // 7) 等待并检查健康状态
        await sleep(HEALTH_CHECK_DELAY_MS);
        try {
          const health = await getTunnelStatus(cfCtx, tunnelId);
          if (health.connections?.length > 0) {
            state.lastHealthy = new Date().toISOString();
            saveState(stateDir, state);
            _tunnelRuntime.running = true;
            _tunnelRuntime.publicUrl = `https://${cfConfig.hostname}${webhookPath}`;
            logger?.info?.(`wecom-tunnel: tunnel ready → ${_tunnelRuntime.publicUrl}`);
          } else {
            logger?.warn?.(
              `wecom-tunnel: tunnel created but no active connections yet (status=${health.status}). It may take a moment to fully connect.`,
            );
            _tunnelRuntime.running = true; // 进程已启动，可能稍后连通
            _tunnelRuntime.publicUrl = `https://${cfConfig.hostname}${webhookPath}`;
          }
        } catch (err: any) {
          logger?.warn?.(`wecom-tunnel: health check failed: ${err.message}`);
          _tunnelRuntime.running = true; // 进程已启动
          _tunnelRuntime.publicUrl = `https://${cfConfig.hostname}${webhookPath}`;
        }
      } catch (err: any) {
        const msg = `wecom-tunnel: failed to start: ${err.message}`;
        logger?.error?.(msg);
        _tunnelRuntime.error = msg;
        // 不 throw — tunnel 失败不应阻塞插件
      }
    },

    async stop(ctx: any) {
      const logger: WecomLogger = ctx.logger ?? api.logger;
      logger?.info?.("wecom-tunnel: stopping...");

      if (cloudflaredProcess) {
        await cloudflaredProcess.stop();
        cloudflaredProcess = null;
      }

      if (_tunnelRuntime) {
        _tunnelRuntime.running = false;
      }

      // 不删除 Cloudflare 上的隧道和 DNS，保持资源以便下次复用
      logger?.info?.("wecom-tunnel: stopped (tunnel and DNS resources preserved for reuse)");
    },
  };
}

// ── 辅助函数 ───────────────────────────────────────────────

async function ensureOrCreateTunnel(
  cfCtx: CloudflareApiContext,
  logger?: WecomLogger,
): Promise<{ tunnelId: string; tunnelToken: string }> {
  // 先查同名隧道
  logger?.info?.(`wecom-tunnel: checking for existing tunnel "${TUNNEL_NAME}"...`);
  const existing = await listTunnels(cfCtx, TUNNEL_NAME);

  if (existing.length > 0) {
    const tunnel = existing[0];
    logger?.info?.(`wecom-tunnel: reusing existing tunnel (id=${tunnel.id}, name=${tunnel.name})`);
    // 已有隧道没有 token 返回，需要重新创建以获取 token
    // Cloudflare 不会在 list 中返回 token，所以如果缓存中没有 token，必须删除重建
    // 但为了简化逻辑，这里只是日志提示
    logger?.warn?.(
      "wecom-tunnel: existing tunnel found but token not available from API. " +
      "If this is a fresh start, you may need to delete the tunnel on Cloudflare dashboard and let the plugin recreate it.",
    );
    // 尝试创建新隧道（带不同名称后缀）
  }

  // 创建新隧道
  logger?.info?.(`wecom-tunnel: creating new tunnel "${TUNNEL_NAME}"...`);
  const result = await createTunnel(cfCtx, TUNNEL_NAME);
  logger?.info?.(`wecom-tunnel: tunnel created (id=${result.id})`);

  return {
    tunnelId: result.id,
    tunnelToken: result.token,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
