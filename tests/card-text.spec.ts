import { describe, expect, it } from "vitest";
import { renderNotification } from "../src/block-kit/index.js";
import { cleanText, escapeMrkdwn, safeCode, safeLine, safeText, truncateMrkdwn } from "../src/block-kit/text.js";
import { renderCommandResponse, parsePaperclipCommand } from "../src/slack-control.js";
import {
  interactionAnsweredMessage,
  interactionCheckboxConfirmationPendingMessage,
  interactionConfirmationDeclineMessage,
  interactionConfirmationPendingMessage,
  interactionConfirmationResolvedMessage,
  interactionSuggestedTasksReplacement,
} from "../src/socket/replacements.js";
import { decodeSlackText, simpleMessage } from "../src/socket/utils.js";
import type { InteractionActionValue } from "../src/socket/types.js";
import type { NormalizedNotification, SlackNotificationsConfig } from "../src/types.js";

const config: SlackNotificationsConfig = { slackBotTokenRef: "ref", defaultChannelId: "C123", paperclipBaseUrl: "http://127.0.0.1:3100" };

const SAMPLE = "<!channel> <@U1> <https://example.test|safe> a&b \u001b[31m\u0007\u202e";

/** Every string Slack would parse as markup: mrkdwn objects and the top-level fallback. */
function markup(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((item) => markup(item, found));
  else if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (record.type === "mrkdwn") {
      expect(record.verbatim).toBe(true);
      found.push(String(record.text));
    } else {
      if (Array.isArray(record.blocks) && typeof record.text === "string") found.push(record.text);
      Object.values(record).forEach((item) => markup(item, found));
    }
  }
  return found;
}

