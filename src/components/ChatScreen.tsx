"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ClipboardList,
  Keyboard,
  Mic,
  MicOff,
  PlayCircle,
  Radio,
  Send,
  Settings,
  Sparkles,
  Square,
  UserCheck,
  Users,
  Volume2,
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
  const [ttsSpeaker, setTtsSpeaker] = useState(health.defaultSpeaker || "Kore");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [forceBrowserStt, setForceBrowserStt] = useState(false);
  const [online, setOnline] = useState(true);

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

        await loadMessages(activeDemo);

        if (meta?.autoSpeak !== false && data.text) {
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
        } else {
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
          body: JSON.stringify({ text: utteranceText, engine: "gemini-live", confidence: 0.96 }),
        });
        const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
        await loadMessages(demo);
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
  }, [liveActive, ttsSpeaker, demo, loadMessages]);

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

  const quickPrompts =
    member.role === "leader"
      ? [
          "New kurta for Kavitha, 38 chest, 42 length, ready by Thursday",
          "What's due this week?",
          "Give me the weekly summary",
        ]
      : ["What's my next task?", "Cutting completed", "Stitching started"];

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#faf7f2] relative">
      {/* Offline banner */}
      {!online && (
        <div className="bg-rose-700 text-white px-3 py-1.5 text-[11px] font-semibold flex items-center justify-center gap-1.5 shrink-0">
          <WifiOff className="w-3.5 h-3.5" />
          <span>{ui.offlineBanner}</span>
        </div>
      )}

      {/* Demo Sandbox banner */}
      {isDemo && (
        <div className="bg-amber-100 border-b border-amber-300 px-3 py-1.5 text-[11px] text-amber-950 flex items-center justify-between shrink-0">
          <span className="font-semibold">{ui.demoBanner}</span>
          <button
            type="button"
            onClick={onExitDemo}
            className="font-bold underline text-indigo-900"
          >
            {ui.exitDemo}
          </button>
        </div>
      )}

      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-indigo-900 text-white px-3.5 pt-3.5 pb-3 shadow-md shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="font-extrabold text-base tracking-tight truncate">{workshop.name}</h1>
              <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/15 text-indigo-100 shrink-0">
                {member.role}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-indigo-200 mt-0.5">
              <span className="font-semibold text-white">{member.name}</span>
              {isDemo && onSwitchSpeaker && (
                <>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={onSwitchSpeaker}
                    className="inline-flex items-center gap-1 text-saffron-500 hover:text-amber-300 font-semibold"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    Switch
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <select
              aria-label="Language"
              value={member.language}
              onChange={(e) => void handleLangChange(e.target.value as Lang)}
              className="rounded-lg bg-white/15 text-white text-xs font-semibold px-2 py-1.5 border border-white/20 focus:outline-none"
            >
              {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
                <option key={code} value={code} className="text-stone-900">
                  {LANG_LABELS[code].native}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setDrawer("settings")}
              className="p-2 rounded-lg hover:bg-white/15 transition-colors"
              aria-label={ui.settings}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Action pills */}
        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setDrawer("orders")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/12 hover:bg-white/20 text-[11px] font-semibold shrink-0"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            {ui.orders}
          </button>
          <button
            type="button"
            onClick={() => setDrawer("team")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/12 hover:bg-white/20 text-[11px] font-semibold shrink-0"
          >
            <Users className="w-3.5 h-3.5" />
            {ui.team}
          </button>
          <button
            type="button"
            onClick={() => setDrawer("customers")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/12 hover:bg-white/20 text-[11px] font-semibold shrink-0"
          >
            <UserCheck className="w-3.5 h-3.5" />
            {ui.customers}
          </button>
          {health.liveEnabled && (
            <button
              type="button"
              onClick={() => void handleToggleLive()}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 transition-colors ${
                liveActive
                  ? "bg-rose-500 text-white animate-pulse"
                  : "bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100 border border-emerald-400/30"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {liveActive ? "Live On (Tap to Stop)" : "Live Voice"}
            </button>
          )}
          {isDemo && (
            <button
              type="button"
              onClick={() => setDrawer("demo")}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-saffron-600 hover:bg-saffron-700 text-white text-[11px] font-bold shrink-0"
            >
              <PlayCircle className="w-3.5 h-3.5" />
              Demo Journey
            </button>
          )}
          {handsFree && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/25 text-emerald-200 text-[10px] font-bold shrink-0">
              <Radio className="w-3 h-3 animate-pulse" />
              Hands-Free
            </span>
          )}
        </div>
      </header>

      {/* Notice / Error banners */}
      {notice && (
        <div className="bg-amber-50 border-b border-amber-200 px-3.5 py-2 text-xs text-amber-900 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-bold text-amber-700">
            ×
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="bg-rose-50 border-b border-rose-200 px-3.5 py-2 text-xs text-rose-900 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-bold text-rose-700">
            ×
          </button>
        </div>
      )}

      {/* Conversation Feed */}
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 py-4 space-y-3">
        {hasMore && (
          <div className="text-center">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={() => void handleLoadOlder()}
              className="px-3 py-1.5 rounded-full bg-white border border-stone-200 text-xs font-semibold text-indigo-900 hover:bg-stone-50 disabled:opacity-50"
            >
              {loadingOlder ? "Loading..." : ui.loadOlder}
            </button>
          </div>
        )}

        {messages.length === 0 && (
          <div className="rounded-2xl bg-white border border-stone-200 p-4 text-center space-y-3">
            <p className="text-sm font-bold text-indigo-950">
              Namaste {member.name}! Tap the mic and speak in {LANG_LABELS[member.language].name}.
            </p>
            <p className="text-xs text-stone-500">Or try one of these:</p>
            <div className="flex flex-col gap-1.5">
              {quickPrompts.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  disabled={phase === "thinking"}
                  onClick={() => void sendUtterance(qp, { engine: "quick", autoSpeak: false })}
                  className="text-left text-xs px-3 py-2 rounded-xl bg-stone-50 hover:bg-indigo-50 border border-stone-200 text-stone-700 font-medium transition-colors disabled:opacity-50"
                >
                  &ldquo;{qp}&rdquo;
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, idx) =>
          m.role === "user" ? (
            <UserBubble
              key={m.id}
              message={m}
              onEditResend={(txt) => {
                setTextOpen(true);
                setDraftText(txt);
              }}
            />
          ) : (
            <AssistantBubble
              key={m.id}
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
          ),
        )}

        {interim && (
          <div className="flex justify-end">
            <div className="max-w-[80%] rounded-2xl bg-indigo-900/60 text-indigo-100 px-3.5 py-2 text-sm italic">
              {interim}…
            </div>
          </div>
        )}

        {phase === "thinking" && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-white border border-stone-200 px-3.5 py-2.5 text-xs text-stone-500 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-saffron-500 animate-bounce" />
              <span>{ui.thinking}</span>
            </div>
          </div>
        )}

        <div ref={feedEndRef} />
      </main>

      {/* Bottom Voice Dock */}
      <footer className="bg-white border-t border-stone-200 px-3.5 pt-2.5 pb-4 shrink-0">
        {textOpen && (
          <form onSubmit={handleSubmitText} className="mb-2.5 flex items-center gap-2">
            <input
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder={ui.typeMessage}
              className="flex-1 px-3.5 py-2.5 text-sm rounded-2xl border border-stone-300 bg-stone-50 focus:bg-white focus:outline-none focus:border-indigo-600"
            />
            <button
              type="submit"
              disabled={!draftText.trim() || phase === "thinking"}
              className="min-w-[44px] min-h-[44px] rounded-2xl bg-indigo-900 hover:bg-indigo-800 text-white flex items-center justify-center disabled:opacity-40"
              aria-label="Send"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setTextOpen((v) => !v)}
            className={`min-w-[44px] min-h-[44px] rounded-2xl border flex items-center justify-center transition-colors ${
              textOpen
                ? "bg-indigo-50 border-indigo-300 text-indigo-900"
                : "bg-stone-50 border-stone-200 text-stone-600"
            }`}
            aria-label="Toggle keyboard"
          >
            <Keyboard className="w-5 h-5" />
          </button>

          {/* Primary 72px Voice Orb */}
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={handleMicTap}
              disabled={phase === "thinking"}
              style={{
                transform: phase === "listening" ? `scale(${1 + level * 0.14})` : undefined,
              }}
              className={`w-[72px] h-[72px] rounded-full flex items-center justify-center text-white shadow-lg transition-all disabled:opacity-50 ${
                phase === "listening"
                  ? "bg-rose-600 ring-8 ring-rose-500/25"
                  : phase === "speaking"
                    ? "bg-emerald-600 ring-8 ring-emerald-500/25"
                    : "bg-saffron-600 hover:bg-saffron-700"
              }`}
              aria-label={phase === "listening" ? "Stop listening" : ui.tapToSpeak}
            >
              {phase === "listening" ? (
                <Square className="w-6 h-6 fill-current" />
              ) : phase === "speaking" ? (
                <Volume2 className="w-7 h-7 animate-pulse" />
              ) : !online ? (
                <MicOff className="w-7 h-7" />
              ) : (
                <Mic className="w-7 h-7" />
              )}
            </button>
            <span className="mt-1 text-[11px] font-semibold text-stone-500">
              {phase === "listening"
                ? ui.listening
                : phase === "thinking"
                  ? ui.thinking
                  : phase === "speaking"
                    ? ui.speaking
                    : ui.tapToSpeak}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setHandsFree((v) => !v)}
            className={`min-w-[44px] min-h-[44px] rounded-2xl border flex items-center justify-center transition-colors ${
              handsFree
                ? "bg-emerald-50 border-emerald-400 text-emerald-800"
                : "bg-stone-50 border-stone-200 text-stone-600"
            }`}
            aria-label="Toggle hands-free loop"
            title="Hands-free loop"
          >
            <Radio className="w-5 h-5" />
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
          onResetDemo={onResetDemo}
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
