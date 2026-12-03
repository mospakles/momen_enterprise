"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { readLastOrder, usePaymentRetry } from "@/lib/orders-context";
import { useCustomerAuth } from "@/lib/customer-auth-context";

// The provider can take a little while to confirm a payment, and our own
// check can fail on a bad connection. Keep checking for about a minute
// before leaving it to the confirmation email.
const RECHECK_DELAYS_MS = [3_000, 5_000, 8_000, 12_000, 20_000];

type Outcome =
  | { state: "verifying" }
  // The provider says the payment failed: nothing was taken.
  | { state: "failed"; orderId?: string }
  // The provider hasn't confirmed yet.
  | { state: "pending"; orderId?: string; checking: boolean }
  // We couldn't reach our server to ask: the payment may well have gone through.
  | { state: "unconfirmed"; message: string; orderId?: string; checking: boolean }
  // The provider sent no reference back, so there's nothing to check.
  | { state: "no-reference"; orderId?: string };

function PaymentCallbackContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { currentUser } = useCustomerAuth();
  const retry = usePaymentRetry();
  const [outcome, setOutcome] = useState<Outcome>({ state: "verifying" });
  // Bumped by "Check again" to restart the checks.
  const [round, setRound] = useState(0);
  // Paystack returns `reference`/`trxref`; Flutterwave returns `tx_ref`.
  const reference = params.get("reference") ?? params.get("trxref") ?? params.get("tx_ref");

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const lastOrderId = readLastOrder().id;
    if (!reference) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- no reference to verify; show that state
      setOutcome({ state: "no-reference", orderId: lastOrderId });
      return;
    }

    let attempt = 0;
    const scheduleRecheck = () => {
      if (attempt >= RECHECK_DELAYS_MS.length) return false;
      timer = setTimeout(verify, RECHECK_DELAYS_MS[attempt++]);
      return true;
    };
    function verify() {
      void apiRequest<{ orderId: string; status: "paid" | "failed" | "pending" }>(`/payments/verify/${encodeURIComponent(reference!)}`)
        .then((result) => {
          if (!active) return;
          if (result.status === "paid") {
            router.replace(`/checkout/confirmation?order=${encodeURIComponent(result.orderId)}`);
            return;
          }
          if (result.status === "failed") {
            setOutcome({ state: "failed", orderId: result.orderId });
            return;
          }
          setOutcome({ state: "pending", orderId: result.orderId, checking: scheduleRecheck() });
        })
        .catch((reason) => {
          if (!active) return;
          const checking = scheduleRecheck();
          setOutcome((previous) => ({
            state: "unconfirmed",
            message: reason instanceof Error ? reason.message : "We couldn't reach our server.",
            orderId: ("orderId" in previous ? previous.orderId : undefined) ?? lastOrderId,
            checking,
          }));
        });
    }
    verify();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [reference, router, round]);

  if (outcome.state === "verifying") {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center" role="status" aria-live="polite" aria-busy="true">
        <p className="eyebrow text-brass">Secure payment</p>
        <h1 className="mt-2 font-display text-3xl">Verifying your payment…</h1>
        <p className="mt-3 text-sm text-ink/60">Please keep this page open for a moment.</p>
      </div>
    );
  }

  const orderId = outcome.orderId;
  const last = readLastOrder();
  // Guests prove ownership with the checkout email; signed-in customers by session.
  const email = !currentUser && last.id === orderId ? last.email : undefined;
  // Only offer to pay again when we know the last attempt didn't take money.
  const mayRetry = outcome.state === "failed" || outcome.state === "no-reference";
  const canRetry = mayRetry && Boolean(orderId) && (Boolean(currentUser) || Boolean(email));
  const waiting = outcome.state === "pending" || outcome.state === "unconfirmed";
  const checking = waiting && outcome.checking;

  const copy = {
    failed: {
      eyebrow: "Payment not completed",
      title: "Your payment didn't go through",
      body: "The payment was cancelled or declined, so nothing has been charged.",
    },
    "no-reference": {
      eyebrow: "Payment not confirmed",
      title: "We couldn't tell if your payment went through",
      body: "The payment page didn't send us a reference to check. If money left your account, please don't pay again: view your order or contact us first.",
    },
    pending: {
      eyebrow: "Payment processing",
      title: "We're still confirming your payment",
      body: "Your bank or the payment provider hasn't confirmed it yet. Please don't pay again for now. We'll email you as soon as it clears, usually within a few minutes.",
    },
    unconfirmed: {
      eyebrow: "Payment not yet confirmed",
      title: "We couldn't confirm your payment just now",
      body: "If you completed the payment, it's safe and your order will update by itself. Please don't pay again. We'll email you once it's confirmed.",
    },
  }[outcome.state];

  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <div role="status" aria-live="polite">
        <p className="eyebrow text-brass">{copy.eyebrow}</p>
        <h1 className="mt-2 font-display text-3xl">{copy.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink/65">
          {copy.body}
          {orderId && outcome.state === "failed" && <> Your order <strong className="font-medium text-ink">{orderId}</strong> is saved and waiting for payment, and your bag is just as you left it.</>}
        </p>
        {outcome.state === "unconfirmed" && <p className="mt-2 text-xs text-ink/50">{outcome.message}</p>}
        {checking && <p className="mt-4 text-xs text-ink/55" aria-busy="true">Checking again automatically…</p>}
      </div>

      <div className="mt-8 flex flex-col gap-3">
        {canRetry && (
          <button
            type="button"
            onClick={() => void retry.start(orderId!, email)}
            disabled={retry.busy}
            aria-busy={retry.busy}
            className="w-full bg-ink px-6 py-4 text-sm tracking-wide text-ivory transition-colors hover:bg-terracotta disabled:cursor-wait disabled:opacity-60"
          >
            {retry.busy ? "Opening secure payment…" : "Try payment again"}
          </button>
        )}
        {waiting && !checking && (
          <button
            type="button"
            onClick={() => setRound((n) => n + 1)}
            className="w-full bg-ink px-6 py-4 text-sm tracking-wide text-ivory transition-colors hover:bg-terracotta"
          >
            Check again
          </button>
        )}
        {retry.error && (
          <p role="alert" className="text-sm text-error">
            {retry.error}
          </p>
        )}
        {orderId && (
          <Link href={`/orders/${encodeURIComponent(orderId)}`} className="w-full border border-ink px-6 py-4 text-sm tracking-wide text-ink transition-colors hover:bg-ink hover:text-ivory">
            View your order
          </Link>
        )}
        <Link href="/contact" className="label link-line mx-auto mt-2 text-ink/70 hover:text-ink">
          Contact us
        </Link>
      </div>
    </div>
  );
}

export default function PaymentCallbackPage() {
  return (
    <Suspense>
      <PaymentCallbackContent />
    </Suspense>
  );
}
