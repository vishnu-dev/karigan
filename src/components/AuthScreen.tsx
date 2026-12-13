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
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#09090B] text-[#F4F4F5] relative">
      {/* Subtle ambient radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72"
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 50% 0%, rgba(56, 189, 248, 0.08) 0%, transparent 72%)",
        }}
      />

      <header className="relative z-10 px-6 sm:px-8 pt-10 pb-6 shrink-0">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#A1A1AA]">
              {ui.appTagline}
            </p>
            <h1 className="font-editorial text-4xl tracking-[-0.02em] text-[#F4F4F5] mt-1">
              Karigan
            </h1>
          </div>
          <span className="px-3 py-1 rounded-full glass-surface text-[11px] font-medium text-[#A1A1AA]">
            6 Languages
          </span>
        </div>
        <p className="mt-2.5 text-sm text-[#A1A1AA] leading-relaxed">{ui.signInSubtitle}</p>

        <div className="mt-5 flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium shrink-0 tactile-press border ${
                lang === code
                  ? "bg-[#F4F4F5] text-[#09090B] border-[#F4F4F5]"
                  : "bg-white/[0.03] text-[#A1A1AA] border-white/[0.08] hover:bg-white/[0.07] hover:text-[#F4F4F5]"
              }`}
            >
              {LANG_LABELS[code].native}
            </button>
          ))}
        </div>
      </header>

      <main className="relative z-10 min-h-0 flex-1 overflow-y-auto px-6 sm:px-8 py-4 flex flex-col justify-between gap-6 no-scrollbar">
        <div className="space-y-5">
          <section className="rounded-3xl glass-surface p-6 space-y-5 animate-spring-up">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/[0.1] text-[#F4F4F5] flex items-center justify-center shrink-0">
                {step === "phone" ? <Phone className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4 text-sky-300" />}
              </div>
              <div>
                <h2 className="font-semibold text-base text-[#F4F4F5] tracking-tight">{ui.signInTitle}</h2>
                <p className="text-xs text-[#A1A1AA]">
                  {step === "otp" && normalizedPhone
                    ? `OTP sent to ${normalizedPhone}`
                    : "Fast, passwordless sign-in for your workshop"}
                </p>
              </div>
            </div>

            {step === "phone" ? (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#A1A1AA] mb-2">
                    {ui.phoneLabel}
                  </label>
                  <div className="flex items-center rounded-2xl border border-white/[0.1] bg-white/[0.03] focus-within:bg-white/[0.05] focus-within:border-sky-400/50 overflow-hidden transition-colors">
                    <span className="px-4 py-3.5 text-sm font-semibold text-[#A1A1AA] border-r border-white/[0.08]">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="98400 12345"
                      className="flex-1 px-4 py-3.5 text-sm font-medium bg-transparent text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
                      disabled={busy}
                    />
                  </div>
                </div>
                {error && (
                  <p className="text-xs font-medium text-rose-200 bg-rose-500/10 border border-rose-500/25 rounded-2xl px-3.5 py-2.5">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-full bg-[#F4F4F5] hover:bg-white text-[#09090B] text-sm font-semibold tactile-press disabled:opacity-40"
                >
                  <span>{busy ? ui.sendingOtp : ui.sendOtp}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                {otpHint && (
                  <div className="rounded-2xl bg-amber-400/10 border border-amber-400/25 px-3.5 py-2.5 text-xs text-amber-200">
                    Test OTP mode: enter <strong>{otpHint}</strong>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-[#A1A1AA] mb-2">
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
                    className="w-full px-4 py-3.5 text-center tracking-[0.45em] text-lg font-semibold rounded-2xl border border-white/[0.1] bg-white/[0.03] text-[#F4F4F5] placeholder:text-[#71717A] focus:bg-white/[0.05] focus:border-sky-400/50 focus:outline-none"
                    disabled={busy}
                  />
                </div>
                {error && (
                  <p className="text-xs font-medium text-rose-200 bg-rose-500/10 border border-rose-500/25 rounded-2xl px-3.5 py-2.5">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-full bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-400/40 text-emerald-200 text-sm font-semibold tactile-press disabled:opacity-40"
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
                  className="w-full text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] py-1 transition-colors"
                >
                  {ui.changeNumber}
                </button>
              </form>
            )}
          </section>

          {/* Workshop capabilities */}
          <section className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-2xl glass-surface p-3.5 space-y-1.5">
              <Mic className="w-4 h-4 text-sky-300 mx-auto" strokeWidth={1.75} />
              <div className="text-[11px] font-medium text-[#F4F4F5]">Voice Orders</div>
              <div className="text-[10px] text-[#71717A]">Speak naturally</div>
            </div>
            <div className="rounded-2xl glass-surface p-3.5 space-y-1.5">
              <Users className="w-4 h-4 text-[#E4E4E7] mx-auto" strokeWidth={1.75} />
              <div className="text-[11px] font-medium text-[#F4F4F5]">Team Tasks</div>
              <div className="text-[10px] text-[#71717A]">Live progress</div>
            </div>
            <div className="rounded-2xl glass-surface p-3.5 space-y-1.5">
              <MessageCircle className="w-4 h-4 text-emerald-300 mx-auto" strokeWidth={1.75} />
              <div className="text-[11px] font-medium text-[#F4F4F5]">WhatsApp</div>
              <div className="text-[10px] text-[#71717A]">1-tap updates</div>
            </div>
          </section>
        </div>

        <footer className="text-center space-y-3 pb-4">
          <div className="inline-flex items-center gap-1.5 text-[11px] text-[#71717A]">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400/80" />
            <span>Tailoring · Carpentry · Masonry · Painting · Decoration</span>
          </div>
          {demoEnabled && (
            <div>
              <button
                type="button"
                onClick={onStartDemo}
                className="px-4 py-2 rounded-full glass-surface hover:bg-white/[0.08] text-xs font-medium text-sky-300 hover:text-sky-200 tactile-press"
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
