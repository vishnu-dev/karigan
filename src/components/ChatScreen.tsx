"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ClipboardList,
  Keyboard,
  PlayCircle,
  Radio,
  Send,
  Settings,
  Sparkles,
  UserCheck,
  Users,
  WifiOff,
} from "lucide-react";
import { buildApiHeaders, type DemoContextHeaders } from "@/client/api";
import { startGeminiLiveSession, type GeminiLiveHandle } from "@/client/audio/geminiLive";
import { isMicAvailable } from "@/client/audio/pipeline";
import { isWebSpeechSupported, startListening, type ListenHandle } from "@/client/audio/stt";
import { speakText, stopSpeaking } from "@/client/audio/tts";
import type { DemoStep } from "@/client/demoScripts";
import { getUi } from "@/shared/i18n/ui";
import {
  LANG_LABELS,
  type ChatMessage,
  type Lang,
  type MeasurementUnit,
  type Member,
  type UsageQuotaInfo,
} from "@/shared/types";
import { CustomersDrawer } from "./CustomersDrawer";
import { DemoJourneyModal } from "./DemoJourneyModal";
import { AssistantBubble, UserBubble } from "./MessageCards";
import { OrdersDrawer } from "./OrdersDrawer";
import type { WorkshopWithRoster } from "./PersonaPicker";
import { SettingsModal } from "./SettingsModal";
import { TeamDrawer } from "./TeamDrawer";
import { VoiceOrb } from "./VoiceOrb";

export interface HealthInfo {
  status?: "ok" | "degraded";
  db?: boolean;
  supabaseConfigured?: boolean;
  voiceEngine?: "gemini" | "sarvam" | "browser";
  liveEnabled?: boolean;
  sarvam: boolean;
  gemini: boolean;
  sttModel: string;
  ttsModel: string;
  defaultSpeaker: string;
  speakers: string[];
}

