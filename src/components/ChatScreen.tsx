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
  Square,
  Users,
  Volume2,
} from "lucide-react";
import { isMicAvailable } from "@/client/audio/pipeline";
import { isWebSpeechSupported, startListening, type ListenHandle } from "@/client/audio/stt";
import { speakText, stopSpeaking } from "@/client/audio/tts";
import type { DemoStep } from "@/client/demoScripts";
import {
  LANG_LABELS,
  type ChatMessage,
  type Lang,
  type MeasurementUnit,
  type Member,
  type VoiceProfile,
} from "@/shared/types";
import { DemoJourneyModal } from "./DemoJourneyModal";
import { AssistantBubble, UserBubble } from "./MessageCards";
import { OrdersDrawer } from "./OrdersDrawer";
import type { WorkshopWithRoster } from "./PersonaPicker";
import { SettingsModal } from "./SettingsModal";
import { TeamDrawer } from "./TeamDrawer";

export interface HealthInfo {
  sarvam: boolean;
  gemini: boolean;
  sttModel: string;
  ttsModel: string;
  defaultSpeaker: string;
  speakers: string[];
}

const WAKE_WORD_RE = /\b(karigan|கரிகன்|करीगन|ಕರಿಗನ್|కరిగన్|കരിഗൻ)\b/i;

