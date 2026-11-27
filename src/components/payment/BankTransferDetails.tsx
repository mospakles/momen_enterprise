"use client";

import { useState } from "react";
import { BANK_TRANSFER } from "@/lib/bank-transfer";
import { formatNaira } from "@/lib/format";

/** The account to pay into, with copy buttons for the parts people type. */
export default function BankTransferDetails({ amount, reference }: { amount?: number; reference?: string }) {
  const rows: { label: string; value: string; copy?: string }[] = [
    { label: "Bank", value: BANK_TRANSFER.bank },
    { label: "Account name", value: BANK_TRANSFER.accountName },
    { label: "Account number", value: BANK_TRANSFER.accountNumber, copy: BANK_TRANSFER.accountNumber },
    ...(amount !== undefined ? [{ label: "Amount", value: formatNaira(amount), copy: String(amount) }] : []),
    ...(reference ? [{ label: "Reference", value: reference, copy: reference }] : []),
  ];
  return (
    <dl className="divide-y divide-line border-y border-line text-sm">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center justify-between gap-4 py-2.5">
          <dt className="text-ink/60">{row.label}</dt>
          <dd className="flex items-center gap-3 font-medium text-ink">
            <span className={row.copy ? "tabular-nums" : undefined}>{row.value}</span>
            {row.copy && <CopyButton value={row.copy} label={row.label} />}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          // Clipboard blocked; the value is on screen to copy by hand.
        }
      }}
      aria-label={`Copy ${label.toLowerCase()}`}
      className="text-xs font-normal text-brass underline underline-offset-2 hover:text-ink"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
