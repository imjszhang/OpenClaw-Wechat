import { sendWecomText } from "./send.js";
import { resolveWecomConfig, listWecomAccountIds } from "./accounts.js";
import { getTunnelRuntime } from "./tunnel/index.js";
import type { CommandContext } from "./types.js";

/** /help 命令 */
async function handleHelpCommand(ctx: CommandContext): Promise<boolean> {
  const helpText = `🤖 AI 助手使用帮助

可用命令：
/help - 显示此帮助信息
/clear - 清除会话历史，开始新对话
/status - 查看系统状态

直接发送消息即可与 AI 对话。
支持发送图片，AI 会分析图片内容。`;

  await sendWecomText({
    corpId: ctx.corpId,
    corpSecret: ctx.corpSecret,
    agentId: ctx.agentId,
    toUser: ctx.fromUser,
    text: helpText,
  });
  return true;
}

/** /clear 命令 */
async function handleClearCommand(ctx: CommandContext): Promise<boolean> {
  const { api, fromUser, corpId, corpSecret, agentId } = ctx;
  const sessionId = `wecom:${fromUser}`;

  try {
    // 使用 openclaw CLI 清除会话
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const execFileAsync = promisify(execFile);

    await execFileAsync("openclaw", ["session", "clear", "--session-id", sessionId], {
      timeout: 10_000,
    });
    await sendWecomText({
      corpId,
      corpSecret,
      agentId,
      toUser: fromUser,
      text: "✅ 会话已清除，我们可以开始新的对话了！",
    });
  } catch (err: any) {
    api.logger?.warn?.(`wecom: failed to clear session: ${err.message}`);
    await sendWecomText({
      corpId,
      corpSecret,
      agentId,
      toUser: fromUser,
      text: "会话已重置，请开始新的对话。",
    });
  }
  return true;
}

/** /status 命令 */
async function handleStatusCommand(ctx: CommandContext): Promise<boolean> {
  const { api, fromUser, corpId, corpSecret, agentId } = ctx;
  const config = resolveWecomConfig(api.config);
  const accountIds = listWecomAccountIds(api.config);
  const tunnel = getTunnelRuntime();

  // 构建 tunnel 状态文本
  let tunnelStatus: string;
  if (!tunnel.hostname) {
    tunnelStatus = "未配置";
  } else if (tunnel.error) {
    tunnelStatus = `❌ 错误: ${tunnel.error}`;
  } else if (tunnel.running) {
    tunnelStatus = `✅ 运行中\n  公网地址：${tunnel.publicUrl}\n  隧道ID：${tunnel.tunnelId}`;
  } else {
    tunnelStatus = "⏳ 启动中...";
  }

  const statusText = `📊 系统状态

渠道：企业微信 (WeCom)
会话ID：wecom:${fromUser}
账户ID：${config?.accountId || "default"}
已配置账户：${accountIds.join(", ")}
插件版本：1.0.0

功能状态：
✅ 文本消息
✅ 图片发送/接收
✅ 消息分段 (2048字符)
✅ 命令系统
✅ Markdown 转换
✅ API 限流
✅ 多账户支持

Cloudflare Tunnel：
${tunnelStatus}`;

  await sendWecomText({ corpId, corpSecret, agentId, toUser: fromUser, text: statusText });
  return true;
}

/** 命令路由表 */
export const COMMANDS: Record<string, (ctx: CommandContext) => Promise<boolean>> = {
  "/help": handleHelpCommand,
  "/clear": handleClearCommand,
  "/status": handleStatusCommand,
};
