type QueueItem<T> = {
  fn: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
};

/**
 * 简单的限流器，防止触发企业微信 API 限流。
 * 控制并发数和最小调用间隔。
 */
export class RateLimiter {
  private maxConcurrent: number;
  private minInterval: number;
  private running = 0;
  private queue: QueueItem<any>[] = [];
  private lastExecution = 0;

  constructor({ maxConcurrent = 3, minInterval = 200 }: { maxConcurrent?: number; minInterval?: number }) {
    this.maxConcurrent = maxConcurrent;
    this.minInterval = minInterval;
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ fn, resolve, reject });
      this.processQueue();
    });
  }

  private processQueue(): void {
    if (this.running >= this.maxConcurrent || this.queue.length === 0) {
      return;
    }

    const now = Date.now();
    const waitTime = Math.max(0, this.lastExecution + this.minInterval - now);

    if (waitTime > 0) {
      setTimeout(() => this.processQueue(), waitTime);
      return;
    }

    this.running++;
    this.lastExecution = Date.now();

    const item = this.queue.shift()!;

    item
      .fn()
      .then((result) => item.resolve(result))
      .catch((err) => item.reject(err))
      .finally(() => {
        this.running--;
        this.processQueue();
      });
  }
}

/** API 调用限流器（最多 3 并发，200ms 间隔） */
export const apiLimiter = new RateLimiter({ maxConcurrent: 3, minInterval: 200 });

/** 消息处理限流器（最多 5 并发） */
export const messageProcessLimiter = new RateLimiter({ maxConcurrent: 5, minInterval: 0 });
