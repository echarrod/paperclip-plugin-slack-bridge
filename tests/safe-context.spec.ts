import { afterEach, describe, expect, it, vi } from "vitest";
import { socketSafeContext } from "../src/safe-context.js";

function contextFailingWith(message: string) {
  return {
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
    metrics: { write: vi.fn(async () => undefined) },
    http: { fetch: vi.fn(async () => { throw new Error(message); }) },
  } as any;
}

describe("socketSafeContext", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the request directly when the host refuses it for want of an invocation", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok")));
    const response = await socketSafeContext(contextFailingWith("Missing or unknown invocation scope")).http.fetch("https://slack.example/response");
    expect(await response.text()).toBe("ok");
  });

  it("does not resend after any other failure", async () => {
    vi.stubGlobal("fetch", vi.fn());
    await expect(socketSafeContext(contextFailingWith("socket hang up")).http.fetch("https://slack.example/response")).rejects.toThrow("socket hang up");
    expect(fetch).not.toHaveBeenCalled();
  });
});
