/**
 * The bag stays intact while the shopper is on the payment provider's page:
 * if they cancel, the card is declined or they close the tab, it's still
 * there when they come back. It's emptied only once the order is confirmed
 * as paid (see the confirmation page).
 *
 * localStorage, not sessionStorage: some bank apps return the shopper to the
 * callback in a new tab.
 */
const PAYING_BAG_KEY = "momen.paying-bag";

/** Checkout form progress, kept while the shopper is on the checkout. */
export const CHECKOUT_FORM_KEY = "momen.checkout.form";
/** The unpaid card order the checkout reuses if the payment page fails to open. */
export const PAYMENT_RETRY_KEY = "momen.checkout.payment-retry";

export function rememberPayingBag(orderId: string, itemIds: string[]) {
  try {
    localStorage.setItem(PAYING_BAG_KEY, JSON.stringify({ orderId, itemIds }));
  } catch {
    // storage unavailable — the bag just won't be emptied automatically
  }
}

export function readPayingBag(): { orderId?: string; itemIds: string[] } {
  try {
    const parsed = JSON.parse(localStorage.getItem(PAYING_BAG_KEY) ?? "{}") as { orderId?: unknown; itemIds?: unknown };
    return {
      orderId: typeof parsed.orderId === "string" ? parsed.orderId : undefined,
      itemIds: Array.isArray(parsed.itemIds) ? parsed.itemIds.filter((id): id is string => typeof id === "string") : [],
    };
  } catch {
    return { itemIds: [] };
  }
}

/** Forget the paid-for bag and the checkout's in-progress state. */
export function forgetCheckout() {
  try {
    localStorage.removeItem(PAYING_BAG_KEY);
    sessionStorage.removeItem(CHECKOUT_FORM_KEY);
    sessionStorage.removeItem(PAYMENT_RETRY_KEY);
  } catch {
    // storage unavailable
  }
}
