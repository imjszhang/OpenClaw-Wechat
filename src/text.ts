/** 企业微信文本消息限制 (2048 字节，中文约 680 字) */
const WECOM_TEXT_BYTE_LIMIT = 2000; // 留点余量

/** 计算字符串的 UTF-8 字节长度 */
export function getByteLength(str: string): number {
  return Buffer.byteLength(str, "utf8");
}

/** 延时辅助 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Markdown 转换为企业微信纯文本。
 * 企业微信不支持 Markdown 渲染，需要转换为可读的纯文本格式。
 */
export function markdownToWecomText(markdown: string): string {
  if (!markdown) return markdown;

  let text = markdown;

  // 移除代码块标记，保留内容并添加缩进
  text = text.replace(/```(\w*)\n([\s\S]*?)```/g, (_match, lang: string, code: string) => {
    const lines = code
      .trim()
      .split("\n")
      .map((line) => "  " + line)
      .join("\n");
    return lang ? `[${lang}]\n${lines}` : lines;
  });

  // 移除行内代码标记
  text = text.replace(/`([^`]+)`/g, "$1");

  // 转换标题为带符号的格式
  text = text.replace(/^### (.+)$/gm, "▸ $1");
  text = text.replace(/^## (.+)$/gm, "■ $1");
  text = text.replace(/^# (.+)$/gm, "◆ $1");

  // 移除粗体/斜体标记，保留内容
  text = text.replace(/\*\*\*([^*]+)\*\*\*/g, "$1");
  text = text.replace(/\*\*([^*]+)\*\*/g, "$1");
  text = text.replace(/\*([^*]+)\*/g, "$1");
  text = text.replace(/___([^_]+)___/g, "$1");
  text = text.replace(/__([^_]+)__/g, "$1");
  text = text.replace(/_([^_]+)_/g, "$1");

  // 转换链接为 "文字 (URL)" 格式
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");

  // 转换无序列表标记
  text = text.replace(/^[*\-] /gm, "• ");

  // 转换水平线
  text = text.replace(/^[-*_]{3,}$/gm, "────────────");

  // 移除图片标记，保留 alt 文字
  text = text.replace(/!\[([^\]]*)\]\([^)]+\)/g, "[图片: $1]");

  // 清理多余空行（保留最多两个连续换行）
  text = text.replace(/\n{3,}/g, "\n\n");

  return text.trim();
}

/**
 * 消息分段函数，按字节限制分割。
 * 企业微信限制 2048 字节。
 */
export function splitWecomText(text: string, byteLimit = WECOM_TEXT_BYTE_LIMIT): string[] {
  if (getByteLength(text) <= byteLimit) return [text];

  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > 0) {
    if (getByteLength(remaining) <= byteLimit) {
      chunks.push(remaining);
      break;
    }

    // 二分查找合适的分割点（按字节）
    let low = 1;
    let high = remaining.length;

    while (low < high) {
      const mid = Math.floor((low + high + 1) / 2);
      if (getByteLength(remaining.slice(0, mid)) <= byteLimit) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }
    let splitIndex = low;

    // 尝试在自然断点处分割（往前找 200 字符范围内）
    const searchStart = Math.max(0, splitIndex - 200);
    const searchText = remaining.slice(searchStart, splitIndex);

    // 优先在段落处分割
    let naturalBreak = searchText.lastIndexOf("\n\n");
    if (naturalBreak === -1) {
      // 其次在换行处
      naturalBreak = searchText.lastIndexOf("\n");
    }
    if (naturalBreak === -1) {
      // 再次在句号处
      naturalBreak = searchText.lastIndexOf("。");
      if (naturalBreak !== -1) naturalBreak += 1; // 包含句号
    }
    if (naturalBreak !== -1 && naturalBreak > 0) {
      splitIndex = searchStart + naturalBreak;
    }

    // 确保至少分割一些内容
    if (splitIndex <= 0) {
      splitIndex = Math.min(remaining.length, Math.floor(byteLimit / 3));
    }

    chunks.push(remaining.slice(0, splitIndex).trim());
    remaining = remaining.slice(splitIndex).trim();
  }

  return chunks.filter((c) => c.length > 0);
}
