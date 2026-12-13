"use client";

import { useState } from "react";
import { ArrowRight, CheckCircle2, Mic, MessageCircle, Phone, ShieldCheck, Users } from "lucide-react";
import { getSupabaseBrowserClient } from "@/client/supabase";
import { getUi } from "@/shared/i18n/ui";
import { normalizePhoneE164 } from "@/shared/phone";
import { LANG_LABELS, type Lang } from "@/shared/types";

export function AuthScreen({
  supabaseConfigured,
  supabaseUrl,
  supabasePublishableKey,
  demoEnabled = false,
  fakeOtpEnabled = false,
  onAuthenticated,
  onStartDemo,
}: {
  supabaseConfigured: boolean;
  supabaseUrl?: string | null;
  supabasePublishableKey?: string | null;
  demoEnabled?: boolean;
  fakeOtpEnabled?: boolean;
  onAuthenticated: () => Promise<void>;
  onStartDemo: () => void;
}) {
  const [lang, setLang] = useState<Lang>("en");
  const [phoneInput, setPhoneInput] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [normalizedPhone, setNormalizedPhone] = useState<string | null>(null);
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ui = getUi(lang);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const e164 = normalizePhoneE164(phoneInput);
    if (!e164) {
      setError("Please enter a valid 10-digit Indian mobile number.");
      return;
    }

    if (fakeOtpEnabled) {
      setBusy(true);
      try {
        const res = await fetch("/api/auth/fake-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "send", phone: e164 }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string; hint?: string };
        if (!res.ok) {
          setError(data.error ?? "Could not send test OTP.");
        } else {
          setNormalizedPhone(e164);
          setOtpHint(data.hint ?? "123456");
          setStep("otp");
        }
      } catch {
        setError("Network error. Please try again.");
      } finally {
        setBusy(false);
      }
      return;
    }

    const supabase = getSupabaseBrowserClient(supabaseUrl, supabasePublishableKey);
    if (!supabase || !supabaseConfigured) {
      setError("Authentication service is not configured yet. Please check SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.");
      return;
    }
    setBusy(true);
    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({ phone: e164 });
      if (otpErr) {
        setError(otpErr.message);
      } else {
        setNormalizedPhone(e164);
        setStep("otp");
      }
    } catch {
      setError("Could not send OTP. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!normalizedPhone || otpInput.trim().length < 6) {
      setError("Please enter the 6-digit OTP sent to your phone.");
      return;
    }

    if (fakeOtpEnabled) {
      setBusy(true);
      try {
        const res = await fetch("/api/auth/fake-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "verify", phone: normalizedPhone, token: otpInput.trim() }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setError(data.error ?? "OTP verification failed.");
        } else {
          await onAuthenticated();
        }
      } catch {
        setError("Network error. Please retry.");
      } finally {
        setBusy(false);
      }
      return;
    }

    const supabase = getSupabaseBrowserClient(supabaseUrl, supabasePublishableKey);
    if (!supabase) return;
    setBusy(true);
    try {
      const { error: verifyErr } = await supabase.auth.verifyOtp({
        phone: normalizedPhone,
        token: otpInput.trim(),
        type: "sms",
      });
      if (verifyErr) {
        setError(verifyErr.message);
      } else {
        await onAuthenticated();
      }
    } catch {
      setError("OTP verification failed. Please retry.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#faf7f2]">
      <header className="sticky top-0 z-30 shrink-0 bg-gradient-to-br from-indigo-950 via-indigo-900 to-indigo-800 text-white px-5 pt-9 pb-7 rounded-b-3xl shadow-lg">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-saffron-400">
              {ui.appTagline}
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight mt-0.5">Karigan</h1>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-white/12 text-[11px] font-semibold text-indigo-100 border border-white/15">
            6 Languages
          </span>
        </div>
        <p className="mt-2 text-xs text-indigo-200 leading-relaxed">{ui.signInSubtitle}</p>

        <div className="mt-4 flex gap-1.5 overflow-x-auto pb-0.5">
          {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 transition-colors ${
                lang === code
                  ? "bg-saffron-600 text-white shadow-sm"
                  : "bg-white/10 text-indigo-100 hover:bg-white/20"
              }`}
            >
              {LANG_LABELS[code].native}
            </button>
          ))}
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-5 py-6 flex flex-col justify-between gap-5">
        <div className="space-y-4">
          <section className="rounded-2xl bg-white border border-stone-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-900 flex items-center justify-center shrink-0">
                {step === "phone" ? <Phone className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
              </div>
              <div>
                <h2 className="font-bold text-base text-stone-900">{ui.signInTitle}</h2>
                <p className="text-xs text-stone-500">
                  {step === "otp" && normalizedPhone
                    ? `OTP sent to ${normalizedPhone}`
                    : "Fast, passwordless sign-in for your workshop"}
                </p>
              </div>
            </div>

            {step === "phone" ? (
              <form onSubmit={handleSendOtp} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    {ui.phoneLabel}
                  </label>
                  <div className="flex items-center rounded-xl border border-stone-300 bg-stone-50 focus-within:bg-white focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-600/15 overflow-hidden transition-all">
                    <span className="px-3.5 py-3 text-sm font-bold text-stone-600 border-r border-stone-200 bg-stone-100/70">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="98400 12345"
                      className="flex-1 px-3.5 py-3 text-sm font-medium bg-transparent focus:outline-none"
                      disabled={busy}
                    />
                  </div>
                </div>
                {error && (
                  <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-indigo-900 hover:bg-indigo-800 text-white text-sm font-bold shadow-sm disabled:opacity-50 transition-colors"
                >
                  <span>{busy ? ui.sendingOtp : ui.sendOtp}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                {otpHint && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                    Test OTP mode: enter <strong>{otpHint}</strong>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    {ui.otpLabel}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className="w-full px-3.5 py-3 text-center tracking-[0.45em] text-lg font-bold rounded-xl border border-stone-300 bg-stone-50 focus:bg-white focus:border-indigo-600 focus:outline-none"
                    disabled={busy}
                  />
                </div>
                {error && (
                  <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 transition-colors"
                >
                  {busy ? ui.verifyingOtp : ui.verifyOtp}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStep("phone");
                    setOtpInput("");
                    setError(null);
                  }}
                  className="w-full text-xs font-semibold text-indigo-800 hover:underline py-1"
                >
                  {ui.changeNumber}
                </button>
              </form>
            )}
          </section>

          {/* Workshop capabilities */}
          <section className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-white/80 border border-stone-200 p-3 space-y-1">
              <Mic className="w-4 h-4 text-saffron-600 mx-auto" />
              <div className="text-[11px] font-bold text-stone-800">Voice Orders</div>
              <div className="text-[10px] text-stone-500">Speak naturally</div>
            </div>
            <div className="rounded-2xl bg-white/80 border border-stone-200 p-3 space-y-1">
              <Users className="w-4 h-4 text-indigo-800 mx-auto" />
              <div className="text-[11px] font-bold text-stone-800">Team Tasks</div>
              <div className="text-[10px] text-stone-500">Live progress</div>
            </div>
            <div className="rounded-2xl bg-white/80 border border-stone-200 p-3 space-y-1">
              <MessageCircle className="w-4 h-4 text-emerald-700 mx-auto" />
              <div className="text-[11px] font-bold text-stone-800">WhatsApp</div>
              <div className="text-[10px] text-stone-500">1-tap updates</div>
            </div>
          </section>
        </div>

        <footer className="text-center space-y-2 pb-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] text-stone-500">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Tailoring · Carpentry · Masonry · Painting · Decoration</span>
          </div>
          {demoEnabled && (
            <div>
              <button
                type="button"
                onClick={onStartDemo}
                className="text-xs font-semibold text-indigo-800 hover:underline"
              >
                {ui.tryDemo}
              </button>
            </div>
          )}
        </footer>
      </main>
    </div>
  );
}
