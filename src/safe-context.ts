import type { PluginContext } from "@paperclipai/plugin-sdk";

type SafeContext = Pick<PluginContext, "metrics" | "http" | "logger">;

/**
 * The context for code that runs outside any host invocation: the scheduled job and the Socket Mode
 * handlers. While any invocation is active (15 minutes after every Paperclip event) core refuses, and
 * logs, every call from there that names no configured company. So none is made: metrics become plugin
 * log lines (verify-slack-bridge.sh in the hive repo greps them) and Slack requests go out directly.
 */
export function outsideInvocationContext<T extends SafeContext>(ctx: T): T {
  return {
    ...ctx,
    metrics: {
      ...ctx.metrics,
      write: async (name: string, value: number, tags?: Record<string, string>) => {
        ctx.logger.info(`Slack metric ${name}`, { metric: name, value, ...tags });
      },
    },
    http: { ...ctx.http, fetch: (url: string, init?: RequestInit) => fetch(url, init) },
  };
}
