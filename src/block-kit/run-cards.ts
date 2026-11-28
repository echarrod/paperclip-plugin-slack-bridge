import { ACTION_IDS } from "../constants.js";
import type { NormalizedNotification, SlackMessage } from "../types.js";
import { actionBlock, contextFooter, fieldsBlock, linkButton, paperclipUrl, section } from "./common.js";
import { assertSlackMessageBounds } from "./limits.js";
import { escapeMrkdwn, safeCode, safeLine, truncateMrkdwn } from "./text.js";

export function renderRunCard(notification: NormalizedNotification, baseUrl: string): SlackMessage {
  const runId = notification.runId ?? notification.entityId ?? notification.eventId;
  const url = notification.url ?? paperclipUrl(baseUrl, `/runs/${runId}`);
  const isFailure = notification.kind === "run.failed";
  const fields = fieldsBlock([
    ["Agent", notification.agentName],
    ["Issue", notification.identifier ?? notification.issueId],
    ["Project", notification.projectName],
    ["Status", notification.status],
  ]);
  const detail = isFailure ? notification.error : notification.summary;
  const heading = `${isFailure ? "*Run failed* :warning:" : "*Run finished* :white_check_mark:"}\n*${safeLine(notification.title, 220)}*`;
  // Cut the detail to what is left, so the closing fence always survives.
  const fenced = detail ? `\n\`\`\`${truncateMrkdwn(safeCode(detail, 900), Math.max(0, 2890 - heading.length))}\`\`\`` : "";
  const blocks = [
    section(`${heading}${fenced}`),
    ...(fields ? [fields] : []),
    actionBlock([linkButton("Open Run", url, ACTION_IDS.runOpen)]),
    contextFooter(notification),
  ];
  const message = { text: escapeMrkdwn(`${isFailure ? "Run failed" : "Run finished"}: ${notification.title}`), blocks };
  assertSlackMessageBounds(message);
  return message;
}
