// Free text from the API, rendered literally in Slack mrkdwn.
// Order matters: clean, then truncate, then escape, so a cut never splits an entity or a link.
import { truncateText } from "./limits.js";

// OSC and CSI sequences after a real ESC, and the literal "^[[...m" form found in CI logs.
const ANSI = /\u001b(?:\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\[[0-9;?]*[ -/]*[@-~]|[@-Z\\-_])|\^\[\[[0-9;?]*[A-Za-z]/g;
// C0/C1 controls except tab and newline, plus bidirectional overrides and isolates.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;
// Split with a capture group, so odd-numbered parts are code spans.
const CODE = /(```[\s\S]*?```|`[^`\n]*`)/;
const URL = /https?:\/\/[^\s<>`]+/g;
const TRAILING = ".,;:!?*_~'\"";

export function cleanText(value: unknown): string {
  return String(value ?? "").replace(ANSI, "").replace(/\r\n?/g, "\n").replace(CONTROL, "");
}

function escapeEntities(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Length of the URL once sentence punctuation and unmatched closing brackets are left off. */
function urlLength(url: string): number {
  const count = (char: string) => url.split(char).length - 1;
  const spare: Record<string, number> = { ")": count(")") - count("("), "]": count("]") - count("[") };
  let end = url.length;
  while (end > 0) {
    const last = url[end - 1];
    if ((spare[last] ?? 0) > 0) spare[last] -= 1;
    else if (!TRAILING.includes(last)) break;
    end -= 1;
  }
  return end;
}

function linkUrls(text: string): string {
  let out = "";
  let done = 0;
  for (const match of text.matchAll(URL)) {
    const url = match[0].slice(0, urlLength(match[0]));
    // One cut short by an ellipsis, or holding the link label separator, stays as plain text.
    if (/[|…]/.test(url) || url.endsWith("//")) continue;
    out += `${escapeEntities(text.slice(done, match.index))}<${escapeEntities(url)}>`;
    done = match.index + url.length;
  }
  return out + escapeEntities(text.slice(done));
}

/** Escapes `& < >` and, outside code, shows each URL as an explicit link to itself. */
export function escapeMrkdwn(value: unknown): string {
  return cleanText(value)
    .split(CODE)
    .map((part, index) => (index % 2 ? escapeEntities(part) : linkUrls(part)))
    .join("");
}

/** A URL placed inside `<url|label>`, where these characters would end or split the link. */
export function safeUrl(url: string): string {
  return url.replace(/[<>|\s]/g, (char) => encodeURIComponent(char));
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
  return escapeEntities(truncateText(cleanText(value).replace(/`/g, "'"), max));
}

/** Cuts already-escaped mrkdwn to Slack's limit without leaving half a link or entity behind. */
export function truncateMrkdwn(value: string, max: number): string {
  const text = value.trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).replace(/(?:<[^<>]*|&[a-z]{0,4})$/, "")}…`;
}
