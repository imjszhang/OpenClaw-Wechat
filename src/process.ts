import { writeFile, unlink, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { resolveWecomConfig } from "./accounts.js";
import { COMMANDS } from "./commands.js";
import { downloadWecomMedia, fetchMediaFromUrl } from "./media.js";
import { sendWecomText } from "./send.js";
import { markdownToWecomText } from "./text.js";
import { getWecomRuntime } from "./runtime.js";
import type { InboundMessageParams } from "./types.js";

/** 临时文件目录 */
const TEMP_DIR = join(tmpdir(), "openclaw-wecom");

/**
 * 异步处理入站消息 — 使用 gateway 内部 agent runtime API 调度 AI 回复。
 * 此函数在 webhook ACK 之后异步执行，不阻塞 HTTP 响应。
 */
export async function processInboundMessage(params: InboundMessageParams): Promise<void> {
  const {
    api,
    fromUser,
    content,
    msgType,
    mediaId,
    picUrl,
    recognition,
    fileName,
    fileSize,
    linkTitle,
    linkDescription,
    linkUrl,
    chatId,
    isGroupChat,
  } = params;

  const config = resolveWecomConfig(api.config);
  const cfg = api.config;
  const runtime = getWecomRuntime();

  if (!config?.config.corpId || !config?.config.corpSecret || !config?.config.agentId) {
    api.logger?.warn?.("wecom: not configured (check channels.wecom in config)");
    return;
  }

  const { corpId, corpSecret, agentId } = config.config;

  try {
    // 会话 ID
    const sessionId = isGroupChat
      ? `wecom:group:${chatId}`.toLowerCase()
      : `wecom:${fromUser}`.toLowerCase();
    api.logger?.info?.(
      `wecom: processing ${msgType} message for session ${sessionId}${isGroupChat ? " (group)" : ""}`,
    );

    // 命令检测（仅对文本消息）
    if (msgType === "text" && content?.startsWith("/")) {
      const commandKey = content.split(/\s+/)[0].toLowerCase();
      const handler = COMMANDS[commandKey];
      if (handler) {
        api.logger?.info?.(`wecom: handling command ${commandKey}`);
        await handler({ api, fromUser, corpId, corpSecret, agentId, chatId, isGroupChat });
        return;
      }
    }

    let messageText = content || "";

    // ── 处理图片消息 ──
    let imageTempPath: string | null = null;
    if (msgType === "image" && mediaId) {
      api.logger?.info?.(`wecom: downloading image mediaId=${mediaId}`);
      try {
        const { buffer, contentType } = await downloadWecomMedia({ corpId, corpSecret, mediaId });
        const ext = contentType.includes("png") ? "png" : contentType.includes("gif") ? "gif" : "jpg";
        await mkdir(TEMP_DIR, { recursive: true });
        imageTempPath = join(TEMP_DIR, `image-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`);
        await writeFile(imageTempPath, buffer);
        messageText = `[用户发送了一张图片，已保存到: ${imageTempPath}]\n\n请使用 Read 工具查看这张图片并描述内容。`;
        api.logger?.info?.(`wecom: image saved to ${imageTempPath}, size=${buffer.length}`);
      } catch (downloadErr: any) {
        api.logger?.warn?.(`wecom: image download failed: ${downloadErr.message}`);
        // 降级：尝试 PicUrl
        if (picUrl) {
          try {
            const { buffer, contentType } = await fetchMediaFromUrl(picUrl);
            const ext = contentType.includes("png") ? "png" : "jpg";
            await mkdir(TEMP_DIR, { recursive: true });
            imageTempPath = join(TEMP_DIR, `image-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`);
            await writeFile(imageTempPath, buffer);
            messageText = `[用户发送了一张图片，已保存到: ${imageTempPath}]\n\n请使用 Read 工具查看这张图片并描述内容。`;
          } catch {
            messageText = "[用户发送了一张图片，但下载失败]\n\n请告诉用户图片处理暂时不可用。";
          }
        } else {
          messageText = "[用户发送了一张图片，但下载失败]\n\n请告诉用户图片处理暂时不可用。";
        }
      }
    }

    // ── 处理语音消息 ──
    if (msgType === "voice" && mediaId) {
      api.logger?.info?.(`wecom: received voice message mediaId=${mediaId}`);
      if (recognition) {
        messageText = `[语音消息] ${recognition}`;
      } else {
        messageText = "[用户发送了一条语音消息]\n\n请告诉用户目前暂不支持语音消息，建议发送文字消息。";
      }
    }

    // ── 处理视频消息 ──
    if (msgType === "video" && mediaId) {
      api.logger?.info?.(`wecom: received video message mediaId=${mediaId}`);
      try {
        const { buffer } = await downloadWecomMedia({ corpId, corpSecret, mediaId });
        await mkdir(TEMP_DIR, { recursive: true });
        const videoTempPath = join(TEMP_DIR, `video-${Date.now()}-${Math.random().toString(36).slice(2)}.mp4`);
        await writeFile(videoTempPath, buffer);
        messageText = `[用户发送了一个视频文件，已保存到: ${videoTempPath}]\n\n请告知用户您已收到视频。`;
      } catch (downloadErr: any) {
        api.logger?.warn?.(`wecom: video download failed: ${downloadErr.message}`);
        messageText = "[用户发送了一个视频，但下载失败]\n\n请告诉用户视频处理暂时不可用。";
      }
    }

    // ── 处理文件消息 ──
    if (msgType === "file" && mediaId) {
      api.logger?.info?.(`wecom: received file, fileName=${fileName}, size=${fileSize}`);
      try {
        const { buffer } = await downloadWecomMedia({ corpId, corpSecret, mediaId });
        const safeFileName = fileName || `file-${Date.now()}.bin`;
        await mkdir(TEMP_DIR, { recursive: true });
        const fileTempPath = join(TEMP_DIR, `${Date.now()}-${safeFileName}`);
        await writeFile(fileTempPath, buffer);

        const readableTypes = [".txt", ".md", ".json", ".xml", ".csv", ".log", ".pdf"];
        const isReadable = readableTypes.some((t) => safeFileName.toLowerCase().endsWith(t));
        messageText = isReadable
          ? `[用户发送了一个文件: ${safeFileName}，已保存到: ${fileTempPath}]\n\n请使用 Read 工具查看这个文件的内容。`
          : `[用户发送了一个文件: ${safeFileName}，大小: ${fileSize || buffer.length} 字节，已保存到: ${fileTempPath}]\n\n请告知用户您已收到文件。`;
      } catch (downloadErr: any) {
        api.logger?.warn?.(`wecom: file download failed: ${downloadErr.message}`);
        messageText = `[用户发送了一个文件${fileName ? `: ${fileName}` : ""}，但下载失败]\n\n请告诉用户文件处理暂时不可用。`;
      }
    }

    // ── 处理链接消息 ──
    if (msgType === "link") {
      api.logger?.info?.(`wecom: received link, title=${linkTitle}, url=${linkUrl}`);
      messageText = `[用户分享了一个链接]\n标题: ${linkTitle || "(无标题)"}\n描述: ${linkDescription || "(无描述)"}\n链接: ${linkUrl || "(无链接)"}\n\n请根据链接内容回复用户。如需要，可以使用 WebFetch 工具获取链接内容。`;
    }

    if (!messageText) {
      api.logger?.warn?.("wecom: empty message content");
      return;
    }

    // ── 获取路由和 storePath ──
    const route = runtime.channel.routing.resolveAgentRoute({
      cfg,
      sessionKey: sessionId,
      channel: "wecom",
      accountId: config.accountId || "default",
    });

    const storePath = runtime.channel.session.resolveStorePath(cfg.session?.store, {
      agentId: route.agentId,
    });

    // ── 格式化消息体 ──
    const envelopeOptions = runtime.channel.reply.resolveEnvelopeFormatOptions(cfg);
    const body = runtime.channel.reply.formatInboundEnvelope({
      channel: "WeCom",
      from: fromUser,
      timestamp: Date.now(),
      body: messageText,
      chatType: isGroupChat ? "group" : "direct",
      sender: { name: fromUser, id: fromUser },
      ...envelopeOptions,
    });

    // ── 构建 Session 上下文 ──
    const ctxPayload = {
      Body: body,
      RawBody: content || "",
      From: isGroupChat ? `wecom:group:${chatId}` : `wecom:${fromUser}`,
      To: `wecom:${fromUser}`,
      SessionKey: sessionId,
      AccountId: config.accountId || "default",
      ChatType: isGroupChat ? "group" : "direct",
      ConversationLabel: fromUser,
      SenderName: fromUser,
      SenderId: fromUser,
      Provider: "wecom",
      Surface: "wecom",
      MessageSid: `wecom-${Date.now()}`,
      Timestamp: Date.now(),
      OriginatingChannel: "wecom",
      OriginatingTo: `wecom:${fromUser}`,
    };

    // ── 记录会话 ──
    await runtime.channel.session.recordInboundSession({
      storePath,
      sessionKey: sessionId,
      ctx: ctxPayload,
      updateLastRoute: !isGroupChat
        ? {
            sessionKey: sessionId,
            channel: "wecom",
            to: fromUser,
            accountId: config.accountId || "default",
          }
        : undefined,
      onRecordError: (err: any) => {
        api.logger?.warn?.(`wecom: failed to record session: ${err}`);
      },
    });
    api.logger?.info?.(`wecom: session registered for ${sessionId}`);

    // ── 记录渠道活动 ──
    runtime.channel.activity.record({
      channel: "wecom",
      accountId: config.accountId || "default",
      direction: "inbound",
    });

    api.logger?.info?.(`wecom: dispatching message via agent runtime for session ${sessionId}`);

    // ── 调度 AI 回复 ──
    try {
      await runtime.channel.reply.dispatchReplyWithBufferedBlockDispatcher({
        ctx: ctxPayload,
        cfg,
        dispatcherOptions: {
          deliver: async (payload: any, info: any) => {
            if (payload.text) {
              api.logger?.info?.(
                `wecom: delivering ${info.kind} reply, length=${payload.text.length}`,
              );
              const formattedReply = markdownToWecomText(payload.text);
              await sendWecomText({
                corpId,
                corpSecret,
                agentId,
                toUser: fromUser,
                text: formattedReply,
                logger: api.logger,
              });
              api.logger?.info?.(
                `wecom: sent AI reply to ${fromUser}: ${formattedReply.slice(0, 50)}...`,
              );
            }
          },
          onError: (err: any, info: any) => {
            api.logger?.error?.(`wecom: ${info.kind} reply failed: ${String(err)}`);
          },
        },
        replyOptions: {
          // 禁用流式响应，因为企业微信不支持编辑消息
          disableBlockStreaming: true,
        },
      });
    } finally {
      // 清理临时图片文件
      if (imageTempPath) {
        unlink(imageTempPath).catch(() => {});
      }
    }
  } catch (err: any) {
    api.logger?.error?.(`wecom: failed to process message: ${err.message}`);
    api.logger?.error?.(`wecom: stack trace: ${err.stack}`);

    // 发送错误提示给用户
    try {
      await sendWecomText({
        corpId,
        corpSecret,
        agentId,
        toUser: fromUser,
        text: `抱歉，处理您的消息时出现错误，请稍后重试。\n错误: ${err.message?.slice(0, 100) || "未知错误"}`,
        logger: api.logger,
      });
    } catch (sendErr: any) {
      api.logger?.error?.(`wecom: failed to send error message: ${sendErr.message}`);
    }
  }
}
