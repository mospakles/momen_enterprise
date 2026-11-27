"use client";

// The last step for a bespoke piece priced on request (or the customer's own
// design): who we are quoting for and how they want to hear back. Nothing is
// charged; the team reviews the design and sends an invoice.

import { useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import { useCustomerAuth } from "@/lib/customer-auth-context";
import { contactChannels, type ContactChannel } from "@/lib/quote";
import { Button } from "@/components/ui/Button";

export const QUOTE_FORM_ID = "quote-request";

interface Contact {
  fullName: string;
  email: string;
  phone: string;
  preferredContact: ContactChannel;
  country: string;
  state: string;
  city: string;
}

export default function QuoteRequestForm({
  line,
  onSent,
}: {
  /** The order line, in the same shape checkout sends. */
  line: () => Record<string, unknown>;
  onSent: (orderId: string, channel: ContactChannel) => void;
}) {
  const { currentUser } = useCustomerAuth();
  const saved = currentUser?.addresses[0];
  const [contact, setContact] = useState<Contact>(() => ({
    fullName: currentUser?.name ?? "",
    email: currentUser?.email ?? "",
    phone: currentUser?.phone ?? "",
    preferredContact: "whatsapp",
    country: saved?.country ?? "Nigeria",
    state: saved?.state ?? "",
    city: saved?.city ?? "",
  }));
  const [errors, setErrors] = useState<Partial<Record<keyof Contact, string>>>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const byEmail = contact.preferredContact === "email";
  // Guests always give an email for their reference; signed-in customers only
  // when they want the quote emailed (prefilled with their account email).
  const showEmail = !currentUser || byEmail;

  const set = <K extends keyof Contact>(key: K) => (value: Contact[K]) => setContact((c) => ({ ...c, [key]: value }));

  function problems() {
    const found: Partial<Record<keyof Contact, string>> = {};
    if (!contact.fullName.trim()) found.fullName = "Enter your name.";
    if (showEmail && !/^\S+@\S+\.\S+$/.test(contact.email.trim())) found.email = "Enter a valid email address.";
    const digits = contact.phone.replace(/\D/g, "").length;
    if (byEmail ? digits > 0 && digits < 7 : digits < 7) {
      found.phone = contact.preferredContact === "whatsapp" ? "Enter your WhatsApp number." : "Enter a phone number we can reach you on.";
    }
    if (!contact.country.trim()) found.country = "Enter your country.";
    if (!contact.state.trim()) found.state = "Enter your state.";
    if (!contact.city.trim()) found.city = "Enter your city.";
    return found;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const found = problems();
    setErrors(found);
    if (Object.keys(found).length) return;
    setSending(true);
    setFailure(null);
    try {
      const order = await apiRequest<{ id: string }>("/orders/quote-requests", {
        method: "POST",
        body: {
          customerEmail: currentUser ? undefined : contact.email.trim(),
          item: line(),
          contact: {
            fullName: contact.fullName.trim(),
            phone: contact.phone.trim() || undefined,
            email: byEmail ? contact.email.trim() : undefined,
            preferredContact: contact.preferredContact,
            country: contact.country.trim(),
            state: contact.state.trim(),
            city: contact.city.trim(),
          },
        },
      });
      onSent(order.id, contact.preferredContact);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't send your request. Please try again.");
      setSending(false);
    }
  }

  return (
    <form id={QUOTE_FORM_ID} onSubmit={submit} noValidate className="w-full border border-line p-5">
      <h3 className="eyebrow">Where should we send your quote?</h3>
      <p className="mt-1 text-sm text-ink/65">We&rsquo;ll review your design and send your invoice, with delivery included. Nothing is charged now.</p>

      <fieldset className="mt-5">
        <legend className="label text-ink/60">Reply to me by</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {contactChannels.map((option) => (
            <label
              key={option.value}
              className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm ${contact.preferredContact === option.value ? "border-ink" : "border-line hover:border-ink"}`}
            >
              <input
                type="radio"
                name="preferredContact"
                value={option.value}
                checked={contact.preferredContact === option.value}
                onChange={() => set("preferredContact")(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <Field id="fullName" label="Full name" value={contact.fullName} error={errors.fullName} autoComplete="name" onChange={set("fullName")} />
        {showEmail && (
          <Field
            id="email"
            label="Email"
            type="email"
            inputMode="email"
            value={contact.email}
            error={errors.email}
            autoComplete="email"
            onChange={set("email")}
            hint={byEmail ? "We send your quote and reference number here." : "We send your reference number here."}
          />
        )}
        <Field
          id="phone"
          label={contact.preferredContact === "whatsapp" ? "WhatsApp number" : byEmail ? "Phone (optional)" : "Phone"}
          type="tel"
          inputMode="tel"
          value={contact.phone}
          error={errors.phone}
          autoComplete="tel"
          onChange={set("phone")}
        />
        <Field id="country" label="Country" value={contact.country} error={errors.country} autoComplete="country-name" onChange={set("country")} />
        <Field id="state" label="State" value={contact.state} error={errors.state} autoComplete="address-level1" onChange={set("state")} />
        <Field id="city" label="City" value={contact.city} error={errors.city} autoComplete="address-level2" onChange={set("city")} />
      </div>

      {failure && <p role="alert" className="mt-4 text-sm text-error">{failure}</p>}
      <Button type="submit" size="lg" className="mt-6" disabled={sending} aria-busy={sending}>
        {sending ? "Sending…" : "Send for a quote"}
      </Button>
    </form>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  type = "text",
  inputMode,
  autoComplete,
  error,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  autoComplete?: string;
  error?: string;
  hint?: string;
}) {
  const describedBy = error ? `q-${id}-error` : hint ? `q-${id}-hint` : undefined;
  return (
    <div>
      <label htmlFor={`q-${id}`} className="label text-ink/60">{label}</label>
      <input
        id={`q-${id}`}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className={`mt-1 w-full border-b bg-transparent py-2.5 text-base outline-none transition-colors ${error ? "border-error" : "border-line focus:border-ink"}`}
      />
      {error ? (
        <p id={`q-${id}-error`} className="mt-1.5 text-xs text-error">{error}</p>
      ) : hint ? (
        <p id={`q-${id}-hint`} className="mt-1.5 text-xs text-ink/50">{hint}</p>
      ) : null}
    </div>
  );
}
