import { normalizePluginHttpPath } from "openclaw/plugin-sdk";
import { readRequestBody, computeMsgSignature, decryptWecom, parseIncomingXml } from "./crypto.js";
import { resolveWecomConfig } from "./accounts.js";
import { processInboundMessage } from "./process.js";
import type { HttpRequest, HttpResponse } from "./types.js";

/**
 * 注册企业微信 webhook 回调路由。
 * 在 plugin register() 阶段调用。
 */
export function registerWecomWebhook(api: any): void {
  const config = resolveWecomConfig(api.config);
  const webhookPath = config?.config.webhookPath || "/wecom/callback";
  const normalizedPath =
    normalizePluginHttpPath(webhookPath, "/wecom/callback") ?? "/wecom/callback";

  api.registerHttpRoute({
    path: normalizedPath,
    handler: async (req: HttpRequest, res: HttpResponse) => {
      await handleWecomCallback(api, req, res);
    },
  });

  api.logger?.info?.(`wecom: registered webhook at ${normalizedPath}`);
}

/** 处理企业微信回调请求 */
async function handleWecomCallback(
  api: any,
  req: HttpRequest,
  res: HttpResponse,
): Promise<void> {
  const config = resolveWecomConfig(api.config);
  const token = config?.config.callbackToken;
  const aesKey = config?.config.callbackAesKey;

  const url = new URL(req.url ?? "/", "http://localhost");
  const msg_signature = url.searchParams.get("msg_signature") ?? "";
  const timestamp = url.searchParams.get("timestamp") ?? "";
  const nonce = url.searchParams.get("nonce") ?? "";
  const echostr = url.searchParams.get("echostr") ?? "";

  // Health check
  if (req.method === "GET" && !echostr) {
    res.statusCode = token && aesKey ? 200 : 500;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end(token && aesKey ? "wecom webhook ok" : "wecom webhook not configured");
    return;
  }

  if (!token || !aesKey) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("WeCom plugin not configured (missing token/aesKey)");
    return;
  }

  // URL verification (GET with echostr)
  if (req.method === "GET") {
    const expected = computeMsgSignature({ token, timestamp, nonce, encrypt: echostr });
    if (!msg_signature || expected !== msg_signature) {
      res.statusCode = 401;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("Invalid signature");
      return;
    }
    const { msg: plainEchostr } = decryptWecom({ aesKey, cipherTextBase64: echostr });
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end(plainEchostr);
    return;
  }

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "GET, POST");
    res.end();
    return;
  }

  // POST: 接收消息
  const rawXml = await readRequestBody(req);
  const incoming = parseIncomingXml(rawXml);
  const encrypt = incoming?.Encrypt;
  if (!encrypt) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("Missing Encrypt");
    return;
  }

  const expected = computeMsgSignature({ token, timestamp, nonce, encrypt });
  if (!msg_signature || expected !== msg_signature) {
    res.statusCode = 401;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("Invalid signature");
    return;
  }

  // ACK quickly (WeCom expects fast response within 5 seconds)
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end("success");

  // 解密并分发消息
  const { msg: decryptedXml } = decryptWecom({ aesKey, cipherTextBase64: encrypt });
  const msgObj = parseIncomingXml(decryptedXml);

  const chatId = msgObj.ChatId || null;
  const isGroupChat = !!chatId;

  api.logger?.info?.(
    `wecom inbound: FromUserName=${msgObj?.FromUserName} MsgType=${msgObj?.MsgType} ChatId=${chatId || "N/A"} Content=${(msgObj?.Content ?? "").slice?.(0, 80)}`,
  );

  const fromUser = msgObj.FromUserName;
  const msgType = msgObj.MsgType;

  // 异步处理消息，不阻塞响应
  const dispatch = (params: Record<string, any>) => {
    processInboundMessage({ api, fromUser, msgType, chatId, isGroupChat, ...params }).catch(
      (err: any) => {
        api.logger?.error?.(`wecom: async ${msgType} processing failed: ${err.message}`);
      },
    );
  };

  if (msgType === "text" && msgObj?.Content) {
    dispatch({ content: msgObj.Content });
  } else if (msgType === "image" && msgObj?.MediaId) {
    dispatch({ mediaId: msgObj.MediaId, picUrl: msgObj.PicUrl });
  } else if (msgType === "voice" && msgObj?.MediaId) {
    dispatch({ mediaId: msgObj.MediaId, recognition: msgObj.Recognition });
  } else if (msgType === "video" && msgObj?.MediaId) {
    dispatch({ mediaId: msgObj.MediaId, thumbMediaId: msgObj.ThumbMediaId });
  } else if (msgType === "file" && msgObj?.MediaId) {
    dispatch({ mediaId: msgObj.MediaId, fileName: msgObj.FileName, fileSize: msgObj.FileSize });
  } else if (msgType === "link") {
    dispatch({
      linkTitle: msgObj.Title,
      linkDescription: msgObj.Description,
      linkUrl: msgObj.Url,
      linkPicUrl: msgObj.PicUrl,
    });
  } else {
    api.logger?.info?.(`wecom: ignoring unsupported message type=${msgType}`);
  }
}
