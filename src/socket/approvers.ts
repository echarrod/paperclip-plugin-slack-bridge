import { ACTION_IDS } from "../constants.js";
import type { SlackNotificationsConfig } from "../types.js";
import { approvalActionRoute } from "./approval-actions.js";

export const NOT_AN_APPROVER = "Only the named approvers can decide this.";

/** An empty or missing list allows nobody: a config that lost the key must not open the buttons to the channel. */
export function isApprover(config: SlackNotificationsConfig, userId: string | undefined): boolean {
  return userId !== undefined && (config.approverUserIds ?? []).includes(userId);
}

/** Buttons that write to Paperclip, or start doing so. Links and checkbox ticks only change Slack. */
export function isDecisionAction(actionId: string): boolean {
  return approvalActionRoute(actionId) !== null
    || actionId === ACTION_IDS.interactionSubmit
    || actionId === ACTION_IDS.interactionAccept
    || actionId === ACTION_IDS.interactionReject
    || actionId === ACTION_IDS.interactionRejectStart
    || actionId === ACTION_IDS.interactionRejectCancel
    || actionId.startsWith(ACTION_IDS.interactionAnswerOption);
}
