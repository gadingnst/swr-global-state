import type { Key } from 'swr';

export type RateLimitType = 'debounce' | 'throttle';

export type RateLimitConfig<T> = {
  type: RateLimitType;
  /** Milliseconds to wait (debounce) or between writes (throttle). */
  delay: number;
  /**
   * Replaces the built-in debounce/throttle. Receives the persist function and `delay`,
   * returns the function the store calls on every change.
   */
  customFunction?: (func: (key: Key, data: T) => Promise<void>, delay: number) => (key: Key, data: T) => void;
};

export type RateLimiter<T> = {
  schedule: (key: Key, data: T) => void;
  /** Runs the pending write now, if there is one. */
  flush: () => void;
  isPending: () => boolean;
};

// eslint-disable-next-line @typescript-eslint/no-empty-function
export const noop = () => {};

export function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return typeof (value as PromiseLike<T> | null)?.then === 'function';
}

/**
 * Keeps only the latest write and runs it on the debounce or throttle schedule.
 * `run` must not reject: errors are handled by the caller.
 */
export function createRateLimiter<T>(
  config: RateLimitConfig<T>,
  run: (key: Key, data: T) => Promise<void>
): RateLimiter<T> {
  if (config.customFunction) {
    return {
      schedule: config.customFunction(run, config.delay),
      flush: noop,
      isPending: () => false
    };
  }

  let pending: { key: Key; data: T; } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastRun = 0;

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!pending) return;
    const { key, data } = pending;
    pending = null;
    lastRun = Date.now();
    run(key, data);
  };

  const schedule = (key: Key, data: T) => {
    pending = { key, data };
    if (config.type === 'throttle') {
      const wait = config.delay - (Date.now() - lastRun);
      if (wait <= 0) {
        flush();
      } else if (timer === undefined) {
        timer = setTimeout(flush, wait);
      }
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(flush, config.delay);
  };

  return { schedule, flush, isPending: () => pending !== null };
}
