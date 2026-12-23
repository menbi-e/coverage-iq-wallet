import type { Database, RefundRequestStatus } from "./supabase/types";

type Tables = Database["public"]["Tables"];
export type CashRefund = Tables["cash_refunds"]["Row"];
export type RefundRequest = Tables["refund_requests"]["Row"];

export const REFUND_STATUS: Record<RefundRequestStatus, string> = {
  open: "Waiting for an answer",
  approved: "Approved",
  declined: "Declined",
  handled: "Answered",
};

export const CASH_REFUND_STATUS: Record<CashRefund["status"], string> = {
  processing: "On its way",
  paid: "Sent",
  failed: "Failed, credit returned",
};