export function ChatScreen({
  workshop,
  member,
  health,
  usage,
  demo,
  onSwitchSpeaker,
  onSelectPersona,
  onWorkshopUpdated,
  onMemberUpdated,
  onResetDemo,
  onResetWorkshop,
  onExitDemo,
  onSignOut,
}: {
  workshop: WorkshopWithRoster;
  member: Member;
  health: HealthInfo;
  usage: UsageQuotaInfo | null;
  demo: DemoContextHeaders | null;
  onSwitchSpeaker?: () => void;
  onSelectPersona?: (workshopId: string, memberId: string, lang?: Lang) => Promise<void>;
  onWorkshopUpdated: (patch: Partial<WorkshopWithRoster>) => void;
  onMemberUpdated: (patch: Partial<Member>) => void;
  onResetDemo: () => Promise<void>;
  onResetWorkshop: () => Promise<void>;
  onExitDemo: () => void;
  onSignOut: () => Promise<void>;
}) {
  const isDemo = demo !== null;
  const ui = getUi(member.language);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [phase, setPhase] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [level, setLevel] = useState(0);
  const [interim, setInterim] = useState("");
  const [textOpen, setTextOpen] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [handsFree, setHandsFree] = useState(false);
  const [liveActive, setLiveActive] = useState(false);
  const [ttsSpeaker, setTtsSpeaker] = useState(health.defaultSpeaker || "Aoede");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [forceBrowserStt, setForceBrowserStt] = useState(false);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    if (health.defaultSpeaker && health.speakers.length > 0 && !health.speakers.includes(ttsSpeaker)) {
      setTtsSpeaker(health.defaultSpeaker);
    }
  }, [health.defaultSpeaker, health.speakers, ttsSpeaker]);

  const cloudVoiceEnabled =
    (health.voiceEngine ? health.voiceEngine !== "browser" : health.sarvam || health.gemini) &&
    !forceBrowserStt;

  const [drawer, setDrawer] = useState<"none" | "orders" | "team" | "customers" | "settings" | "demo">("none");

  const listenRef = useRef<ListenHandle | null>(null);
  const liveRef = useRef<GeminiLiveHandle | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;

  // Online / offline status listener
  useEffect(() => {
    if (typeof window === "undefined") return;
    setOnline(navigator.onLine);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  // Check mic availability on mount
  useEffect(() => {
    const check = isMicAvailable();
    if (!check.ok) {
      setNotice(check.reason ?? "Microphone unavailable — using text input.");
      setTextOpen(true);
    } else if (!cloudVoiceEnabled && !isWebSpeechSupported()) {
      setNotice("Browser speech recognition is unavailable here. Use text input.");
      setTextOpen(true);
    }
  }, [cloudVoiceEnabled]);

  const loadMessages = useCallback(
    async (demoOverride?: DemoContextHeaders | null) => {
      try {
        const res = await fetch("/api/messages?limit=50", {
          headers: buildApiHeaders(demoOverride !== undefined ? demoOverride : demo),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          messages?: ChatMessage[];
          hasMore?: boolean;
          nextCursor?: string | null;
        };
        setMessages(data.messages ?? []);
        setHasMore(Boolean(data.hasMore));
        setNextCursor(data.nextCursor ?? null);
      } catch {
        // ignore transient network failure
      }
    },
    [demo],
  );

  const handleLoadOlder = async () => {
    if (!nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await fetch(`/api/messages?limit=50&before=${encodeURIComponent(nextCursor)}`, {
        headers: buildApiHeaders(demo),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        messages?: ChatMessage[];
        hasMore?: boolean;
        nextCursor?: string | null;
      };
      setMessages((prev) => [...(data.messages ?? []), ...prev]);
      setHasMore(Boolean(data.hasMore));
      setNextCursor(data.nextCursor ?? null);
    } finally {
      setLoadingOlder(false);
    }
  };

  useEffect(() => {
    void loadMessages();
    return () => {
      listenRef.current?.stop();
      liveRef.current?.stop();
      stopSpeaking();
    };
  }, [member.id, loadMessages]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, phase]);

  const beginListeningRef = useRef<() => void>(() => {});

  const handleReplay = useCallback(
    (text: string) => {
      listenRef.current?.stop();
      void speakText({
        text,
        lang: member.language,
        cloudTtsEnabled: cloudVoiceEnabled,
        speaker: ttsSpeaker,
        demoSessionId: demo?.demoSessionId,
        onStart: () => setPhase("speaking"),
        onEnd: () => setPhase("idle"),
        onNotice: (msg) => setNotice(msg),
      });
    },
    [member.language, cloudVoiceEnabled, ttsSpeaker, demo?.demoSessionId],
  );

  const sendUtterance = useCallback(
    async (
      text: string,
      meta?: {
        demoOverride?: DemoContextHeaders | null;
        confidence?: number;
        engine?: string;
        snr?: number;
        autoSpeak?: boolean;
      },
    ) => {
      const trimmed = text.trim();
      if (!trimmed || phase === "thinking") return;
      if (!online) {
        setErrorMsg(ui.offlineBanner);
        return;
      }
      setErrorMsg(null);
      setPhase("thinking");

      const activeDemo = meta?.demoOverride !== undefined ? meta.demoOverride : demo;

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: buildApiHeaders(activeDemo, { "Content-Type": "application/json" }),
          body: JSON.stringify({
            text: trimmed,
            confidence: meta?.confidence,
            engine: meta?.engine ?? "text",
            snr: meta?.snr,
            ...(meta?.demoOverride ? {} : { language: member.language }),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          text?: string;
          language?: Lang;
          error?: string;
          quotaExceeded?: boolean;
        };
        if (!res.ok) {
          setErrorMsg(data.error ?? "Failed to send message");
          setPhase("idle");
          return;
        }

        if (data.quotaExceeded) {
          setNotice("Daily cloud AI quota reached — using built-in rule parser.");
        }

        if (data.language && data.language !== member.language && !meta?.demoOverride) {
          onMemberUpdated({ language: data.language });
        }

        if (meta?.autoSpeak !== false && data.text) {
          // Start TTS immediately in parallel with refreshing the message list
          void speakText({
            text: data.text,
            lang: data.language ?? member.language,
            cloudTtsEnabled: cloudVoiceEnabled,
            speaker: ttsSpeaker,
            demoSessionId: activeDemo?.demoSessionId,
            onStart: () => setPhase("speaking"),
            onEnd: () => {
              setPhase("idle");
              if (handsFreeRef.current) {
                window.setTimeout(() => beginListeningRef.current(), 350);
              }
            },
            onNotice: (msg) => setNotice(msg),
          });
          void loadMessages(activeDemo);
        } else {
          await loadMessages(activeDemo);
          setPhase("idle");
        }
      } catch {
        setErrorMsg("Network error. Please retry.");
        setPhase("idle");
      }
    },
    [
      phase,
      online,
      ui.offlineBanner,
      demo,
      member.language,
      cloudVoiceEnabled,
      ttsSpeaker,
      loadMessages,
      onMemberUpdated,
    ],
  );

  const beginListening = useCallback(() => {
    stopSpeaking();
    setErrorMsg(null);
    setInterim("");
    listenRef.current?.stop();

    listenRef.current = startListening({
      cloudSttEnabled: cloudVoiceEnabled,
      lang: member.language,
      demoSessionId: demo?.demoSessionId,
      onLevel: (lvl) => setLevel(lvl),
      onInterim: (txt) => setInterim(txt),
      onStateChange: (st) => setPhase(st),
      onResult: (res) => {
        setInterim("");
        setLevel(0);
        void sendUtterance(res.text, {
          confidence: res.confidence,
          engine: res.engine,
          snr: res.snrDb,
          autoSpeak: true,
        });
      },
      onNotice: (msg) => setNotice(msg),
      onFallbackToBrowser: () => setForceBrowserStt(true),
      onError: (msg) => {
        setInterim("");
        setLevel(0);
        setPhase("idle");
        setErrorMsg(msg);
      },
      onIdleTimeout: () => {
        setInterim("");
        setLevel(0);
        setPhase("idle");
        if (handsFreeRef.current) {
          setHandsFree(false);
          setNotice("Paused hands-free listening after 30 s of silence.");
        }
      },
    });
  }, [cloudVoiceEnabled, member.language, demo?.demoSessionId, sendUtterance]);

  beginListeningRef.current = beginListening;

  const handleToggleLive = useCallback(async () => {
    if (liveActive) {
      liveRef.current?.stop();
      liveRef.current = null;
      setLiveActive(false);
      setPhase("idle");
      return;
    }

    listenRef.current?.stop();
    stopSpeaking();
    setErrorMsg(null);
    setLiveActive(true);
    setPhase("listening");

    liveRef.current = await startGeminiLiveSession({
      voice: ttsSpeaker,
      demo,
      onStateChange: (st) => setPhase(st),
      onLevel: (lvl) => setLevel(lvl),
      onUserTranscript: (txt) => setInterim(txt),
      onToolUtterance: async (utteranceText) => {
        setInterim("");
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
          body: JSON.stringify({
            text: utteranceText,
            engine: "gemini-live",
            confidence: 0.96,
            language: member.language,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { text?: string; language?: Lang; error?: string };
        if (data.language && data.language !== member.language) {
          onMemberUpdated({ language: data.language });
        }
        void loadMessages(demo);
        return data.text ?? data.error ?? "Done.";
      },
      onError: (msg) => {
        setErrorMsg(msg);
        setLiveActive(false);
        setPhase("idle");
      },
      onClose: () => {
        setLiveActive(false);
        setPhase("idle");
        setInterim("");
      },
    });
  }, [liveActive, ttsSpeaker, demo, member.language, onMemberUpdated, loadMessages]);

  const handleMicTap = () => {
    if (phase === "listening") {
      listenRef.current?.stop();
      setPhase("idle");
      return;
    }
    if (phase === "speaking") {
      stopSpeaking();
      setPhase("idle");
      return;
    }
    if (phase === "thinking") return;
    beginListening();
  };

  const handleLangChange = async (nextLang: Lang) => {
    onMemberUpdated({ language: nextLang });
    await fetch("/api/session", {
      method: "PATCH",
      headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
      body: JSON.stringify({ language: nextLang }),
    });
  };

  const handleUnitChange = async (unit: MeasurementUnit) => {
    onWorkshopUpdated({ default_unit: unit });
    await fetch("/api/session", {
      method: "PATCH",
      headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
      body: JSON.stringify({ defaultUnit: unit }),
    });
  };

  const handleRunDemoStep = async (targetWorkshopId: string, step: DemoStep) => {
    if (!demo || !onSelectPersona) return;
    if (targetWorkshopId !== workshop.id || step.memberId !== member.id) {
      await onSelectPersona(targetWorkshopId, step.memberId);
    }
    await sendUtterance(step.utterance, {
      demoOverride: { demoSessionId: demo.demoSessionId, demoMemberId: step.memberId },
      engine: "demo",
      autoSpeak: false,
    });
  };

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim() || phase === "thinking") return;
    const text = draftText;
    setDraftText("");
    void sendUtterance(text, { engine: "text", autoSpeak: false });
  };

  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return i;
    }
    return -1;
  })();

  const lastUserIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") return i;
    }
    return -1;
  })();

  const activeTurnFloor = Math.max(lastAssistantIdx, lastUserIdx) - 1;

  const quickPrompts =
    member.role === "leader"
      ? [
          "New kurta for Kavitha, 38 chest, 42 length, ready by Thursday",
          "What's due this week?",
          "Give me the weekly summary",
        ]
      : ["What's my next task?", "Cutting completed", "Stitching started"];

  const orbLabel =
    phase === "listening"
      ? ui.listening
      : phase === "thinking"
        ? ui.thinking
        : phase === "speaking"
          ? ui.speaking
          : ui.tapToSpeak;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#FAF8F5] text-[#18181B] relative">
      {/* Subtle ambient canvas glow behind lower-center voice focal point */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-80 transition-opacity duration-700"
        style={{
          background:
            phase === "listening"
              ? "radial-gradient(ellipse 70% 55% at 50% 92%, rgba(14, 165, 233, 0.11) 0%, transparent 72%)"
              : phase === "thinking"
                ? "radial-gradient(ellipse 70% 55% at 50% 92%, rgba(245, 158, 11, 0.08) 0%, transparent 72%)"
                : phase === "speaking"
                  ? "radial-gradient(ellipse 70% 55% at 50% 92%, rgba(16, 185, 129, 0.10) 0%, transparent 72%)"
                  : "radial-gradient(ellipse 70% 55% at 50% 92%, rgba(24, 24, 27, 0.04) 0%, transparent 72%)",
        }}
      />

      {/* Offline banner */}
      {!online && (
        <div className="relative z-30 bg-rose-500/10 border-b border-rose-500/20 text-rose-700 px-5 py-2 text-[11px] font-medium flex items-center justify-center gap-2 shrink-0 backdrop-blur-md">
          <WifiOff className="w-3.5 h-3.5 text-rose-600" />
          <span>{ui.offlineBanner}</span>
        </div>
      )}

      {/* Demo Sandbox banner */}
      {isDemo && (
        <div className="relative z-30 bg-amber-500/10 border-b border-amber-500/20 px-5 py-2 text-[11px] text-amber-900 flex items-center justify-between shrink-0 backdrop-blur-md">
          <span className="font-medium tracking-wide">{ui.demoBanner}</span>
          <button
            type="button"
            onClick={onExitDemo}
            className="font-semibold text-amber-800 hover:text-amber-950 transition-colors"
          >
            {ui.exitDemo}
          </button>
        </div>
      )}

      {/* Minimal Translucent Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF8F5]/80 backdrop-blur-xl border-b border-zinc-900/[0.06] px-5 sm:px-7 pt-4 pb-3.5 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-semibold text-[15px] tracking-tight text-[#18181B] truncate">
                {workshop.name}
              </h1>
              <span className="text-[10px] font-medium uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-zinc-900/[0.04] border border-zinc-900/[0.08] text-[#52525B] shrink-0">
                {member.role}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-[#71717A] mt-0.5">
              <span className="text-[#18181B]/90 font-medium">{member.name}</span>
              {isDemo && onSwitchSpeaker && (
                <>
                  <span className="text-zinc-900/20">·</span>
                  <button
                    type="button"
                    onClick={onSwitchSpeaker}
                    className="inline-flex items-center gap-1 text-sky-600 hover:text-sky-700 font-medium transition-colors"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    Switch
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Language"
              value={member.language}
              onChange={(e) => void handleLangChange(e.target.value as Lang)}
              className="rounded-full bg-white/75 hover:bg-white text-[#18181B] text-xs font-medium px-3 py-1.5 border border-zinc-900/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50 transition-colors cursor-pointer"
            >
              {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
                <option key={code} value={code} className="bg-white text-[#18181B]">
                  {LANG_LABELS[code].native}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setDrawer("settings")}
              className="w-9 h-9 rounded-full bg-white/75 hover:bg-white border border-zinc-900/[0.08] text-[#52525B] hover:text-[#18181B] flex items-center justify-center tactile-press focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50"
              aria-label={ui.settings}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Lightweight Secondary Navigation Pills */}
        <div className="mt-3 flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setDrawer("orders")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/60 hover:bg-white border border-zinc-900/[0.07] text-[11px] font-medium text-[#52525B] hover:text-[#18181B] shrink-0 tactile-press"
          >
            <ClipboardList className="w-3.5 h-3.5 opacity-75" />
            {ui.orders}
          </button>
          <button
            type="button"
            onClick={() => setDrawer("team")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/60 hover:bg-white border border-zinc-900/[0.07] text-[11px] font-medium text-[#52525B] hover:text-[#18181B] shrink-0 tactile-press"
          >
            <Users className="w-3.5 h-3.5 opacity-75" />
            {ui.team}
          </button>
          <button
            type="button"
            onClick={() => setDrawer("customers")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/60 hover:bg-white border border-zinc-900/[0.07] text-[11px] font-medium text-[#52525B] hover:text-[#18181B] shrink-0 tactile-press"
          >
            <UserCheck className="w-3.5 h-3.5 opacity-75" />
            {ui.customers}
          </button>
          {health.liveEnabled && (
            <button
              type="button"
              onClick={() => void handleToggleLive()}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium shrink-0 tactile-press border ${
                liveActive
                  ? "bg-rose-500/15 border-rose-500/35 text-rose-700"
                  : "bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-600/25 text-emerald-700"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {liveActive ? "Live On (Stop)" : "Live Voice"}
            </button>
          )}
          {isDemo && (
            <button
              type="button"
              onClick={() => setDrawer("demo")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-600/25 text-amber-800 text-[11px] font-medium shrink-0 tactile-press"
            >
              <PlayCircle className="w-3.5 h-3.5" />
              Demo Journey
            </button>
          )}
          {handsFree && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/10 border border-sky-600/20 text-sky-700 text-[10px] font-medium shrink-0">
              <Radio className="w-3 h-3 animate-pulse" />
              Hands-Free
            </span>
          )}
        </div>
      </header>

      {/* Notice / Error banners */}
      {notice && (
        <div className="relative z-20 mx-5 sm:mx-7 mt-3 rounded-2xl glass-surface px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-3 animate-spring-up">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-amber-700 hover:text-amber-950 text-sm leading-none px-1"
            aria-label="Dismiss notice"
          >
            ×
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="relative z-20 mx-5 sm:mx-7 mt-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 backdrop-blur-xl px-4 py-2.5 text-xs text-rose-800 flex items-center justify-between gap-3 animate-spring-up">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-700 hover:text-rose-950 text-sm leading-none px-1"
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      {/* Open Editorial Conversation Canvas */}
      <main className="relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 sm:px-8 py-8 space-y-8 no-scrollbar">
        {hasMore && (
          <div className="text-center pb-2">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={() => void handleLoadOlder()}
              className="px-4 py-1.5 rounded-full glass-surface hover:bg-white text-xs font-medium text-[#52525B] hover:text-[#18181B] disabled:opacity-40 tactile-press"
            >
              {loadingOlder ? "Loading…" : ui.loadOlder}
            </button>
          </div>
        )}

        {messages.length === 0 && !interim && (
          <div className="pt-8 pb-6 max-w-lg mx-auto space-y-8 animate-spring-up">
            <div className="space-y-3">
              <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[#71717A]">
                {LANG_LABELS[member.language].name} · Ready
              </p>
              <h2 className="font-editorial text-3xl sm:text-[2.25rem] leading-[1.25] tracking-[-0.02em] text-[#18181B]">
                Namaste, {member.name}. Tap the orb and speak naturally.
              </h2>
            </div>

            <div className="space-y-2.5">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#71717A]">
                Or try saying
              </p>
              <div className="flex flex-col gap-2">
                {quickPrompts.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    disabled={phase === "thinking"}
                    onClick={() => void sendUtterance(qp, { engine: "quick", autoSpeak: false })}
                    className="text-left text-sm px-4 py-3 rounded-2xl glass-surface hover:bg-white hover:border-zinc-900/[0.14] text-[#18181B] font-normal transition-all disabled:opacity-40 tactile-press"
                  >
                    <span className="font-editorial italic text-base text-[#18181B]">
                      &ldquo;{qp}&rdquo;
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="space-y-7">
          {messages.map((m, idx) => {
            const isDimmed = idx < activeTurnFloor && !interim;
            return (
              <div
                key={m.id}
                className={`transition-opacity duration-500 ease-out ${
                  isDimmed ? "opacity-45 hover:opacity-90" : "opacity-100"
                }`}
              >
                {m.role === "user" ? (
                  <UserBubble
                    message={m}
                    isLatest={idx === lastUserIdx && !interim}
                    onEditResend={(txt) => {
                      setTextOpen(true);
                      setDraftText(txt);
                    }}
                  />
                ) : (
                  <AssistantBubble
                    message={m}
                    isLatest={idx === lastAssistantIdx}
                    busy={phase === "thinking"}
                    workshopName={workshop.name}
                    onReplay={handleReplay}
                    onQuickSend={(txt) => void sendUtterance(txt, { engine: "tap", autoSpeak: false })}
                    onEditDraft={() => {
                      setTextOpen(true);
                      setDraftText("Change ");
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Live Spoken User Transcript (Borderless Editorial Display) */}
        {interim && (
          <div className="pt-2 animate-word-in">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" />
              <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-sky-600">
                Listening
              </span>
            </div>
            <p className="font-editorial text-[1.65rem] sm:text-[2.15rem] leading-[1.3] tracking-[-0.02em] text-[#18181B]">
              {interim}
              <span className="inline-block w-1.5 h-5 ml-1.5 align-middle bg-sky-500/70 animate-pulse rounded-full" />
            </p>
          </div>
        )}

        {/* Thinking / Processing Editorial State */}
        {phase === "thinking" && (
          <div className="pt-2 flex items-center gap-3 animate-word-in">
            <span
              className="w-2.5 h-2.5 rounded-full animate-orb-morph"
              style={{
                background:
                  "conic-gradient(from 45deg, #E4E4E7, #0284C7, #D97706, #E4E4E7)",
              }}
            />
            <span className="font-editorial italic text-lg text-[#52525B]">
              {ui.thinking}
            </span>
          </div>
        )}

        <div ref={feedEndRef} className="h-4" />
      </main>

      {/* Floating Lower-Center Voice Dock */}
      <footer className="relative z-20 bg-gradient-to-t from-[#FAF8F5] via-[#FAF8F5]/95 to-transparent px-5 sm:px-8 pt-6 pb-6 shrink-0">
        {textOpen && (
          <form
            onSubmit={handleSubmitText}
            className="mb-5 flex items-center gap-2 max-w-xl mx-auto animate-spring-up"
          >
            <input
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder={ui.typeMessage}
              className="flex-1 px-4 py-3 text-sm rounded-full glass-surface text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-zinc-900/25 transition-colors"
            />
            <button
              type="submit"
              disabled={!draftText.trim() || phase === "thinking"}
              className="min-w-[44px] min-h-[44px] rounded-full bg-[#18181B] hover:bg-zinc-800 text-white flex items-center justify-center disabled:opacity-30 tactile-press focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50"
              aria-label="Send"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}

        <div className="max-w-md mx-auto flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setTextOpen((v) => !v)}
            className={`min-w-[46px] min-h-[46px] rounded-full border flex items-center justify-center tactile-press focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50 ${
              textOpen
                ? "bg-[#18181B] border-[#18181B] text-white"
                : "bg-white/75 hover:bg-white border-zinc-900/[0.08] text-[#52525B] hover:text-[#18181B]"
            }`}
            aria-label="Toggle keyboard"
          >
            <Keyboard className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <VoiceOrb
            phase={phase}
            level={level}
            online={online}
            label={orbLabel}
            ariaLabel={phase === "listening" ? "Stop listening" : ui.tapToSpeak}
            onTap={handleMicTap}
          />

          <button
            type="button"
            onClick={() => setHandsFree((v) => !v)}
            className={`min-w-[46px] min-h-[46px] rounded-full border flex items-center justify-center tactile-press focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50 ${
              handsFree
                ? "bg-sky-500/15 border-sky-500/40 text-sky-700 shadow-[0_0_20px_rgba(14,165,233,0.18)]"
                : "bg-white/75 hover:bg-white border-zinc-900/[0.08] text-[#52525B] hover:text-[#18181B]"
            }`}
            aria-label="Toggle hands-free loop"
            title="Hands-free loop"
          >
            <Radio className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      </footer>

      {/* Drawers & Modals */}
      {drawer === "orders" && (
        <OrdersDrawer
          workshop={workshop}
          member={member}
          demo={demo}
          onClose={() => setDrawer("none")}
        />
      )}
      {drawer === "team" && (
        <TeamDrawer
          workshop={workshop}
          member={member}
          demo={demo}
          onClose={() => setDrawer("none")}
        />
      )}
      {drawer === "customers" && (
        <CustomersDrawer
          member={member}
          demo={demo}
          onClose={() => setDrawer("none")}
        />
      )}
      {drawer === "settings" && (
        <SettingsModal
          workshop={workshop}
          member={member}
          health={health}
          usage={usage}
          isDemo={isDemo}
          handsFree={handsFree}
          ttsSpeaker={ttsSpeaker}
          onToggleHandsFree={setHandsFree}
          onChangeSpeaker={setTtsSpeaker}
          onUnitChange={(u) => void handleUnitChange(u)}
          onResetDemo={async () => {
            await onResetDemo();
            setMessages([]);
            setHasMore(false);
            setNextCursor(null);
            await loadMessages();
          }}
          onResetWorkshop={async () => {
            await onResetWorkshop();
            setMessages([]);
            setHasMore(false);
            setNextCursor(null);
            await loadMessages();
          }}
          onExitDemo={onExitDemo}
          onSignOut={onSignOut}
          onClose={() => setDrawer("none")}
        />
      )}
      {drawer === "demo" && isDemo && (
        <DemoJourneyModal
          currentTrade={workshop.trade}
          onRunStep={handleRunDemoStep}
          onClose={() => setDrawer("none")}
        />
      )}
    </div>
  );
}
