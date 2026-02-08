import crypto from "node:crypto";
import { XMLParser, XMLBuilder } from "fast-xml-parser";
import type { DecryptedMessage } from "./types.js";

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  trimValues: true,
  processEntities: false, // 禁用实体处理，防止 XXE 攻击
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const xmlBuilder = new XMLBuilder({ ignoreAttributes: false });

/** 请求体大小限制 (1MB) */
const MAX_REQUEST_BODY_SIZE = 1024 * 1024;

/** 读取 HTTP 请求体 */
export function readRequestBody(
  req: { on: (event: string, cb: (...args: any[]) => void) => void; destroy: () => void },
  maxSize = MAX_REQUEST_BODY_SIZE,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalSize = 0;

    req.on("data", (c: Buffer | string) => {
      const chunk = Buffer.isBuffer(c) ? c : Buffer.from(c);
      totalSize += chunk.length;
      if (totalSize > maxSize) {
        reject(new Error(`Request body too large (limit: ${maxSize} bytes)`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** SHA1 哈希 */
export function sha1(text: string): string {
  return crypto.createHash("sha1").update(text).digest("hex");
}

/** 计算企业微信消息签名 */
export function computeMsgSignature(params: {
  token: string;
  timestamp: string;
  nonce: string;
  encrypt: string;
}): string {
  const arr = [params.token, params.timestamp, params.nonce, params.encrypt]
    .map(String)
    .sort();
  return sha1(arr.join(""));
}

/** 解码 AES Key */
function decodeAesKey(aesKey: string): Buffer {
  const base64 = aesKey.endsWith("=") ? aesKey : `${aesKey}=`;
  return Buffer.from(base64, "base64");
}

/** PKCS7 去填充 */
function pkcs7Unpad(buf: Buffer): Buffer {
  const pad = buf[buf.length - 1];
  if (pad < 1 || pad > 32) return buf;
  return buf.subarray(0, buf.length - pad);
}

/** 解密企业微信消息 */
export function decryptWecom(params: {
  aesKey: string;
  cipherTextBase64: string;
}): DecryptedMessage {
  const key = decodeAesKey(params.aesKey);
  const iv = key.subarray(0, 16);
  const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
  decipher.setAutoPadding(false);
  const plain = Buffer.concat([
    decipher.update(Buffer.from(params.cipherTextBase64, "base64")),
    decipher.final(),
  ]);
  const unpadded = pkcs7Unpad(plain);

  const msgLen = unpadded.readUInt32BE(16);
  const msgStart = 20;
  const msgEnd = msgStart + msgLen;
  const msg = unpadded.subarray(msgStart, msgEnd).toString("utf8");
  const corpId = unpadded.subarray(msgEnd).toString("utf8");
  return { msg, corpId };
}

/** 解析企业微信 XML 消息 */
export function parseIncomingXml(xml: string): Record<string, any> {
  const obj = xmlParser.parse(xml);
  const root = obj?.xml ?? obj;
  return root;
}
