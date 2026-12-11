import type { PluginContext } from "@paperclipai/plugin-sdk";

type SafeContext = Pick<PluginContext, "metrics" | "http" | "logger">;

/** A metric is telemetry: the host refusing one must never abort a button click. */
async function writeMetric(ctx: Pick<PluginContext, "metrics" | "logger">, ...args: Parameters<PluginContext["metrics"]["write"]>): Promise<void> {
  try {
    await ctx.metrics.write(...args);
  } catch (error) {
    ctx.logger.warn("Failed to write Slack metric", { metric: args[0], error: errorText(error) });
  }
}

/**
 * The context Socket Mode handlers run with. They have no host invocation, so core refuses their
 * company-less calls whenever some other invocation happens to be in flight. Metrics are dropped
 * then; Slack requests go out directly, as the Paperclip API calls beside them already do.
 */
export function socketSafeContext<T extends SafeContext>(ctx: T): T {
  return {
    ...ctx,
    metrics: { ...ctx.metrics, write: (...args: Parameters<PluginContext["metrics"]["write"]>) => writeMetric(ctx, ...args) },
    http: {
      ...ctx.http,
      fetch: async (url: string, init?: RequestInit) => {
        try {
          return await ctx.http.fetch(url, init);
        } catch (error) {
          // Refused before the request was made, so sending it again cannot double-post.
          if (!/invocation scope/i.test(errorText(error))) throw error;
          return fetch(url, init);
        }
      },
    },
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
