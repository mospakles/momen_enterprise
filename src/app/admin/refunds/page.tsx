"use client";

import { useCallback, useMemo, useState } from "react";
import { useAdminStore } from "@/lib/admin/store";
import { useAdminAuth } from "@/lib/admin/auth-context";
import { useAudit } from "@/lib/admin/use-audit";
import { useOrders } from "@/lib/orders-context";
import { formatDate, formatNaira } from "@/lib/format";
import type { Refund, RefundStatus } from "@/lib/admin/types";
import { PageHeader, Card, StatCard, StatusPill, Drawer, ConfirmDialog, Modal } from "@/components/admin/ui/primitives";
import { toast } from "@/lib/toast";
import { DataTable, Column } from "@/components/admin/ui/DataTable";
import { FilterBar, SearchInput, FilterSelect } from "@/components/admin/ui/FilterBar";
import { Field, NumberField, SelectField, TextareaField } from "@/components/admin/ui/form";
import { Button } from "@/components/ui/Button";

export default function AdminRefundsPage() {
  const { refunds, requestRefund, updateRefundStatus, processRefund, resolveRefund } = useAdminStore();
  const { orders } = useOrders();
  const { currentUser, can } = useAdminAuth();
  const audit = useAudit();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | RefundStatus>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [confirmReject, setConfirmReject] = useState<string | null>(null);
  const [confirmProcess, setConfirmProcess] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [resolving, setResolving] = useState<{ refund: Refund; outcome: "sent" | "not_sent" } | null>(null);

  const orderFor = useCallback((refund: Refund) => orders.find((o) => o.id === refund.orderId), [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return refunds.filter((r) => {
      const order = orderFor(r);
      if (q && !(r.orderId.toLowerCase().includes(q) || order?.address.fullName.toLowerCase().includes(q))) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      return true;
    });
  }, [refunds, search, statusFilter, orderFor]);

  const kpis = useMemo(
    () => ({
      requested: refunds.filter((r) => r.status === "requested").length,
      approved: refunds.filter((r) => r.status === "approved").length,
      processing: refunds.filter((r) => r.status === "processing").length,
      processed: refunds.filter((r) => r.status === "processed"),
      rejected: refunds.filter((r) => r.status === "rejected").length,
    }),
    [refunds]
  );

  function decide(refund: Refund, next: "approved" | "rejected") {
    updateRefundStatus(refund.id, next, currentUser?.name ?? "Admin");
    audit("refund.status_updated", "refunds", `${next[0].toUpperCase()}${next.slice(1)} refund for ${refund.orderId}.`, { resourceId: refund.id });
  }

  // Sending money waits for the provider's answer: the button stays busy
  // until then, and the API refuses a second send of the same refund.
  async function send(refund: Refund) {
    setActionError(null);
    setSending(refund.id);
    try {
      const { manual } = await processRefund(refund.id);
      audit("refund.status_updated", "refunds", `Processed refund for ${refund.orderId}.`, { resourceId: refund.id });
      if (manual)
        toast("Send it from the bank", { description: `${refund.orderId} was paid by bank transfer. Transfer ${formatNaira(refund.amount)} back to the customer, then mark the refund as sent.` });
      else toast("Refund sent", { description: `${formatNaira(refund.amount)} is on its way back to the customer.`, variant: "success" });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The refund could not be sent. Please try again.");
    } finally {
      setSending(null);
    }
  }

  const open = refunds.find((r) => r.id === openId);
  const paidByTransfer = (r: Refund) => orderFor(r)?.paymentProvider === "bank_transfer";
  const toConfirm = refunds.find((r) => r.id === confirmProcess);
  const openOrder = open ? orderFor(open) : undefined;

  const columns: Column<Refund>[] = [
    { key: "id", label: "Refund", render: (r) => r.id, sortValue: (r) => r.id, csvValue: (r) => r.id },
    { key: "order", label: "Order", render: (r) => r.orderId, sortValue: (r) => r.orderId, csvValue: (r) => r.orderId },
    { key: "customer", label: "Customer", render: (r) => orderFor(r)?.address.fullName ?? "—", csvValue: (r) => orderFor(r)?.address.fullName ?? "" },
    { key: "amount", label: "Amount", align: "right", render: (r) => formatNaira(r.amount), sortValue: (r) => r.amount, csvValue: (r) => r.amount },
    { key: "type", label: "Type", render: (r) => (r.type === "full" ? "Full" : "Partial"), csvValue: (r) => r.type },
    { key: "reason", label: "Reason", render: (r) => <span className="line-clamp-1 max-w-[220px]">{r.reason}</span>, csvValue: (r) => r.reason },
    { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} />, sortValue: (r) => r.status, csvValue: (r) => r.status },
    { key: "date", label: "Requested", render: (r) => formatDate(r.requestedAt), sortValue: (r) => r.requestedAt, csvValue: (r) => formatDate(r.requestedAt) },
  ];

  return (
    <div>
      <PageHeader
        title="Refunds"
        description={`${refunds.length} refund requests`}
        actions={can("refunds", "create") && <Button onClick={() => setRequesting(true)}>New Refund Request</Button>}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Awaiting Review" value={kpis.requested} />
        <StatCard label="Approved" value={kpis.processing ? `${kpis.approved} · ${kpis.processing} to check` : kpis.approved} />
        <StatCard label="Processed" value={`${kpis.processed.length} · ${formatNaira(kpis.processed.reduce((s, r) => s + r.amount, 0))}`} />
        <StatCard label="Rejected" value={kpis.rejected} />
      </div>

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search order or customer…" />
        <FilterSelect ariaLabel="Status" value={statusFilter} onChange={setStatusFilter} options={[{ value: "all", label: "All Statuses" }, { value: "requested", label: "Requested" }, { value: "approved", label: "Approved" }, { value: "processing", label: "Processing" }, { value: "processed", label: "Processed" }, { value: "rejected", label: "Rejected" }]} />
      </FilterBar>

      <DataTable columns={columns} rows={filtered} getRowId={(r) => r.id} emptyTitle="No refund requests match these filters" pageSize={12} onRowClick={(r) => setOpenId(r.id)} />

      {open && (
        <Drawer open onClose={() => { setOpenId(null); setActionError(null); }} title={open.id}>
          <div className="mb-4 flex items-center gap-2">
            <StatusPill status={open.status} />
            <span className="text-sm">{open.type === "full" ? "Full refund" : "Partial refund"}</span>
          </div>
          <Card>
            <div className="space-y-2 text-sm">
              <Row label="Order" value={open.orderId} />
              <Row label="Customer" value={openOrder?.address.fullName ?? "—"} />
              <Row label="Order Total" value={openOrder ? formatNaira(openOrder.total) : "—"} />
              <Row label="Refund Amount" value={formatNaira(open.amount)} />
              <Row label="Requested By" value={open.requestedBy} />
              <Row label="Requested" value={formatDate(open.requestedAt)} />
              {open.processedAt && <Row label="Processed" value={formatDate(open.processedAt)} />}
              {open.processedBy && <Row label="Processed By" value={open.processedBy} />}
            </div>
          </Card>
          <Card className="mt-3">
            <p className="eyebrow mb-1.5">Reason</p>
            <p className="text-sm text-ink/70">{open.reason}</p>
            {open.internalNotes && (
              <>
                <p className="eyebrow mb-1.5 mt-3">Internal Notes</p>
                <p className="whitespace-pre-line text-sm text-ink/70">{open.internalNotes}</p>
              </>
            )}
          </Card>

          {can("refunds", "approve") && open.status === "requested" && (
            <div className="mt-4 flex gap-3">
              <Button onClick={() => decide(open, "approved")}>Approve</Button>
              <Button variant="secondary" onClick={() => setConfirmReject(open.id)}>Reject</Button>
            </div>
          )}
          {can("refunds", "refund") && open.status === "approved" && (
            <div className="mt-4">
              <Button disabled={sending === open.id} onClick={() => setConfirmProcess(open.id)}>
                {sending === open.id ? "Sending refund…" : "Process Refund"}
              </Button>
            </div>
          )}
          {can("refunds", "refund") && open.status === "processing" && (
            <Card className="mt-4">
              {paidByTransfer(open) ? (
                <>
                  <p className="eyebrow mb-1.5">Send this refund from the bank</p>
                  <p className="text-sm text-ink/70">
                    This order was paid by bank transfer, so the refund can&apos;t go back automatically. Transfer {formatNaira(open.amount)} to the customer from the business account, then record it here with the transfer reference.
                  </p>
                </>
              ) : (
                <>
                  <p className="eyebrow mb-1.5">Check before doing anything else</p>
                  <p className="text-sm text-ink/70">
                    This refund was sent to the payment provider, but we didn&apos;t get an answer back. Look it up in the provider&apos;s dashboard, then record what you find. It can&apos;t be sent again until you do.
                  </p>
                </>
              )}
              <div className="mt-4 flex flex-wrap gap-3">
                <Button onClick={() => setResolving({ refund: open, outcome: "sent" })}>It went through</Button>
                <Button variant="secondary" onClick={() => setResolving({ refund: open, outcome: "not_sent" })}>It didn&apos;t go through</Button>
              </div>
            </Card>
          )}
          {actionError && (
            <p role="alert" className="mt-3 text-sm text-error">{actionError}</p>
          )}
        </Drawer>
      )}

      <ConfirmDialog
        open={Boolean(toConfirm)}
        onClose={() => setConfirmProcess(null)}
        onConfirm={() => {
          if (toConfirm) void send(toConfirm);
        }}
        title={toConfirm ? `Send ${formatNaira(toConfirm.amount)} back to the customer?` : "Send this refund?"}
        description={
          toConfirm && paidByTransfer(toConfirm)
            ? "This order was paid by bank transfer. You'll send the money from the bank yourself, then mark the refund as sent."
            : "The money goes back through the payment provider straight away. This can't be undone."
        }
        confirmLabel="Send Refund"
      />

      {resolving && (
        <ResolveRefundModal
          refund={resolving.refund}
          outcome={resolving.outcome}
          onCancel={() => setResolving(null)}
          onSubmit={async (note, providerRefundRef) => {
            await resolveRefund(resolving.refund.id, { outcome: resolving.outcome, note, providerRefundRef });
            setResolving(null);
            setActionError(null);
            toast(resolving.outcome === "sent" ? "Refund marked as sent" : "Refund is back to approved", { variant: "success" });
          }}
        />
      )}

      {requesting && (
        <RequestRefundModal
          orders={orders}
          onCancel={() => setRequesting(false)}
          onSubmit={(orderId, amount, type, reason) => {
            requestRefund({ orderId, amount, type, reason, requestedBy: currentUser?.name ?? "Admin" });
            audit("refund.requested", "refunds", `Requested a ${type} refund for order ${orderId}.`, { resourceId: orderId });
            setRequesting(false);
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmReject)}
        onClose={() => setConfirmReject(null)}
        onConfirm={() => {
          const r = refunds.find((x) => x.id === confirmReject);
          if (r) decide(r, "rejected");
        }}
        title="Reject this refund request?"
        confirmLabel="Reject Refund"
        danger
      />
    </div>
  );
}

/** Finds the order for what an admin typed: the order number, or the
 * payment reference from a Paystack receipt or dashboard (saved on the
 * order, and shaped `<order number>-<timestamp>`). */
function findOrderForRefund(orders: import("@/lib/types").Order[], typed: string) {
  const q = typed.trim().toLowerCase();
  if (!q) return undefined;
  return (
    orders.find((o) => o.id.toLowerCase() === q) ??
    orders.find((o) => o.transactionId?.toLowerCase() === q) ??
    orders.find((o) => q.replace(/-\d{10,}$/, "") === o.id.toLowerCase())
  );
}

function RequestRefundModal({
  orders,
  onCancel,
  onSubmit,
}: {
  orders: import("@/lib/types").Order[];
  onCancel: () => void;
  onSubmit: (orderId: string, amount: number, type: "full" | "partial", reason: string) => void;
}) {
  const [orderId, setOrderId] = useState("");
  const [type, setType] = useState<"full" | "partial">("full");
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState("");
  const order = findOrderForRefund(orders, orderId);
  // Fill the full amount once the order is found (and when it changes).
  const [filledFor, setFilledFor] = useState<string | null>(null);
  if (order && type === "full" && filledFor !== order.id) {
    setFilledFor(order.id);
    setAmount(order.total);
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-ink/50 p-4" onClick={onCancel}>
      <div className="w-full max-w-md border border-line bg-ivory p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-5 font-display text-xl">New Refund Request</h2>
        <div className="space-y-4">
          <Field label="Order number or payment reference" required value={orderId} onChange={setOrderId} placeholder="e.g. MOM-104213" />
          {orderId.trim() && !order && <p className="text-xs text-error">No order found with that order number or payment reference.</p>}
          {order && (
            <p className="text-xs text-ink/50">
              {order.id.toLowerCase() !== orderId.trim().toLowerCase() && <>Order {order.id} · </>}
              {order.address.fullName} · {formatNaira(order.total)}
            </p>
          )}
          <SelectField label="Type" value={type} onChange={(v) => { setType(v); if (v === "full" && order) setAmount(order.total); }} options={[{ value: "full", label: "Full Refund" }, { value: "partial", label: "Partial Refund" }]} />
          <NumberField label="Amount (₦)" value={amount} onChange={setAmount} min={0} />
          <TextareaField label="Reason" value={reason} onChange={setReason} rows={2} />
        </div>
        <div className="mt-6 flex gap-3">
          <Button disabled={!order || amount <= 0 || !reason.trim()} onClick={() => onSubmit(order!.id, amount, type, reason.trim())}>
            Submit Request
          </Button>
          <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        </div>
      </div>
    </div>
  );
}

function ResolveRefundModal({
  refund,
  outcome,
  onCancel,
  onSubmit,
}: {
  refund: Refund;
  outcome: "sent" | "not_sent";
  onCancel: () => void;
  onSubmit: (note: string, providerRefundRef?: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [ref, setRef] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sent = outcome === "sent";

  return (
    <Modal open onClose={saving ? () => undefined : onCancel} title={sent ? "Record the refund as sent" : "Record the refund as not sent"} size="sm">
      <p className="text-sm text-ink/60">
        {sent
          ? `The provider shows ${formatNaira(refund.amount)} was refunded on order ${refund.orderId}. The order will be marked refunded.`
          : `The provider shows no refund for order ${refund.orderId}. The refund goes back to approved so it can be sent again.`}
      </p>
      <div className="mt-4 space-y-4">
        <TextareaField label="What the provider dashboard shows" value={note} onChange={setNote} rows={2} />
        {sent && <Field label="Provider refund ID (optional)" value={ref} onChange={setRef} />}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
      <div className="mt-6 flex gap-3">
        <Button
          disabled={saving || note.trim().length < 3}
          onClick={async () => {
            setSaving(true);
            setError(null);
            try {
              await onSubmit(note.trim(), ref.trim() || undefined);
            } catch (e) {
              setError(e instanceof Error ? e.message : "That didn't save. Please try again.");
              setSaving(false);
            }
          }}
        >
          {saving ? "Saving…" : "Save"}
        </Button>
        <Button variant="secondary" disabled={saving} onClick={onCancel}>Cancel</Button>
      </div>
    </Modal>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-ink/50">{label}</span>
      <span className="text-ink/85">{value}</span>
    </div>
  );
}