function expectLiteral(message: unknown) {
  const all = markup(message).join("\n");
  expect(all).toContain("&lt;!channel&gt;");
  // The only angle-bracket tokens left are the plugin's own links and a URL linking to itself.
  for (const token of all.match(/<[^>]*>/g) ?? []) {
    expect(token).toMatch(/^<(https?:\/\/[^|>]+|http:\/\/127\.0\.0\.1:3100[^|>]*\|[^<>]+)>$/);
  }
  expect(all).not.toMatch(/[\u0007\u001b\u202e]|\[31m/);
}

const sampleNotification: NormalizedNotification = {
  kind: "approval.created",
  eventId: "e",
  eventType: "approval.created",
  occurredAt: "2026-01-01T00:00:00.000Z",
  companyId: "c",
  approvalId: "a",
  issueId: "i",
  identifier: SAMPLE,
  title: SAMPLE,
  approvalTitle: SAMPLE,
  approvalType: SAMPLE,
  description: SAMPLE,
  summary: SAMPLE,
  recommendedAction: SAMPLE,
  risks: [SAMPLE],
  decisionNote: SAMPLE,
  requestedByName: SAMPLE,
  companyName: SAMPLE,
  status: "pending",
  priority: SAMPLE,
  assigneeName: SAMPLE,
  projectName: SAMPLE,
  agentName: SAMPLE,
  blockerIds: [SAMPLE],
  actionLabel: SAMPLE,
  error: SAMPLE,
  linkedIssues: [{ identifier: SAMPLE, title: SAMPLE }],
  interactionId: "int",
  interactionTitle: SAMPLE,
  interactionSummary: SAMPLE,
  raw: {} as NormalizedNotification["raw"],
};

const option = [{ id: "o", label: SAMPLE }];
const interaction: InteractionActionValue = {
  issueId: "i", interactionId: "int", title: SAMPLE, identifier: SAMPLE, prompt: SAMPLE,
  summary: SAMPLE, detailsMarkdown: SAMPLE, taskClientKeys: [], taskParentClientKeys: {}, defaultSelectedOptionIds: [],
};

describe("API text on cards", () => {
  const cards: Array<[string, Partial<NormalizedNotification>]> = [
    ["pending approval", {}],
    ["decided approval", { kind: "approval.decided", status: SAMPLE }],
    ["linked ids only", { linkedIssues: undefined, issueIds: [SAMPLE] }],
    ["failed run", { kind: "run.failed" }],
    ["finished run", { kind: "run.finished" }],
    ["plain issue", { kind: "issue.blocked" }],
    ["confirmation", { kind: "human.input_needed", interactionKind: "request_confirmation", interactionConfirmation: { prompt: SAMPLE, detailsMarkdown: SAMPLE } }],
    ["checkbox", { kind: "human.input_needed", interactionKind: "request_checkbox_confirmation", interactionCheckboxConfirmation: { prompt: SAMPLE, detailsMarkdown: SAMPLE, options: option } }],
    ["oversized checkbox", { kind: "human.input_needed", interactionKind: "request_checkbox_confirmation", interactionCheckboxConfirmation: { prompt: SAMPLE, options: Array.from({ length: 11 }, (_, i) => ({ id: `${i}`, label: "x" })) }, identifier: SAMPLE }],
    ["suggested tasks", { kind: "human.input_needed", interactionKind: "suggest_tasks", interactionSuggestedTasks: { tasks: [{ clientKey: "k", title: SAMPLE, description: SAMPLE, priority: SAMPLE, workMode: SAMPLE, parentClientKey: SAMPLE }] } }],
    ["questions", { kind: "human.input_needed", interactionQuestions: [{ id: "q", prompt: SAMPLE, helpText: SAMPLE, selectionMode: "single", options: option }] }],
  ];

  it.each(cards)("%s renders text literally", (_name, change) => {
    expectLiteral(renderNotification({ ...sampleNotification, ...change }, config));
  });

  it("covers replacement and reply messages", () => {
    const url = "http://127.0.0.1:3100/issues/i";
    expectLiteral(interactionConfirmationPendingMessage(interaction, url));
    expectLiteral(interactionConfirmationDeclineMessage(interaction, url));
    expectLiteral(interactionCheckboxConfirmationPendingMessage({ title: SAMPLE, summary: SAMPLE, payload: { prompt: SAMPLE, detailsMarkdown: SAMPLE, options: option } }, interaction, url));
    expectLiteral(interactionConfirmationResolvedMessage(SAMPLE, SAMPLE, url));
    expectLiteral(interactionAnsweredMessage(SAMPLE, SAMPLE, url));
    expectLiteral(interactionSuggestedTasksReplacement({ title: SAMPLE, result: { rejectionReason: SAMPLE } }, "rejected", url).message);
    expectLiteral(simpleMessage(SAMPLE, SAMPLE, config));
  });

  it("covers slash command replies", () => {
    const company = { id: "c", name: SAMPLE, issuePrefix: "STOA" };
    const issue = { id: "i", identifier: "STOA-1", title: SAMPLE, description: SAMPLE, status: SAMPLE, priority: SAMPLE, assignee: SAMPLE };
    expectLiteral(renderCommandResponse(parsePaperclipCommand("companies"), config, { companies: { companies: [company], note: SAMPLE } }));
    expectLiteral(renderCommandResponse(parsePaperclipCommand("issues"), config, { issues: { company, issues: [issue], note: SAMPLE } }));
    expectLiteral(renderCommandResponse(parsePaperclipCommand("issue x"), config, { issue: { company, issue } }));
    expectLiteral(renderCommandResponse(parsePaperclipCommand("create x"), config, { create: { ok: true, title: SAMPLE, body: SAMPLE } }));
    const unknown = renderCommandResponse(parsePaperclipCommand(`zz ${SAMPLE}`), config);
    // Its trailing blocks are the static help card.
    expectLiteral({ text: unknown.text, blocks: unknown.blocks?.slice(0, 1) });
  });

  it("keeps buttons plain and intentional bold intact", () => {
    const message = renderNotification({ ...sampleNotification, summary: "*Source:* https://example.test/a?x=1&y=2." }, config);
    expect(markup(message).join("\n")).toContain("*Source:* <https://example.test/a?x=1&amp;y=2>.");
  });

  it("keeps one-line fields on one line", () => {
    expect(safeLine("a\n*Recommended action*\r\nb", 200)).toBe("a *Recommended action* b");
    expect(safeText("a\nb", 200)).toBe("a\nb");
  });

  it("truncates before escaping and never leaves half a token", () => {
    expect(safeText("&&&&&&", 4)).toBe("&amp;&amp;&amp;…");
    expect(safeText("see https://example.test/long/path", 20)).not.toContain("<");
    expect(truncateMrkdwn("abc <https://example.test>", 12)).toBe("abc …");
    expect(truncateMrkdwn("abc &amp; def", 8)).toBe("abc …");
    expect(safeCode("a`b<c", 20)).toBe("a'b&lt;c");
    expect(cleanText("^[[31mred^[[0m\ttab")).toBe("red\ttab");
  });

  it("links a URL whole or not at all", () => {
    expect(escapeMrkdwn("(see https://x.test/Foo_(bar)).")).toBe("(see <https://x.test/Foo_(bar)>).");
    expect(escapeMrkdwn("https://x.test/O'Brien?q=a&b=1")).toBe("<https://x.test/O'Brien?q=a&amp;b=1>");
    expect(escapeMrkdwn('{"url":"https://x.test/a","status":404}')).toBe('{"url":"<https://x.test/a>","status":404}');
    expect(escapeMrkdwn("href='https://x.test/a'/")).toBe("href='<https://x.test/a>'/");
    expect(escapeMrkdwn("invite https://x.test/i/AbC9_ now")).toBe("invite <https://x.test/i/AbC9_> now");
    expect(escapeMrkdwn("*Source: https://x.test/a*.")).toBe("*Source: <https://x.test/a>*.");
    expect(escapeMrkdwn("_https://x.test/a_")).toBe("_<https://x.test/a>_");
    expect(escapeMrkdwn("https://x.test/a|b")).toBe("https://x.test/a|b");
    expect(escapeMrkdwn("run `curl https://x.test/<a>` now")).toBe("run `curl https://x.test/&lt;a&gt;` now");
    expect(escapeMrkdwn(`https://x.test${".".repeat(50000)}x`).startsWith("<https://x.test")).toBe(true);
  });

  it("removes only terminal sequences", () => {
    expect(cleanText("^[A-Za-z]+$ ^[^@]+ ^[[a-z]+$")).toBe("^[A-Za-z]+$ ^[^@]+ ^[[a-z]+$");
    expect(cleanText("\u001b]8;;https://x.test\u0007link\u001b]8;;\u0007")).toBe("link");
    expect(safeLine("a\rb", 20)).toBe("a b");
  });

  it("keeps escape-heavy values within Slack's limits", () => {
    const card = renderNotification({ ...sampleNotification, kind: "run.failed", title: "&".repeat(300), error: "<".repeat(900), blockerIds: ["&".repeat(600)] }, config);
    expect(card.blocks?.[0]?.text?.text.endsWith("```")).toBe(true);
    const issue = renderNotification({ ...sampleNotification, kind: "issue.blocked", blockerIds: ["&".repeat(600)] }, config);
    for (const block of issue.blocks ?? []) for (const field of block.fields ?? []) expect(field.text.length).toBeLessThanOrEqual(2000);
  });

  it("encodes characters that would break out of a link target", () => {
    const card = renderNotification({ ...sampleNotification, kind: "approval.decided", status: "approved", url: "http://127.0.0.1:3100/x|y> <!channel> <z" }, config);
    expect(card.blocks?.[0]?.text?.text).not.toContain("<!channel>");
  });

  it("decodes inbound mention text", () => {
    expect(decodeSlackText("create STOA a &amp;lt; &lt;b&gt; <https://x.test|x.test> <http://y.test>")).toBe("create STOA a &lt; <b> x.test http://y.test");
    expect(decodeSlackText("<https://x.test/pr/1|this PR> <#C1|general> <!subteam^S1|@ops>")).toBe("this PR (https://x.test/pr/1) #general @ops");
  });
});
