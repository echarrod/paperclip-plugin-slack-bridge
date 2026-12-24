import { afterAll, describe, expect, it, vi } from "vitest";
import { createTestHarness } from "@paperclipai/plugin-sdk/testing";
import { ACTION_IDS } from "../src/constants.js";
import manifest from "../src/manifest.js";
import plugin from "../src/worker.js";

const socketMock = vi.hoisted(() => ({
  handlers: new Map<string, (envelope: unknown) => Promise<void>>(),
}));

vi.mock("@slack/socket-mode", () => ({
  LogLevel: { WARN: "WARN" },
  SocketModeClient: class {
    on(eventName: string, handler: (envelope: unknown) => Promise<void>) {
      socketMock.handlers.set(eventName, handler);
      return this;
    }
    async start() {}
    async disconnect() {}
  },
}));

// Core's gate while any invocation is active: a call from the job or the socket that names no
// configured company is refused and logged. These are the ones the bridge used to make.
describe("host invocation gate", () => {
  afterAll(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("is never hit by a poll, a button click or a status command", async () => {
    for (const name of ["PAPERCLIP_SLACK_BOT_TOKEN", "PAPERCLIP_SLACK_APP_TOKEN", "PAPERCLIP_API_TOKEN", "PAPERCLIP_SLACK_DEFAULT_CHANNEL_ID"]) vi.stubEnv(name, "");
    const requests: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      requests.push(url);
      if (url.endsWith("/api/companies")) return new Response(JSON.stringify([{ id: "company-1", name: "Proto", issuePrefix: "PRO" }]));
      if (url.includes("/api/companies/")) return new Response("[]");
      return new Response(JSON.stringify({ ok: true, id: "approval-1", status: "approved" }));
    }));

    const harness = createTestHarness({
      manifest,
      config: { socketModeEnabled: true, slackBotToken: "xoxb-test-fake", slackAppToken: "xapp-test-fake", defaultChannelId: "C0000000000", approverUserIds: ["U1"] },
    });
    await plugin.definition.setup(harness.ctx);

    const refused = vi.fn(async () => { throw new Error("Missing or unknown invocation scope"); });
    harness.ctx.metrics.write = refused;
    harness.ctx.http.fetch = refused;
    harness.ctx.companies.list = refused;
    harness.ctx.config.get = refused;

    await harness.runJob("human-loop-poll");
    await socketMock.handlers.get("interactive")?.({
      type: "interactive",
      body: { response_url: "https://slack.example/response", trigger_id: "gate-1", user: { id: "U1" }, actions: [{ action_id: ACTION_IDS.approvalApprove, value: "approval-1" }] },
    });
    await socketMock.handlers.get("slash_commands")?.({
      type: "slash_commands",
      body: { text: "status", channel_id: "C0000000000", response_url: "https://slack.example/status" },
    });

    expect(refused).not.toHaveBeenCalled();
    expect(requests).toContain("http://127.0.0.1:3100/api/approvals/approval-1/approve");
    expect(requests).toContain("https://slack.example/response");
    expect(requests).toContain("https://slack.example/status");
    expect((await plugin.definition.onHealth?.())?.status).not.toBe("error");
  });
});
