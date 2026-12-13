"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BrickWall,
  Check,
  CheckCircle2,
  ClipboardList,
  Hammer,
  Keyboard,
  Mic,
  Paintbrush,
  Scissors,
  Send,
  Sparkles,
  Volume2,
} from "lucide-react";
import { startListening, type ListenHandle } from "@/client/audio/stt";
import { speakText, stopSpeaking } from "@/client/audio/tts";
import type { HealthInfo } from "@/components/ChatScreen";
import { VoiceOrb, type VoicePhase } from "@/components/VoiceOrb";
import { getUi } from "@/shared/i18n/ui";
import {
  computeNextOnboardingStep,
  getOnboardingCreatedMessage,
  getOnboardingPrompt,
  TRADE_DEFAULT_UNIT,
  TRADE_LABELS,
  type OnboardingDraft,
  type OnboardingStep,
} from "@/shared/onboarding";
import { LANG_LABELS, type Lang, type MeasurementUnit, type Trade } from "@/shared/types";

const TRADES: Array<{
  id: Trade;
  label: string;
  defaultUnit: MeasurementUnit;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "tailoring", label: "Tailoring", defaultUnit: "in", icon: Scissors },
  { id: "carpentry", label: "Carpentry", defaultUnit: "ft", icon: Hammer },
  { id: "masonry", label: "Masonry", defaultUnit: "ft", icon: BrickWall },
  { id: "painting", label: "Painting", defaultUnit: "ft", icon: Paintbrush },
  { id: "decoration", label: "Decoration", defaultUnit: "ft", icon: Sparkles },
];

interface OnboardingTurn {
  id: string;
  role: "assistant" | "user";
  text: string;
}

