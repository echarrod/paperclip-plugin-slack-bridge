import { afterEach, describe, expect, it, vi } from "vitest";
import { outsideInvocationContext } from "../src/safe-context.js";

function context() {
  return {
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
    metrics: { write: vi.fn(async () => undefined) },
    http: { fetch: vi.fn() },
  } as any;
}

describe("outsideInvocationContext", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("logs a metric with its tags and asks the host for nothing", async () => {
    const ctx = context();
    await outsideInvocationContext(ctx).metrics.write("slack_human_loop_poll_completed", 1, { failed_companies: "0" });

    expect(ctx.logger.info).toHaveBeenCalledWith("Slack metric slack_human_loop_poll_completed", { metric: "slack_human_loop_poll_completed", value: 1, failed_companies: "0" });
    expect(ctx.metrics.write).not.toHaveBeenCalled();
  });

  it("sends a request directly, never through the host", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok")));
    const ctx = context();
    const response = await outsideInvocationContext(ctx).http.fetch("https://slack.example/response", { method: "POST" });

    expect(await response.text()).toBe("ok");
    expect(fetch).toHaveBeenCalledWith("https://slack.example/response", { method: "POST", signal: expect.any(AbortSignal) });
    expect(ctx.http.fetch).not.toHaveBeenCalled();
  });
});
