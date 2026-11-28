// Free text from the API, rendered literally in Slack mrkdwn.
// Order matters: clean, then truncate, then escape, so a cut never splits an entity or a link.
import { truncateText } from "./limits.js";

// Real ESC sequences, and the literal "^[" form found in CI logs.
const ANSI = /(?:\u001b|\^\[)(?:\[[0-9;?]*[ -/]*[@-~]|[@-Z\\-_])/g;
// C0/C1 controls except tab and newline, plus bidirectional overrides and isolates.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;
// A URL stops at whitespace or markup; one cut short by an ellipsis is deliberately left unlinked.
const URL = /(https?:\/\/(?:[^\s<>&|"'`…]|&amp;)+?)(?=[.,;:!?)\]*]*(?:[\s"'`|]|&lt;|&gt;|$))/g;

export function cleanText(value: unknown): string {
  return String(value ?? "").replace(ANSI, "").replace(CONTROL, "");
}

/** Escapes `& < >` and shows each URL as an explicit link to itself. */
export function escapeMrkdwn(value: unknown): string {
  return cleanText(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(URL, "<$1>");
}

export function safeText(value: unknown, max = 500): string {
  return escapeMrkdwn(truncateText(cleanText(value), max));
}

/** For headings and list items, which must stay on one line. */
export function safeLine(value: unknown, max = 500): string {
  return safeText(cleanText(value).replace(/\s*[\r\n\u2028\u2029]+\s*/g, " "), max);
}

/** For inside a `code` span or fence, where links are not wanted and a backtick would end the span. */
export function safeCode(value: unknown, max = 500): string {
  return truncateText(cleanText(value).replace(/`/g, "'"), max)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Cuts already-escaped mrkdwn to Slack's limit without leaving half a link or entity behind. */
export function truncateMrkdwn(value: string, max: number): string {
  const text = value.trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).replace(/(?:<[^<>]*|&[a-z]{0,4})$/, "")}…`;
}