function makeTurnId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function OnboardingScreen({
  phone,
  health,
  initialLang = "en",
  onCreated,
  onSignOut,
}: {
  phone: string | null;
  health?: HealthInfo;
  initialLang?: Lang;
  onCreated: () => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const initialDraft: OnboardingDraft = {
    leaderName: "",
    workshopName: "",
    city: "",
    trade: null,
    defaultLanguage: initialLang,
    defaultUnit: "in",
  };

  const [mode, setMode] = useState<"voice" | "form">("voice");
  const [draft, setDraft] = useState<OnboardingDraft>(initialDraft);
  const [step, setStep] = useState<OnboardingStep>("leaderName");
  const [turns, setTurns] = useState<OnboardingTurn[]>(() => [
    {
      id: "greeting",
      role: "assistant",
      text: getOnboardingPrompt("leaderName", initialDraft, { isGreeting: true }),
    },
  ]);

  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [level, setLevel] = useState(0);
  const [interim, setInterim] = useState("");
  const [textOpen, setTextOpen] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [forceBrowserStt, setForceBrowserStt] = useState(false);
  const [online, setOnline] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const cloudVoiceEnabled =
    (health?.voiceEngine ? health.voiceEngine !== "browser" : Boolean(health?.sarvam || health?.gemini)) &&
    !forceBrowserStt;
  const ttsSpeaker = health?.defaultSpeaker || "Aoede";

  const draftRef = useRef<OnboardingDraft>(draft);
  draftRef.current = draft;
  const stepRef = useRef<OnboardingStep>(step);
  stepRef.current = step;
  const modeRef = useRef<"voice" | "form">(mode);
  modeRef.current = mode;

  const listenRef = useRef<ListenHandle | null>(null);
  const hasInteractedRef = useRef(false);
  const unmountedRef = useRef(false);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const startVoiceListenRef = useRef<() => void>(() => {});

  const ui = getUi(draft.defaultLanguage);

  useEffect(() => {
    unmountedRef.current = false;
    if (typeof window !== "undefined") {
      setOnline(navigator.onLine);
      const goOnline = () => setOnline(true);
      const goOffline = () => setOnline(false);
      window.addEventListener("online", goOnline);
      window.addEventListener("offline", goOffline);
      return () => {
        unmountedRef.current = true;
        listenRef.current?.stop();
        stopSpeaking();
        window.removeEventListener("online", goOnline);
        window.removeEventListener("offline", goOffline);
      };
    }
    return () => {
      unmountedRef.current = true;
      listenRef.current?.stop();
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, interim]);

  const speakPrompt = useCallback(
    (text: string, lang: Lang, opts?: { autoListenAfter?: boolean }) => {
      if (unmountedRef.current || modeRef.current !== "voice") return;
      void speakText({
        text,
        lang,
        cloudTtsEnabled: cloudVoiceEnabled,
        speaker: ttsSpeaker,
        onStart: () => {
          if (!unmountedRef.current) setPhase("speaking");
        },
        onEnd: () => {
          if (unmountedRef.current) return;
          setPhase("idle");
          if (opts?.autoListenAfter && hasInteractedRef.current && modeRef.current === "voice") {
            window.setTimeout(() => {
              if (!unmountedRef.current && modeRef.current === "voice") {
                startVoiceListenRef.current();
              }
            }, 250);
          }
        },
        onNotice: (msg) => {
          if (!unmountedRef.current) setNotice(msg);
        },
      });
    },
    [cloudVoiceEnabled, ttsSpeaker],
  );

  useEffect(() => {
    const greeting = getOnboardingPrompt("leaderName", draftRef.current, { isGreeting: true });
    speakPrompt(greeting, draftRef.current.defaultLanguage, { autoListenAfter: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createWorkshop = useCallback(
    async (target: OnboardingDraft) => {
      setError(null);
      const finalTrade: Trade = target.trade ?? "tailoring";
      if (
        target.workshopName.trim().length < 2 ||
        target.city.trim().length < 2 ||
        target.leaderName.trim().length < 2
      ) {
        setError("Please fill in your name, workshop name, and city.");
        return;
      }

      setBusy(true);
      setPhase("thinking");
      try {
        const res = await fetch("/api/onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workshopName: target.workshopName.trim(),
            city: target.city.trim(),
            trade: finalTrade,
            defaultLanguage: target.defaultLanguage,
            defaultUnit: target.defaultUnit,
            leaderName: target.leaderName.trim(),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setError(data.error ?? "Could not create workshop.");
          setPhase("idle");
        } else {
          const doneMsg = getOnboardingCreatedMessage({ ...target, trade: finalTrade });
          setTurns((prev) => [...prev, { id: makeTurnId(), role: "assistant", text: doneMsg }]);
          if (modeRef.current === "voice") {
            speakPrompt(doneMsg, target.defaultLanguage, { autoListenAfter: false });
          }
          await onCreated();
        }
      } catch {
        setError("Network error. Please retry.");
        setPhase("idle");
      } finally {
        setBusy(false);
      }
    },
    [onCreated, speakPrompt],
  );

  const handleUtterance = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || busy) return;
      setError(null);
      setInterim("");
      setTurns((prev) => [...prev, { id: makeTurnId(), role: "user", text }]);
      setPhase("thinking");

      try {
        const res = await fetch("/api/onboarding/parse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            step: stepRef.current,
            draft: draftRef.current,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          draft?: OnboardingDraft;
          nextStep?: OnboardingStep;
          confirmed?: boolean;
          replyText?: string;
          error?: string;
        };

        if (!res.ok || !data.draft || !data.nextStep) {
          setError(data.error ?? "Could not understand that. Please try again.");
          setPhase("idle");
          return;
        }

        setDraft(data.draft);
        draftRef.current = data.draft;
        setStep(data.nextStep);
        stepRef.current = data.nextStep;

        if (data.confirmed) {
          await createWorkshop(data.draft);
          return;
        }

        const reply = data.replyText || getOnboardingPrompt(data.nextStep, data.draft);
        setTurns((prev) => [...prev, { id: makeTurnId(), role: "assistant", text: reply }]);
        speakPrompt(reply, data.draft.defaultLanguage, { autoListenAfter: true });
      } catch {
        setError("Network error. Please try again.");
        setPhase("idle");
      }
    },
    [busy, createWorkshop, speakPrompt],
  );

  const startVoiceListen = useCallback(() => {
    if (!online || busy) return;
    stopSpeaking();
    listenRef.current?.stop();
    setError(null);
    setInterim("");
    hasInteractedRef.current = true;

    listenRef.current = startListening({
      cloudSttEnabled: cloudVoiceEnabled,
      lang: draftRef.current.defaultLanguage,
      onLevel: setLevel,
      onInterim: setInterim,
      onStateChange: (s) => {
        if (!unmountedRef.current) setPhase(s);
      },
      onResult: (res) => {
        setLevel(0);
        if (!res.text.trim()) {
          setPhase("idle");
          return;
        }
        void handleUtterance(res.text);
      },
      onError: (msg) => {
        setLevel(0);
        setPhase("idle");
        setError(msg);
      },
      onNotice: (msg) => setNotice(msg),
      onFallbackToBrowser: () => setForceBrowserStt(true),
      onIdleTimeout: () => {
        setLevel(0);
        setPhase("idle");
      },
    });
  }, [busy, cloudVoiceEnabled, handleUtterance, online]);

  startVoiceListenRef.current = startVoiceListen;

  const handleOrbTap = () => {
    if (busy) return;
    if (phase === "listening") {
      listenRef.current?.stop();
      setLevel(0);
      setPhase("idle");
      return;
    }
    if (phase === "speaking") {
      stopSpeaking();
      startVoiceListen();
      return;
    }
    startVoiceListen();
  };

  const handleSelectLanguage = (code: Lang) => {
    const nextDraft: OnboardingDraft = { ...draftRef.current, defaultLanguage: code };
    setDraft(nextDraft);
    draftRef.current = nextDraft;

    if (mode === "voice") {
      listenRef.current?.stop();
      stopSpeaking();
      const prompt = getOnboardingPrompt(stepRef.current, nextDraft, {
        isGreeting: turns.length <= 1 && stepRef.current === "leaderName",
      });
      setTurns((prev) => [...prev, { id: makeTurnId(), role: "assistant", text: prompt }]);
      speakPrompt(prompt, code, { autoListenAfter: false });
    }
  };

  const handleQuickTradeSelect = (selectedTrade: Trade) => {
    listenRef.current?.stop();
    stopSpeaking();
    const nextDraft: OnboardingDraft = {
      ...draftRef.current,
      trade: selectedTrade,
      defaultUnit: TRADE_DEFAULT_UNIT[selectedTrade],
    };
    setDraft(nextDraft);
    draftRef.current = nextDraft;
    const nextStep = computeNextOnboardingStep(nextDraft);
    setStep(nextStep);
    stepRef.current = nextStep;
    const reply = getOnboardingPrompt(nextStep, nextDraft);
    setTurns((prev) => [
      ...prev,
      { id: makeTurnId(), role: "user", text: TRADE_LABELS[nextDraft.defaultLanguage][selectedTrade] },
      { id: makeTurnId(), role: "assistant", text: reply },
    ]);
    speakPrompt(reply, nextDraft.defaultLanguage, { autoListenAfter: hasInteractedRef.current });
  };

  const handleJumpToStep = (targetStep: OnboardingStep) => {
    listenRef.current?.stop();
    stopSpeaking();
    setStep(targetStep);
    stepRef.current = targetStep;
    const prompt = getOnboardingPrompt(targetStep, draftRef.current);
    setTurns((prev) => [...prev, { id: makeTurnId(), role: "assistant", text: prompt }]);
    speakPrompt(prompt, draftRef.current.defaultLanguage, { autoListenAfter: hasInteractedRef.current });
  };

  const handleSwitchMode = (nextMode: "voice" | "form") => {
    if (nextMode === mode) return;
    listenRef.current?.stop();
    stopSpeaking();
    setPhase("idle");
    setLevel(0);
    setError(null);
    setMode(nextMode);
    if (nextMode === "voice") {
      const nextStep = computeNextOnboardingStep(draftRef.current);
      setStep(nextStep);
      stepRef.current = nextStep;
      const prompt = getOnboardingPrompt(nextStep, draftRef.current);
      setTurns((prev) => [...prev, { id: makeTurnId(), role: "assistant", text: prompt }]);
      speakPrompt(prompt, draftRef.current.defaultLanguage, { autoListenAfter: false });
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = draftText.trim();
    if (!t || busy) return;
    setDraftText("");
    void handleUtterance(t);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await createWorkshop({
      ...draft,
      trade: draft.trade ?? "tailoring",
    });
  };

  const orbLabel =
    phase === "listening"
      ? ui.listening
      : phase === "thinking"
        ? ui.thinking
        : phase === "speaking"
          ? ui.speaking
          : ui.tapToSpeak;

  const progressItems: Array<{
    step: OnboardingStep;
    label: string;
    value: string;
    filled: boolean;
  }> = [
    {
      step: "leaderName",
      label: ui.leaderName,
      value: draft.leaderName.trim(),
      filled: draft.leaderName.trim().length >= 2,
    },
    {
      step: "workshopName",
      label: ui.workshopName,
      value: draft.workshopName.trim(),
      filled: draft.workshopName.trim().length >= 2,
    },
    {
      step: "city",
      label: ui.city,
      value: draft.city.trim(),
      filled: draft.city.trim().length >= 2,
    },
    {
      step: "trade",
      label: ui.trade,
      value: draft.trade ? TRADE_LABELS[draft.defaultLanguage][draft.trade] : "",
      filled: draft.trade !== null,
    },
  ];

  const isComplete = computeNextOnboardingStep(draft) === "confirm";

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#FAF8F5] text-[#18181B]">
      <header className="sticky top-0 z-30 shrink-0 bg-[#FAF8F5]/85 backdrop-blur-xl border-b border-zinc-900/[0.06] px-5 sm:px-7 pt-6 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-sky-600">
              Karigan Onboarding
            </p>
            <h1 className="font-editorial text-2xl tracking-[-0.02em] mt-0.5">{ui.createWorkshopTitle}</h1>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-full bg-zinc-900/[0.05] p-0.5 border border-zinc-900/[0.08]">
              <button
                type="button"
                onClick={() => handleSwitchMode("voice")}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                  mode === "voice" ? "bg-[#18181B] text-white" : "text-[#52525B] hover:text-[#18181B]"
                }`}
              >
                <Mic className="w-3 h-3" />
                <span>Voice</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode("form")}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                  mode === "form" ? "bg-[#18181B] text-white" : "text-[#52525B] hover:text-[#18181B]"
                }`}
              >
                <ClipboardList className="w-3 h-3" />
                <span>Form</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="text-xs font-medium text-[#52525B] hover:text-[#18181B] transition-colors px-1"
            >
              {ui.signOut}
            </button>
          </div>
        </div>

        <p className="mt-1 text-xs text-[#52525B]">
          {ui.createWorkshopSubtitle} {phone ? `(${phone})` : ""}
        </p>

        {/* Language selector */}
        <div className="mt-3 flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => handleSelectLanguage(code)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0 tactile-press border ${
                draft.defaultLanguage === code
                  ? "bg-[#18181B] text-white border-[#18181B]"
                  : "bg-white/65 text-[#52525B] border-zinc-900/[0.08] hover:bg-white hover:text-[#18181B]"
              }`}
            >
              {LANG_LABELS[code].native}
            </button>
          ))}
        </div>
      </header>

      {mode === "voice" ? (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 sm:px-7 py-4 space-y-4 no-scrollbar">
            {/* Live captured workshop summary */}
            <section className="rounded-3xl glass-surface p-3.5">
              <div className="grid grid-cols-2 gap-2">
                {progressItems.map((item) => {
                  const active = step === item.step;
                  return (
                    <button
                      key={item.step}
                      type="button"
                      onClick={() => handleJumpToStep(item.step)}
                      className={`text-left px-3 py-2 rounded-2xl border transition-colors tactile-press ${
                        active
                          ? "bg-sky-50/90 border-sky-400/50"
                          : item.filled
                            ? "bg-emerald-50/60 border-emerald-500/25"
                            : "bg-white/55 border-zinc-900/[0.07] hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-[#71717A] truncate">
                          {item.label}
                        </span>
                        {item.filled && <Check className="w-3 h-3 text-emerald-600 shrink-0" />}
                      </div>
                      <p
                        className={`mt-0.5 text-xs font-semibold truncate ${
                          item.filled ? "text-[#18181B]" : "text-[#A1A1AA]"
                        }`}
                      >
                        {item.filled ? item.value : "—"}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Conversational voice transcript */}
            <div className="space-y-3">
              {turns.map((t) =>
                t.role === "assistant" ? (
                  <div key={t.id} className="flex items-start gap-2 max-w-[92%]">
                    <div className="rounded-3xl rounded-tl-lg glass-surface px-4 py-3 text-sm leading-relaxed text-[#18181B]">
                      {t.text}
                    </div>
                    <button
                      type="button"
                      aria-label="Replay prompt"
                      onClick={() => speakPrompt(t.text, draft.defaultLanguage, { autoListenAfter: false })}
                      className="mt-1.5 p-1.5 rounded-full text-[#71717A] hover:text-[#18181B] hover:bg-zinc-900/[0.05] transition-colors shrink-0"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div key={t.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-3xl rounded-tr-lg bg-[#18181B] text-white px-4 py-2.5 text-sm">
                      {t.text}
                    </div>
                  </div>
                ),
              )}

              {interim && (
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-3xl rounded-tr-lg bg-zinc-900/10 text-[#52525B] px-4 py-2.5 text-sm italic">
                    {interim}
                  </div>
                </div>
              )}

              {/* Quick trade pills when on trade step */}
              {step === "trade" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {TRADES.map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleQuickTradeSelect(t.id)}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/80 hover:bg-[#18181B] hover:text-white border border-zinc-900/[0.1] text-xs font-medium text-[#18181B] transition-colors tactile-press"
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{TRADE_LABELS[draft.defaultLanguage][t.id]}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Confirm / Edit actions when all fields are ready */}
              {isComplete && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void createWorkshop(draft)}
                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold tactile-press disabled:opacity-40"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{busy ? "Creating…" : ui.createWorkshopCta}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSwitchMode("form")}
                    className="px-3.5 py-2.5 rounded-full bg-white/75 hover:bg-white border border-zinc-900/[0.1] text-xs font-medium text-[#52525B] hover:text-[#18181B] tactile-press"
                  >
                    {ui.edit}
                  </button>
                </div>
              )}

              <div ref={feedEndRef} />
            </div>

            {notice && (
              <p className="text-[11px] text-amber-800 bg-amber-500/10 border border-amber-500/20 rounded-2xl px-3.5 py-2">
                {notice}
              </p>
            )}
            {error && (
              <p className="text-xs font-medium text-rose-800 bg-rose-500/10 border border-rose-500/20 rounded-2xl px-3.5 py-2">
                {error}
              </p>
            )}
          </div>

          {/* Voice Dock */}
          <footer className="shrink-0 border-t border-zinc-900/[0.06] bg-[#FAF8F5]/90 backdrop-blur-xl px-5 sm:px-7 pt-4 pb-6 space-y-3">
            {textOpen && (
              <form onSubmit={handleTextSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  placeholder={ui.typeMessage}
                  disabled={busy}
                  className="flex-1 px-4 py-2.5 text-sm rounded-full border border-zinc-900/[0.12] bg-white text-[#18181B] placeholder:text-[#71717A] focus:border-sky-500/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !draftText.trim()}
                  aria-label="Send"
                  className="w-10 h-10 rounded-full bg-[#18181B] text-white flex items-center justify-center disabled:opacity-40 tactile-press"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}

            <div className="relative flex items-center justify-center">
              <button
                type="button"
                onClick={() => setTextOpen((v) => !v)}
                aria-label="Toggle keyboard input"
                className={`absolute left-0 p-3 rounded-full border transition-colors tactile-press ${
                  textOpen
                    ? "bg-[#18181B] text-white border-[#18181B]"
                    : "bg-white/75 text-[#52525B] border-zinc-900/[0.08] hover:text-[#18181B]"
                }`}
              >
                <Keyboard className="w-4 h-4" />
              </button>

              <VoiceOrb
                phase={phase}
                level={level}
                online={online}
                label={orbLabel}
                ariaLabel={orbLabel}
                onTap={handleOrbTap}
              />
            </div>
          </footer>
        </>
      ) : (
        <form
          onSubmit={handleFormSubmit}
          className="min-h-0 flex-1 overflow-y-auto px-6 sm:px-8 py-6 space-y-5 no-scrollbar"
        >
          <section className="rounded-3xl glass-surface p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1.5">{ui.leaderName}</label>
              <input
                type="text"
                required
                value={draft.leaderName}
                onChange={(e) => setDraft((prev) => ({ ...prev, leaderName: e.target.value }))}
                placeholder="e.g., Murugan"
                className="w-full px-3.5 py-2.5 text-sm rounded-2xl border border-zinc-900/[0.1] bg-white/60 text-[#18181B] placeholder:text-[#71717A] focus:bg-white focus:border-sky-500/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1.5">{ui.workshopName}</label>
              <input
                type="text"
                required
                value={draft.workshopName}
                onChange={(e) => setDraft((prev) => ({ ...prev, workshopName: e.target.value }))}
                placeholder="e.g., Sri Murugan Tailors"
                className="w-full px-3.5 py-2.5 text-sm rounded-2xl border border-zinc-900/[0.1] bg-white/60 text-[#18181B] placeholder:text-[#71717A] focus:bg-white focus:border-sky-500/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1.5">{ui.city}</label>
              <input
                type="text"
                required
                value={draft.city}
                onChange={(e) => setDraft((prev) => ({ ...prev, city: e.target.value }))}
                placeholder="e.g., Chennai"
                className="w-full px-3.5 py-2.5 text-sm rounded-2xl border border-zinc-900/[0.1] bg-white/60 text-[#18181B] placeholder:text-[#71717A] focus:bg-white focus:border-sky-500/60 focus:outline-none"
              />
            </div>
          </section>

          <section className="rounded-3xl glass-surface p-5 space-y-3">
            <label className="block text-[11px] font-medium uppercase tracking-[0.14em] text-[#71717A]">
              {ui.trade}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {TRADES.map((t) => {
                const Icon = t.icon;
                const active = (draft.trade ?? "tailoring") === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        trade: t.id,
                        defaultUnit: t.defaultUnit,
                      }))
                    }
                    className={`flex items-center gap-2.5 px-3.5 py-3 rounded-2xl border text-xs font-medium tactile-press ${
                      active
                        ? "bg-[#18181B] text-white border-[#18181B]"
                        : "bg-white/60 text-[#52525B] border-zinc-900/[0.08] hover:bg-white hover:text-[#18181B]"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{TRADE_LABELS[draft.defaultLanguage][t.id]}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-3xl glass-surface p-5 space-y-4">
            <div>
              <label className="block text-[11px] font-medium uppercase tracking-[0.14em] text-[#71717A] mb-2.5">
                {ui.defaultUnit}
              </label>
              <div className="grid grid-cols-5 gap-2">
                {(["in", "cm", "ft", "m", "mm"] as MeasurementUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, defaultUnit: u }))}
                    className={`py-2.5 rounded-2xl border text-xs font-semibold tactile-press ${
                      draft.defaultUnit === u
                        ? "bg-[#18181B] text-white border-[#18181B]"
                        : "bg-white/60 text-[#52525B] border-zinc-900/[0.08] hover:text-[#18181B]"
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {error && <p className="text-xs font-medium text-rose-700 px-1">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[50px] flex items-center justify-center gap-2 rounded-full bg-[#18181B] hover:bg-zinc-800 text-white text-sm font-semibold tactile-press disabled:opacity-40"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{busy ? "Creating…" : ui.createWorkshopCta}</span>
          </button>
        </form>
      )}
    </div>
  );
}
