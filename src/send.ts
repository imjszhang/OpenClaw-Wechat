import { apiLimiter } from "./rate-limiter.js";
import { getWecomAccessToken } from "./media.js";
import { splitWecomText, getByteLength, sleep } from "./text.js";
import type { WecomLogger } from "./types.js";

// ──────────────────────────────────────────────────────────────────
// 文本消息
// ──────────────────────────────────────────────────────────────────

/** 发送单条文本消息（内部，带限流） */
async function sendWecomTextSingle(params: {
  corpId: string;
  corpSecret: string;
  agentId: number;
  toUser: string;
  text: string;
}): Promise<void> {
  const { corpId, corpSecret, agentId, toUser, text } = params;
  await apiLimiter.execute(async () => {
    const accessToken = await getWecomAccessToken({ corpId, corpSecret });
    const sendUrl = `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${encodeURIComponent(accessToken)}`;
    const body = {
      touser: toUser,
      msgtype: "text",
      agentid: agentId,
      text: { content: text },
      safe: 0,
    };
    const sendRes = await fetch(sendUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const sendJson = (await sendRes.json()) as { errcode?: number };
    if (sendJson?.errcode !== 0) {
      throw new Error(`WeCom message/send failed: ${JSON.stringify(sendJson)}`);
    }
  });
}

/** 发送文本消息（支持自动分段） */
export async function sendWecomText(params: {
  corpId: string;
  corpSecret: string;
  agentId: number;
  toUser: string;
  text: string;
  logger?: WecomLogger;
}): Promise<void> {
  const { corpId, corpSecret, agentId, toUser, text, logger } = params;
  const chunks = splitWecomText(text);

  logger?.info?.(`wecom: splitting message into ${chunks.length} chunks, total bytes=${getByteLength(text)}`);

  for (let i = 0; i < chunks.length; i++) {
    logger?.info?.(`wecom: sending chunk ${i + 1}/${chunks.length}, bytes=${getByteLength(chunks[i])}`);
    await sendWecomTextSingle({ corpId, corpSecret, agentId, toUser, text: chunks[i] });
    // 分段发送时添加间隔，避免触发限流
    if (i < chunks.length - 1) {
      await sleep(300);
    }
  }
}

// ──────────────────────────────────────────────────────────────────
// 图片消息
// ──────────────────────────────────────────────────────────────────

/** 发送图片消息（带限流） */
export async function sendWecomImage(params: {
  corpId: string;
  corpSecret: string;
  agentId: number;
  toUser: string;
  mediaId: string;
}): Promise<void> {
  const { corpId, corpSecret, agentId, toUser, mediaId } = params;
  await apiLimiter.execute(async () => {
    const accessToken = await getWecomAccessToken({ corpId, corpSecret });
    const sendUrl = `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${encodeURIComponent(accessToken)}`;
    const body = {
      touser: toUser,
      msgtype: "image",
      agentid: agentId,
      image: { media_id: mediaId },
      safe: 0,
    };
    const sendRes = await fetch(sendUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const sendJson = (await sendRes.json()) as { errcode?: number };
    if (sendJson?.errcode !== 0) {
      throw new Error(`WeCom image send failed: ${JSON.stringify(sendJson)}`);
    }
  });
}

// ──────────────────────────────────────────────────────────────────
// 视频消息
// ──────────────────────────────────────────────────────────────────

/** 发送视频消息（带限流） */
export async function sendWecomVideo(params: {
  corpId: string;
  corpSecret: string;
  agentId: number;
  toUser: string;
  mediaId: string;
  title?: string;
  description?: string;
}): Promise<void> {
  const { corpId, corpSecret, agentId, toUser, mediaId, title, description } = params;
  await apiLimiter.execute(async () => {
    const accessToken = await getWecomAccessToken({ corpId, corpSecret });
    const sendUrl = `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${encodeURIComponent(accessToken)}`;
    const body = {
      touser: toUser,
      msgtype: "video",
      agentid: agentId,
      video: {
        media_id: mediaId,
        ...(title ? { title } : {}),
        ...(description ? { description } : {}),
      },
      safe: 0,
    };
    const sendRes = await fetch(sendUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const sendJson = (await sendRes.json()) as { errcode?: number };
    if (sendJson?.errcode !== 0) {
      throw new Error(`WeCom video send failed: ${JSON.stringify(sendJson)}`);
    }
  });
}

// ──────────────────────────────────────────────────────────────────
// 文件消息
// ──────────────────────────────────────────────────────────────────

/** 发送文件消息（带限流） */
export async function sendWecomFile(params: {
  corpId: string;
  corpSecret: string;
  agentId: number;
  toUser: string;
  mediaId: string;
}): Promise<void> {
  const { corpId, corpSecret, agentId, toUser, mediaId } = params;
  await apiLimiter.execute(async () => {
    const accessToken = await getWecomAccessToken({ corpId, corpSecret });
    const sendUrl = `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${encodeURIComponent(accessToken)}`;
    const body = {
      touser: toUser,
      msgtype: "file",
      agentid: agentId,
      file: { media_id: mediaId },
      safe: 0,
    };
    const sendRes = await fetch(sendUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const sendJson = (await sendRes.json()) as { errcode?: number };
    if (sendJson?.errcode !== 0) {
      throw new Error(`WeCom file send failed: ${JSON.stringify(sendJson)}`);
    }
  });
}
