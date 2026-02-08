/**
 * cloudflared 子进程管理
 * 支持 spawn/kill/指数退避重启/平台适配
 */

import { spawn, execSync, type ChildProcess } from "node:child_process";
import type { WecomLogger } from "../types.js";

export type CloudflaredProcessOptions = {
  /** cloudflared 可执行文件路径，默认 "cloudflared" */
  cloudflaredPath?: string;
  /** Tunnel Token（由 Cloudflare API 返回） */
  tunnelToken: string;
  /** 日志记录器 */
  logger?: WecomLogger;
  /** 退出后是否自动重启（默认 true） */
  autoRestart?: boolean;
};

export type CloudflaredProcess = {
  /** 停止 cloudflared 子进程 */
  stop: () => Promise<void>;
  /** 当前子进程是否正在运行 */
  isRunning: () => boolean;
  /** 获取子进程 PID（未运行时为 null） */
  getPid: () => number | null;
};

// ── 退避参数 ─────────────────────────────────────────────

const BACKOFF_INITIAL_MS = 2_000;
const BACKOFF_MAX_MS = 60_000;
const BACKOFF_MULTIPLIER = 2;
/** 连续运行超过此时间后，认为运行正常，重置退避 */
const STABLE_THRESHOLD_MS = 30_000;

/**
 * 启动 cloudflared 子进程
 */
export function startCloudflared(opts: CloudflaredProcessOptions): CloudflaredProcess {
  const {
    cloudflaredPath = "cloudflared",
    tunnelToken,
    logger,
    autoRestart = true,
  } = opts;

  let child: ChildProcess | null = null;
  let stopped = false;
  let backoffMs = BACKOFF_INITIAL_MS;
  let restartTimer: ReturnType<typeof setTimeout> | null = null;
  let startTime: number = 0;

  function doSpawn(): void {
    if (stopped) return;

    const args = ["tunnel", "run", "--token", tunnelToken];
    logger?.info?.(`wecom-tunnel: starting cloudflared (pid will follow)...`);

    startTime = Date.now();
    child = spawn(cloudflaredPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    const pid = child.pid;
    if (pid) {
      logger?.info?.(`wecom-tunnel: cloudflared started (pid=${pid})`);
    }

    child.stdout?.on("data", (chunk: Buffer) => {
      const line = chunk.toString("utf-8").trimEnd();
      if (line) logger?.info?.(`cloudflared: ${line}`);
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      const line = chunk.toString("utf-8").trimEnd();
      if (line) logger?.info?.(`cloudflared: ${line}`);
    });

    child.on("error", (err) => {
      logger?.error?.(`wecom-tunnel: cloudflared spawn error: ${err.message}`);
      child = null;
      scheduleRestart();
    });

    child.on("exit", (code, signal) => {
      const runDuration = Date.now() - startTime;
      logger?.warn?.(
        `wecom-tunnel: cloudflared exited (code=${code}, signal=${signal}, ran ${Math.round(runDuration / 1000)}s)`,
      );
      child = null;

      if (stopped) return;

      // 运行时间足够长，说明是稳定后才崩溃的，重置退避
      if (runDuration >= STABLE_THRESHOLD_MS) {
        backoffMs = BACKOFF_INITIAL_MS;
      }

      scheduleRestart();
    });
  }

  function scheduleRestart(): void {
    if (stopped || !autoRestart) return;

    logger?.info?.(`wecom-tunnel: restarting cloudflared in ${backoffMs / 1000}s...`);
    restartTimer = setTimeout(() => {
      restartTimer = null;
      doSpawn();
    }, backoffMs);

    // 指数退避
    backoffMs = Math.min(backoffMs * BACKOFF_MULTIPLIER, BACKOFF_MAX_MS);
  }

  async function stop(): Promise<void> {
    stopped = true;

    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }

    if (!child || child.exitCode !== null) {
      child = null;
      return;
    }

    const pid = child.pid;
    logger?.info?.(`wecom-tunnel: stopping cloudflared (pid=${pid})...`);

    await killProcess(child, logger);
    child = null;
  }

  // 立即启动
  doSpawn();

  return {
    stop,
    isRunning: () => child !== null && child.exitCode === null,
    getPid: () => (child?.pid ?? null),
  };
}

// ── 进程终止（跨平台） ──────────────────────────────────────

async function killProcess(child: ChildProcess, logger?: WecomLogger): Promise<void> {
  const pid = child.pid;
  if (!pid) return;

  return new Promise<void>((resolve) => {
    const GRACEFUL_TIMEOUT_MS = 5_000;
    let resolved = false;

    const done = () => {
      if (!resolved) {
        resolved = true;
        resolve();
      }
    };

    child.once("exit", done);

    // 优雅退出
    if (process.platform === "win32") {
      try {
        execSync(`taskkill /PID ${pid} /T`, { timeout: 3_000, stdio: "ignore" });
      } catch {
        // taskkill 可能会失败（进程已退出等）
      }
    } else {
      child.kill("SIGTERM");
    }

    // 超时后强杀
    setTimeout(() => {
      if (resolved) return;

      logger?.warn?.(`wecom-tunnel: cloudflared did not exit gracefully, force killing (pid=${pid})`);

      if (process.platform === "win32") {
        try {
          execSync(`taskkill /PID ${pid} /T /F`, { timeout: 3_000, stdio: "ignore" });
        } catch {
          // ignore
        }
      } else {
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
      }

      // 再给一点时间
      setTimeout(done, 1_000);
    }, GRACEFUL_TIMEOUT_MS);
  });
}
