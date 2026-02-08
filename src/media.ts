import type { AccessTokenCache } from "./types.js";

// ──────────────────────────────────────────────────────────────────
// access_token 管理（支持多账户隔离）
// ──────────────────────────────────────────────────────────────────

const accessTokenCaches = new Map<string, AccessTokenCache>();

/** 获取企业微信 access_token（自动缓存和并发安全） */
export async function getWecomAccessToken(params: {
  corpId: string;
  corpSecret: string;
}): Promise<string> {
  const { corpId, corpSecret } = params;
  const cacheKey = corpId;
  let cache = accessTokenCaches.get(cacheKey);

  if (!cache) {
    cache = { token: null, expiresAt: 0, refreshPromise: null };
    accessTokenCaches.set(cacheKey, cache);
  }

  const now = Date.now();
  if (cache.token && cache.expiresAt > now + 60_000) {
    return cache.token;
  }

  // 如果已有刷新在进行中，等待它完成
  if (cache.refreshPromise) {
    return cache.refreshPromise;
  }

  cache.refreshPromise = (async () => {
    try {
      const tokenUrl = `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${encodeURIComponent(corpId)}&corpsecret=${encodeURIComponent(corpSecret)}`;
      const tokenRes = await fetch(tokenUrl);
      const tokenJson = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
      if (!tokenJson?.access_token) {
        throw new Error(`WeCom gettoken failed: ${JSON.stringify(tokenJson)}`);
      }

      cache!.token = tokenJson.access_token;
      cache!.expiresAt = Date.now() + (tokenJson.expires_in || 7200) * 1000;

      return cache!.token;
    } finally {
      cache!.refreshPromise = null;
    }
  })();

  return cache.refreshPromise;
}

// ──────────────────────────────────────────────────────────────────
// 媒体上传 / 下载
// ──────────────────────────────────────────────────────────────────

/** 上传临时素材到企业微信 */
export async function uploadWecomMedia(params: {
  corpId: string;
  corpSecret: string;
  type: string;
  buffer: Buffer;
  filename: string;
}): Promise<string> {
  const { corpId, corpSecret, type, buffer, filename } = params;
  const accessToken = await getWecomAccessToken({ corpId, corpSecret });
  const uploadUrl = `https://qyapi.weixin.qq.com/cgi-bin/media/upload?access_token=${encodeURIComponent(accessToken)}&type=${encodeURIComponent(type)}`;

  // 构建 multipart/form-data
  const boundary = "----WecomMediaUpload" + Date.now();
  const header = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="media"; filename="${filename}"\r\n` +
      `Content-Type: application/octet-stream\r\n\r\n`,
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  const body = Buffer.concat([header, buffer, footer]);

  const res = await fetch(uploadUrl, {
    method: "POST",
    headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
    body,
  });

  const json = (await res.json()) as { errcode: number; media_id?: string };
  if (json.errcode !== 0) {
    throw new Error(`WeCom media upload failed: ${JSON.stringify(json)}`);
  }

  return json.media_id!;
}

/** 下载企业微信媒体文件 */
export async function downloadWecomMedia(params: {
  corpId: string;
  corpSecret: string;
  mediaId: string;
}): Promise<{ buffer: Buffer; contentType: string }> {
  const { corpId, corpSecret, mediaId } = params;
  const accessToken = await getWecomAccessToken({ corpId, corpSecret });
  const mediaUrl = `https://qyapi.weixin.qq.com/cgi-bin/media/get?access_token=${encodeURIComponent(accessToken)}&media_id=${encodeURIComponent(mediaId)}`;

  const res = await fetch(mediaUrl);
  if (!res.ok) {
    throw new Error(`Failed to download media: ${res.status}`);
  }

  const contentType = res.headers.get("content-type") || "";

  // 如果返回 JSON，说明有错误
  if (contentType.includes("application/json")) {
    const json = await res.json();
    throw new Error(`WeCom media download failed: ${JSON.stringify(json)}`);
  }

  const buffer = await res.arrayBuffer();
  return { buffer: Buffer.from(buffer), contentType };
}

/** 从 URL 下载媒体文件 */
export async function fetchMediaFromUrl(url: string): Promise<{ buffer: Buffer; contentType: string }> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch media from URL: ${res.status}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  const contentType = res.headers.get("content-type") || "application/octet-stream";
  return { buffer, contentType };
}