export function ChatScreen({
  workshop,
  member,
  health,
  onSwitchSpeaker,
  onSelectPersona,
  onWorkshopUpdated,
  onMemberUpdated,
  onResetDemo,
}: {
  workshop: WorkshopWithRoster;
  member: Member;
  health: HealthInfo;
  onSwitchSpeaker: () => void;
  onSelectPersona: (workshopId: string, memberId: string, lang?: Lang) => Promise<void>;
  onWorkshopUpdated: (patch: Partial<WorkshopWithRoster>) => void;
  onMemberUpdated: (patch: Partial<Member>) => void;
  onResetDemo: () => Promise<void>;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [phase, setPhase] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [level, setLevel] = useState(0);
  const [interim, setInterim] = useState("");
  const [textOpen, setTextOpen] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [handsFree, setHandsFree] = useState(false);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [ttsSpeaker, setTtsSpeaker] = useState(health.defaultSpeaker || "priya");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [drawer, setDrawer] = useState<"none" | "orders" | "team" | "settings" | "demo">("none");

  const listenRef = useRef<ListenHandle | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;

  // Check mic availability on mount
  useEffect(() => {
    const check = isMicAvailable();
    if (!check.ok) {
      setNotice(check.reason ?? "Microphone unavailable — using text input.");
      setTextOpen(true);
    } else if (!health.sarvam && !isWebSpeechSupported()) {
      setNotice("Browser Web Speech API not supported (Firefox). Use text input or Demo Journey, or set SARVAM_API_KEY.");
      setTextOpen(true);
    }
  }, [health.sarvam]);

  // Load persisted messages when member changes
  const loadMessages = useCallback(async (memberId: string) => {
    const res = await fetch(`/api/messages?memberId=${encodeURIComponent(memberId)}`);
    const data = (await res.json()) as { messages?: ChatMessage[] };
    setMessages(data.messages ?? []);
  }, []);

  useEffect(() => {
    void loadMessages(member.id);
    return () => {
      listenRef.current?.stop();
      stopSpeaking();
    };
  }, [member.id, loadMessages]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, phase]);

  const beginListeningRef = useRef<() => void>(() => {});

  const handleReplay = useCallback(
    (text: string, lang: Lang) => {
      listenRef.current?.stop();
      void speakText({
        text,
        lang,
        sarvamEnabled: health.sarvam,
        speaker: ttsSpeaker,
        onStart: () => setPhase("speaking"),
        onEnd: () => {
          setPhase("idle");
        },
        onNotice: (msg) => setNotice(msg),
      });
    },
    [health.sarvam, ttsSpeaker],
  );

  const sendUtterance = useCallback(
    async (
      text: string,
      meta?: {
        memberIdOverride?: string;
        confidence?: number;
        engine?: string;
        snr?: number;
        speakerMatch?: boolean;
        autoSpeak?: boolean;
      },
    ) => {
      const targetMemberId = meta?.memberIdOverride ?? member.id;
      const trimmed = text.trim();
      if (!trimmed) return;
      setErrorMsg(null);
      setPhase("thinking");

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            memberId: targetMemberId,
            text: trimmed,
            confidence: meta?.confidence,
            engine: meta?.engine ?? "text",
            snr: meta?.snr,
            speakerMatch: meta?.speakerMatch,
          }),
        });
        const data = (await res.json()) as {
          text?: string;
          language?: Lang;
          error?: string;
        };
        if (!res.ok) {
          setErrorMsg(data.error ?? "Failed to send message");
          setPhase("idle");
          return;
        }

        if (data.language && data.language !== member.language && targetMemberId === member.id) {
          onMemberUpdated({ language: data.language });
        }

        await loadMessages(targetMemberId);

        if (meta?.autoSpeak !== false && data.text) {
          void speakText({
            text: data.text,
            lang: data.language ?? member.language,
            sarvamEnabled: health.sarvam,
            speaker: ttsSpeaker,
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
    [member.id, member.language, health.sarvam, ttsSpeaker, loadMessages, onMemberUpdated],
  );

  const beginListening = useCallback(() => {
    stopSpeaking();
    setErrorMsg(null);
    setInterim("");
    listenRef.current?.stop();

    listenRef.current = startListening({
      sarvamEnabled: health.sarvam,
      lang: member.language,
      workshopId: workshop.id,
      voiceProfile: member.voice_profile,
      onLevel: (lvl) => setLevel(lvl),
      onInterim: (txt) => setInterim(txt),
      onStateChange: (st) => setPhase(st),
      onResult: (res) => {
        setInterim("");
        setLevel(0);
        let spoken = res.text;
        if (wakeWordEnabled) {
          if (!WAKE_WORD_RE.test(spoken)) {
            setNotice('Wake word enabled: start with "Karigan" to activate.');
            setPhase("idle");
            return;
          }
          spoken = spoken.replace(WAKE_WORD_RE, "").trim();
          if (!spoken) {
            setPhase("idle");
            return;
          }
        }
        void sendUtterance(spoken, {
          confidence: res.confidence,
          engine: res.engine,
          snr: res.snrDb,
          speakerMatch: res.speakerMatch,
          autoSpeak: true,
        });
      },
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
          setNotice("Hands-free paused after silence.");
        }
      },
    });
  }, [health.sarvam, member.language, member.voice_profile, workshop.id, wakeWordEnabled, sendUtterance]);

  beginListeningRef.current = beginListening;

  const handleMicPress = () => {
    if (phase === "listening") {
      listenRef.current?.stop();
      setPhase("idle");
      setLevel(0);
      return;
    }
    if (phase === "speaking") {
      stopSpeaking();
      setPhase("idle");
      return;
    }
    beginListening();
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim() || phase === "thinking") return;
    const toSend = draftText;
    setDraftText("");
    void sendUtterance(toSend, { engine: "text", confidence: 1, autoSpeak: true });
  };

  const handleLanguageCycle = async () => {
    const order: Lang[] = ["en", "ta", "hi", "kn", "te", "ml"];
    const next = order[(order.indexOf(member.language) + 1) % order.length];
    onMemberUpdated({ language: next });
    await fetch("/api/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: member.id, language: next }),
    });
  };

  const handleUnitChange = async (unit: MeasurementUnit) => {
    onWorkshopUpdated({ default_unit: unit });
    await fetch("/api/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: member.id, workshopId: workshop.id, defaultUnit: unit }),
    });
  };

  const handleVoiceProfileSaved = (profile: VoiceProfile | null) => {
    onMemberUpdated({ voice_profile: profile });
  };

  const handleRunDemoStep = async (workshopId: string, step: DemoStep) => {
    if (workshopId !== workshop.id || step.memberId !== member.id) {
      await onSelectPersona(workshopId, step.memberId);
    }
    await sendUtterance(step.utterance, {
      memberIdOverride: step.memberId,
      engine: "demo",
      confidence: 0.98,
      autoSpeak: true,
    });
  };

  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return i;
    }
    return -1;
  })();

  return (
    <div className="flex-1 flex flex-col h-dvh max-h-dvh bg-[#faf7f2] relative">
      {/* Header */}
      <header className="bg-indigo-900 text-white px-3.5 pt-3 pb-2.5 shadow-md shrink-0 z-10">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-sm tracking-tight truncate">
                {workshop.name}
              </span>
              <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-saffron-600 text-white shrink-0">
                {member.role}
              </span>
            </div>
            <div className="text-xs text-indigo-200 flex items-center gap-2 mt-0.5">
              <span className="font-semibold text-white">{member.name}</span>
              <button
                type="button"
                onClick={handleLanguageCycle}
                className="px-1.5 py-0.5 rounded bg-indigo-800 hover:bg-indigo-700 text-[11px] font-medium"
                title="Tap to switch language"
              >
                {LANG_LABELS[member.language].native}
              </button>
              <button
                type="button"
                onClick={() => setHandsFree((v) => !v)}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors ${
                  handsFree
                    ? "bg-emerald-500 text-white"
                    : "bg-indigo-800 text-indigo-200 hover:bg-indigo-700"
                }`}
                title="Toggle hands-free loop"
              >
                <Radio className="w-3 h-3" />
                {handsFree ? "Hands-free ON" : "Hands-free"}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onSwitchSpeaker}
            className="p-2 rounded-xl bg-indigo-800 hover:bg-indigo-700 text-indigo-100 shrink-0"
            title="Switch speaker"
            aria-label="Switch speaker"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>
        </div>

        {/* Engine badges & drawer tabs */}
        <div className="mt-2 flex items-center justify-between gap-2 pt-2 border-t border-indigo-800/80">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setDrawer("orders")}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-800/90 hover:bg-indigo-700 text-[11px] font-semibold shrink-0"
            >
              <ClipboardList className="w-3.5 h-3.5 text-saffron-500" />
              Orders
            </button>
            <button
              type="button"
              onClick={() => setDrawer("team")}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-800/90 hover:bg-indigo-700 text-[11px] font-semibold shrink-0"
            >
              <Users className="w-3.5 h-3.5 text-saffron-500" />
              Team
            </button>
            <button
              type="button"
              onClick={() => setDrawer("demo")}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-saffron-600 hover:bg-saffron-700 text-white text-[11px] font-bold shrink-0"
            >
              <PlayCircle className="w-3.5 h-3.5" />
              Demo Journey
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDrawer("settings")}
            className="p-1.5 rounded-lg bg-indigo-800/90 hover:bg-indigo-700 text-indigo-100 shrink-0"
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Subtle engine status strip */}
      <div className="bg-sand-100 border-b border-sand-200 px-3.5 py-1 flex items-center justify-between text-[10px] text-stone-600 shrink-0">
        <span>
          STT/TTS:{" "}
          <strong className={health.sarvam ? "text-emerald-700" : "text-amber-700"}>
            {health.sarvam ? "Sarvam" : "Browser (key not set)"}
          </strong>
        </span>
        <span>
          NLU:{" "}
          <strong className={health.gemini ? "text-emerald-700" : "text-amber-700"}>
            {health.gemini ? "Gemini" : "Rules (key not set)"}
          </strong>
        </span>
      </div>

      {/* Notices / errors */}
      {notice && (
        <div className="bg-amber-50 border-b border-amber-200 px-3.5 py-2 text-xs text-amber-900 flex items-center justify-between gap-2 shrink-0">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-amber-700 font-bold shrink-0"
          >
            ✕
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="bg-rose-50 border-b border-rose-200 px-3.5 py-2 text-xs text-rose-900 flex items-center justify-between gap-2 shrink-0">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              beginListening();
            }}
            className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Chat message feed */}
      <main className="flex-1 overflow-y-auto px-3.5 py-4 space-y-3">
        {messages.length === 0 ? (
          <div className="rounded-2xl bg-white border border-stone-200 p-4 text-center space-y-2.5 my-4">
            <div className="w-12 h-12 rounded-2xl bg-saffron-100 text-saffron-700 flex items-center justify-center mx-auto">
              <Mic className="w-6 h-6" />
            </div>
            <h2 className="font-bold text-sm text-indigo-950">
              Namaste {member.name}! Ready when you are.
            </h2>
            <p className="text-xs text-stone-600 leading-relaxed">
              Tap the mic and speak in Tamil, Hindi, English, Kannada, Telugu, or Malayalam — or
              try a quick prompt below.
            </p>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {(member.role === "leader"
                ? [
                    "Give me the weekly summary",
                    "Show pending orders",
                    "New kurta for Meera, 38 chest, 42 length, due Thursday",
                  ]
                : ["What's next for me today?", "Enakku adutha velai enna?", "Show pending orders"]
              ).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendUtterance(prompt, { engine: "text", confidence: 1 })}
                  className="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-xs font-medium border border-indigo-200"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) =>
            msg.role === "user" ? (
              <UserBubble
                key={msg.id}
                message={msg}
                onEditResend={(txt) => {
                  setTextOpen(true);
                  setDraftText(txt);
                }}
              />
            ) : (
              <AssistantBubble
                key={msg.id}
                message={msg}
                isLatest={idx === lastAssistantIdx}
                onReplay={handleReplay}
                onQuickSend={(txt) => void sendUtterance(txt, { engine: "text", confidence: 1 })}
                onEditDraft={() => {
                  setTextOpen(true);
                  setDraftText("no, ");
                }}
              />
            ),
          )
        )}
        <div ref={feedEndRef} />
      </main>

      {/* Bottom Voice & Text Dock */}
      <footer className="bg-white border-t border-stone-200 px-3.5 pt-2.5 pb-4 shrink-0">
        {/* Live interim transcript or phase status */}
        {(phase !== "idle" || interim) && (
          <div className="mb-2 text-center">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-900 border border-indigo-200">
              {phase === "listening" && (
                <>
                  <span className="w-2 h-2 rounded-full bg-saffron-600 animate-pulse" />
                  {interim ? interim : "Listening… speak naturally"}
                </>
              )}
              {phase === "thinking" && "Thinking… checking workshop records"}
              {phase === "speaking" && (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-saffron-600" />
                  Speaking… (tap stop to interrupt)
                </>
              )}
            </span>
          </div>
        )}

        {/* Collapsible text fallback input */}
        {textOpen && (
          <form onSubmit={handleTextSubmit} className="mb-3 flex items-center gap-2">
            <input
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Type a message in any language..."
              className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-stone-300 bg-stone-50 text-sm focus:bg-white focus:outline-none focus:border-indigo-600"
            />
            <button
              type="submit"
              disabled={!draftText.trim() || phase === "thinking"}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-indigo-900 hover:bg-indigo-800 text-white disabled:opacity-40"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}

        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setTextOpen((v) => !v)}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              textOpen
                ? "bg-indigo-50 border-indigo-300 text-indigo-900"
                : "bg-stone-100 border-stone-200 text-stone-700"
            }`}
          >
            <Keyboard className="w-4 h-4" />
            Type
          </button>

          {/* Big primary mic button with live audio level ring */}
          <div className="relative flex items-center justify-center">
            {phase === "listening" && (
              <span
                className="absolute inset-0 rounded-full bg-saffron-500/35 transition-transform duration-100"
                style={{ transform: `scale(${1 + level * 0.55})` }}
              />
            )}
            <button
              type="button"
              onClick={handleMicPress}
              disabled={phase === "thinking"}
              className={`relative z-10 w-16 h-16 rounded-full flex items-center justify-center shadow-lg transition-all active:scale-95 disabled:opacity-50 ${
                phase === "listening"
                  ? "bg-rose-600 text-white"
                  : phase === "speaking"
                    ? "bg-indigo-900 text-white"
                    : "bg-gradient-to-br from-saffron-500 to-saffron-700 text-white"
              }`}
              aria-label={phase === "listening" ? "Stop listening" : "Start speaking"}
            >
              {phase === "listening" ? (
                <MicOff className="w-7 h-7" />
              ) : phase === "speaking" ? (
                <Square className="w-6 h-6 fill-current" />
              ) : (
                <Mic className="w-7 h-7" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDrawer("demo")}
            className="min-h-[44px] px-3 rounded-xl bg-saffron-50 border border-saffron-500/30 text-saffron-700 text-xs font-bold flex items-center gap-1"
          >
            <PlayCircle className="w-4 h-4" />
            Demo
          </button>
        </div>
      </footer>

      {/* Drawers & Modals */}
      {drawer === "orders" && (
        <OrdersDrawer workshopId={workshop.id} onClose={() => setDrawer("none")} />
      )}
      {drawer === "team" && (
        <TeamDrawer workshopId={workshop.id} onClose={() => setDrawer("none")} />
      )}
      {drawer === "settings" && (
        <SettingsModal
          workshop={workshop}
          member={member}
          health={health}
          handsFree={handsFree}
          wakeWordEnabled={wakeWordEnabled}
          ttsSpeaker={ttsSpeaker}
          onToggleHandsFree={setHandsFree}
          onToggleWakeWord={setWakeWordEnabled}
          onChangeSpeaker={setTtsSpeaker}
          onUnitChange={(u) => void handleUnitChange(u)}
          onVoiceProfileSaved={handleVoiceProfileSaved}
          onResetDemo={onResetDemo}
          onClose={() => setDrawer("none")}
        />
      )}
      {drawer === "demo" && (
        <DemoJourneyModal
          currentTrade={workshop.trade}
          onRunStep={handleRunDemoStep}
          onClose={() => setDrawer("none")}
        />
      )}
    </div>
  );
}
