import { effectivePrice } from "./product-utils";
import type { Product } from "./types";

/** The bespoke entry for a customer's own design, created by the API's
 * campaign import. */
export const OWN_DESIGN_SLUG = "your-own-design";

export type ContactChannel = "whatsapp" | "phone" | "email";

export const contactChannels: readonly { value: ContactChannel; label: string }[] = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "phone", label: "Phone call" },
  { value: "email", label: "Email" },
];

export const contactChannelLabel = (channel?: string) =>
  contactChannels.find((option) => option.value === channel)?.label ?? "Email";

/** Completes "We'll send your invoice …". */
export const replyByPhrase = (channel?: string) =>
  channel === "whatsapp" ? "on WhatsApp" : channel === "phone" ? "by phone" : "by email";

/** A bespoke piece with no set price is sent to the team for a quote instead
 * of being paid for at checkout. */
export const isPricedOnRequest = (product: Pick<Product, "price" | "salePrice">) => effectivePrice(product) <= 0;
