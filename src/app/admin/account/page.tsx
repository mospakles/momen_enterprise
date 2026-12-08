"use client";

// The signed-in admin's own account: who they are and their two-factor
// sign-in. Every two-factor change asks for the password (and a current code
// once it's on); the API enforces the same, so a borrowed session can't
// switch it off or move it to another phone.

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useAdminAuth } from "@/lib/admin/auth-context";
import { ApiError, apiRequest } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { toast } from "@/lib/toast";
import { PageHeader, Card, ConfirmDialog } from "@/components/admin/ui/primitives";
import { Button } from "@/components/ui/Button";

const inputCls = "w-full border border-line bg-ivory px-3 py-2.5 text-sm outline-none focus:border-brass";

type Flow =
  | { step: "idle" }
  // Password (and current code, when moving or turning off) before anything changes.
  | { step: "verify"; purpose: "enable" | "move" | "disable" }
  // A new secret to scan, confirmed with a code from it.
  | { step: "scan"; purpose: "enable" | "move"; secret: string; otpauthUri: string };

const errorText = (error: unknown) =>
  error instanceof ApiError && error.status === 429
    ? "Too many attempts. Wait a minute, then try again."
    : error instanceof Error
      ? error.message
      : "That didn't work. Please try again.";

export default function AdminAccountPage() {
  const { currentUser, roleName, refreshProfile } = useAdminAuth();
  const [flow, setFlow] = useState<Flow>({ step: "idle" });
  const enabled = Boolean(currentUser?.twoFactorEnabled);

  if (!currentUser) return null;

  return (
    <div className="max-w-2xl">
      <PageHeader title="Your account" description="Your profile and how you sign in." />

      <Card className="mb-5">
        <p className="eyebrow mb-3">Profile</p>
        <dl className="space-y-1.5 text-sm">
          <Row label="Name" value={currentUser.name} />
          <Row label="Email" value={currentUser.email} />
          <Row label="Role" value={roleName} />
          {currentUser.lastLoginAt && <Row label="Last sign-in" value={formatDate(currentUser.lastLoginAt)} />}
        </dl>
        <p className="mt-3 text-xs text-ink/50">Another admin with access to Admin Users can change your name or role.</p>
      </Card>

      <Card>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow mb-1">Two-factor sign-in</p>
            <p className="text-sm text-ink/70">
              {enabled
                ? "On. Signing in needs your password and a code from your authenticator app."
                : "Off. Anyone with your password can sign in. Turn it on to also need a code from an app on your phone."}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium ${enabled ? "border-brass/50 bg-brass/5 text-brass" : "border-line text-ink/60"}`}
          >
            {enabled ? "On" : "Off"}
          </span>
        </div>

        {flow.step === "idle" && (
          <div className="mt-5 flex flex-wrap gap-3">
            {enabled ? (
              <>
                <Button variant="secondary" onClick={() => setFlow({ step: "verify", purpose: "move" })}>
                  Move to a new phone
                </Button>
                <button onClick={() => setFlow({ step: "verify", purpose: "disable" })} className="text-sm text-error hover:underline">
                  Turn off
                </button>
              </>
            ) : (
              <Button onClick={() => setFlow({ step: "verify", purpose: "enable" })}>Turn on two-factor</Button>
            )}
          </div>
        )}

        {flow.step === "verify" && (
          <VerifyStep
            purpose={flow.purpose}
            needsCode={enabled}
            onCancel={() => setFlow({ step: "idle" })}
            onStarted={(secret, otpauthUri) => setFlow({ step: "scan", purpose: flow.purpose as "enable" | "move", secret, otpauthUri })}
            onDisabled={async () => {
              await refreshProfile();
              setFlow({ step: "idle" });
              toast("Two-factor is off", { description: "Signing in now needs only your password." });
            }}
          />
        )}

        {flow.step === "scan" && (
          <ScanStep
            secret={flow.secret}
            otpauthUri={flow.otpauthUri}
            moving={flow.purpose === "move"}
            onCancel={() => setFlow({ step: "idle" })}
            onConfirmed={async () => {
              await refreshProfile();
              setFlow({ step: "idle" });
              toast(flow.purpose === "move" ? "Moved to your new phone" : "Two-factor is on", {
                description: "You'll be asked for a code each time you sign in.",
                variant: "success",
              });
            }}
          />
        )}
      </Card>
    </div>
  );
}

/** Proves it's the account owner: password, plus a current code once on. */
function VerifyStep({
  purpose,
  needsCode,
  onCancel,
  onStarted,
  onDisabled,
}: {
  purpose: "enable" | "move" | "disable";
  needsCode: boolean;
  onCancel: () => void;
  onStarted: (secret: string, otpauthUri: string) => void;
  onDisabled: () => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const ready = password.length > 0 && (!needsCode || /^\d{6}$/.test(code)) && !busy;
  const proof = { password, ...(needsCode ? { code } : {}) };

  async function run() {
    setBusy(true);
    setError(null);
    try {
      if (purpose === "disable") {
        await apiRequest("/admin/auth/2fa/disable", { method: "POST", body: proof });
        await onDisabled();
      } else {
        const { secret, otpauthUri } = await apiRequest<{ secret: string; otpauthUri: string }>("/admin/auth/2fa/begin", { method: "POST", body: proof });
        onStarted(secret, otpauthUri);
      }
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <form
      className="mt-5 space-y-4 border-t border-line pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        if (purpose === "disable") setConfirmOff(true);
        else void run();
      }}
    >
      <p className="text-sm text-ink/70">
        {purpose === "enable"
          ? "First, confirm it's you."
          : purpose === "move"
            ? "Confirm it's you with your password and a code from your current phone. That phone keeps working until the new one is set up."
            : "Confirm it's you with your password and a current code."}
      </p>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs text-ink/60">Password</span>
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} autoFocus />
      </label>
      {needsCode && <CodeInput label="Code from your authenticator app" value={code} onChange={setCode} />}
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <div className="flex gap-3">
        <Button type="submit" disabled={!ready}>
          {busy ? "Checking…" : purpose === "disable" ? "Turn off two-factor" : "Continue"}
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
      <ConfirmDialog
        open={confirmOff}
        onClose={() => setConfirmOff(false)}
        onConfirm={() => void run()}
        title="Turn off two-factor?"
        description="Anyone who learns your password will be able to sign in as you."
        confirmLabel="Turn off"
        danger
      />
    </form>
  );
}

/** Shows the new secret as a QR code (drawn here, never sent anywhere) and
 * a typed fallback, then confirms with a code from the app. */
function ScanStep({
  secret,
  otpauthUri,
  moving,
  onCancel,
  onConfirmed,
}: {
  secret: string;
  otpauthUri: string;
  moving: boolean;
  onCancel: () => void;
  onConfirmed: () => Promise<void>;
}) {
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(otpauthUri, { margin: 1, width: 200, errorCorrectionLevel: "M" })
      .then((url) => active && setQr(url))
      .catch(() => active && setQr(null));
    return () => {
      active = false;
    };
  }, [otpauthUri]);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await apiRequest("/admin/auth/2fa/confirm", { method: "POST", body: { code } });
      await onConfirmed();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <form
      className="mt-5 border-t border-line pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (/^\d{6}$/.test(code) && !busy) void confirm();
      }}
    >
      <ol className="space-y-5 text-sm text-ink/75">
        <li>
          <p className="font-medium text-ink">1. Scan this with your authenticator app{moving ? " on the new phone" : ""}</p>
          <p className="mt-1 text-xs text-ink/55">Google Authenticator, Microsoft Authenticator, 1Password and similar apps all work.</p>
          <div className="mt-3 flex flex-wrap items-center gap-5">
            <div className="flex h-[200px] w-[200px] items-center justify-center border border-line bg-white">
              {qr ? (
                // eslint-disable-next-line @next/next/no-img-element -- generated data URL, not a remote image
                <img src={qr} alt="QR code for your authenticator app" width={200} height={200} />
              ) : (
                <span className="text-xs text-ink/40">Preparing code…</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-ink/55">Can&apos;t scan? Enter this key in the app instead:</p>
              <p className="mt-1 break-all font-mono text-sm tracking-wider" aria-label="Setup key">
                {secret.match(/.{1,4}/g)?.join(" ")}
              </p>
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(secret).then(() => toast("Key copied"), () => undefined)}
                className="mt-2 text-xs text-clay hover:text-brass"
              >
                Copy key
              </button>
            </div>
          </div>
        </li>
        <li>
          <p className="font-medium text-ink">2. Enter the 6-digit code the app shows</p>
          <div className="mt-2 max-w-[220px]">
            <CodeInput label="Code" value={code} onChange={setCode} autoFocus />
          </div>
        </li>
      </ol>
      {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
      <div className="mt-5 flex gap-3">
        <Button type="submit" disabled={!/^\d{6}$/.test(code) || busy}>{busy ? "Checking…" : moving ? "Finish moving" : "Turn on"}</Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
      {moving && <p className="mt-3 text-xs text-ink/50">Until you finish, your old phone keeps working.</p>}
    </form>
  );
}

function CodeInput({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs text-ink/60">{label}</span>
      <input
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        className={`${inputCls} font-mono tracking-[0.3em]`}
        autoFocus={autoFocus}
      />
    </label>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-ink/50">{label}</dt>
      <dd className="text-right text-ink/85">{value}</dd>
    </div>
  );
}
