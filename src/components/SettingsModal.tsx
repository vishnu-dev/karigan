"use client";

import { useState } from "react";
import { Mic, RotateCcw, ShieldAlert, X } from "lucide-react";
import { createAudioPipeline } from "@/client/audio/pipeline";
import { buildVoiceProfile, extractVoiceFeatures } from "@/client/audio/speakerProfile";
import type { MeasurementUnit, Member, VoiceProfile, Workshop } from "@/shared/types";

export function SettingsModal({
  workshop,
  member,
  health,
  handsFree,
  wakeWordEnabled,
  ttsSpeaker,
  onToggleHandsFree,
  onToggleWakeWord,
  onChangeSpeaker,
  onUnitChange,
  onVoiceProfileSaved,
  onResetDemo,
  onClose,
}: {
  workshop: Workshop;
  member: Member;
  health: { sarvam: boolean; gemini: boolean; speakers: string[]; sttModel: string; ttsModel: string };
  handsFree: boolean;
  wakeWordEnabled: boolean;
  ttsSpeaker: string;
  onToggleHandsFree: (v: boolean) => void;
  onToggleWakeWord: (v: boolean) => void;
  onChangeSpeaker: (s: string) => void;
  onUnitChange: (unit: MeasurementUnit) => void;
  onVoiceProfileSaved: (profile: VoiceProfile | null) => void;
  onResetDemo: () => Promise<void>;
  onClose: () => void;
}) {
  const [enrolling, setEnrolling] = useState(false);
  const [enrollMsg, setEnrollMsg] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const handleEnrollVoice = async () => {
    setEnrolling(true);
    setEnrollMsg("Recording 5 seconds... Please read aloud: 'Karigan, check my orders for today.'");
    try {
      const pipeline = await createAudioPipeline();
      const frames: Array<{ f0: number | null; centroid: number; bands: number[] }> = [];
      const interval = window.setInterval(() => {
        frames.push(extractVoiceFeatures(pipeline.analyser, pipeline.context.sampleRate));
      }, 100);

      await new Promise((r) => setTimeout(r, 5000));
      window.clearInterval(interval);
      pipeline.stop();

      const profile = buildVoiceProfile(frames);
      await fetch("/api/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: member.id, voiceProfile: profile }),
      });
      onVoiceProfileSaved(profile);
      setEnrollMsg(`Voice profile saved (median pitch ~${profile.medianF0} Hz).`);
    } catch (err) {
      setEnrollMsg(err instanceof Error ? err.message : "Could not record voice profile.");
    } finally {
      setEnrolling(false);
    }
  };

  const handleClearVoice = async () => {
    await fetch("/api/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: member.id, voiceProfile: null }),
    });
    onVoiceProfileSaved(null);
    setEnrollMsg("Voice profile cleared.");
  };

  const handleReset = async () => {
    setResetting(true);
    await onResetDemo();
    setResetting(false);
    onClose();
  };

  return (
    <div className="absolute inset-0 z-40 bg-black/45 flex flex-col justify-end">
      <div className="bg-[#faf7f2] rounded-t-3xl max-h-[88dvh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-stone-200">
          <h3 className="font-bold text-base text-indigo-950">Settings &amp; Engines</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-stone-200 text-stone-600"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Engine status */}
          <section className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2">
            <h4 className="font-bold text-stone-900 uppercase tracking-wide text-[11px]">
              Speech &amp; Understanding Engines
            </h4>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold text-stone-800">Speech-to-Text &amp; TTS</div>
                <div className="text-stone-500">
                  {health.sarvam
                    ? `Sarvam ${health.sttModel} (codemix) + ${health.ttsModel}`
                    : "SARVAM_API_KEY not set — using browser speech recognition and voices"}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full font-bold shrink-0 ${
                  health.sarvam ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                }`}
              >
                {health.sarvam ? "Sarvam" : "Key not set"}
              </span>
            </div>

            <div className="flex items-start justify-between gap-2 pt-2 border-t border-stone-100">
              <div>
                <div className="font-semibold text-stone-800">Understanding (NLU)</div>
                <div className="text-stone-500">
                  {health.gemini
                    ? "Gemini structured JSON extraction (with rule fallback)"
                    : "GEMINI_API_KEY not set — using built-in multilingual rule parser"}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full font-bold shrink-0 ${
                  health.gemini ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                }`}
              >
                {health.gemini ? "Gemini" : "Key not set"}
              </span>
            </div>

            {health.sarvam && health.speakers.length > 0 && (
              <div className="pt-2 border-t border-stone-100">
                <label className="block font-semibold text-stone-800 mb-1">
                  Sarvam TTS Speaker
                </label>
                <select
                  value={ttsSpeaker}
                  onChange={(e) => onChangeSpeaker(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium capitalize"
                >
                  {health.speakers.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </section>

          {/* Voice enrollment */}
          <section className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2">
            <h4 className="font-bold text-stone-900 uppercase tracking-wide text-[11px]">
              Primary-Speaker Gate (Heuristic)
            </h4>
            <p className="text-stone-600 leading-relaxed">
              Uses browser DSP (85 Hz high-pass, 7.5 kHz low-pass, compressor, adaptive noise gate)
              plus a 5-second pitch &amp; spectral-band fingerprint. This is heuristic separation,
              not a neural source-separation model.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={enrolling}
                onClick={handleEnrollVoice}
                className="min-h-[40px] flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-indigo-900 text-white font-bold disabled:opacity-50"
              >
                <Mic className="w-4 h-4" />
                {enrolling
                  ? "Recording 5s..."
                  : member.voice_profile
                    ? "Re-enroll 5s Voice Profile"
                    : "Enroll 5s Voice Profile"}
              </button>
              {member.voice_profile && (
                <button
                  type="button"
                  onClick={handleClearVoice}
                  className="min-h-[40px] px-3 rounded-xl border border-stone-300 text-stone-700 font-semibold"
                >
                  Clear
                </button>
              )}
            </div>
            {enrollMsg && <p className="text-indigo-800 font-medium">{enrollMsg}</p>}
          </section>

          {/* Hands-free & wake word */}
          <section className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2.5">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-semibold text-stone-900">Hands-free conversation loop</div>
                <div className="text-stone-500">
                  Re-opens mic automatically after Karigan finishes speaking (pauses after 30 s silence).
                </div>
              </div>
              <input
                type="checkbox"
                checked={handsFree}
                onChange={(e) => onToggleHandsFree(e.target.checked)}
                className="w-5 h-5 accent-saffron-600"
              />
            </label>

            <label className="flex items-center justify-between gap-3 pt-2 border-t border-stone-100 cursor-pointer">
              <div>
                <div className="font-semibold text-stone-900">
                  Wake word (&quot;Karigan&quot; / &quot;கரிகன்&quot; / &quot;करीगन&quot;)
                </div>
                <div className="text-stone-500">
                  Off by default — wake words can miss in noisy workshops.
                </div>
              </div>
              <input
                type="checkbox"
                checked={wakeWordEnabled}
                onChange={(e) => onToggleWakeWord(e.target.checked)}
                className="w-5 h-5 accent-saffron-600"
              />
            </label>
          </section>

          {/* Default measurement unit */}
          <section className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2">
            <div className="font-semibold text-stone-900">Workshop Default Measurement Unit</div>
            <div className="grid grid-cols-5 gap-1.5">
              {(["in", "cm", "ft", "m", "mm"] as MeasurementUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => onUnitChange(u)}
                  className={`min-h-[38px] rounded-xl font-bold border ${
                    workshop.default_unit === u
                      ? "bg-indigo-900 text-white border-indigo-900"
                      : "bg-stone-50 text-stone-700 border-stone-200"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </section>

          {/* Reset demo data */}
          <section className="rounded-2xl bg-rose-50 border border-rose-200 p-3 space-y-2">
            <div className="flex items-center gap-1.5 font-bold text-rose-900">
              <ShieldAlert className="w-4 h-4" />
              <span>Demo Data Reset</span>
            </div>
            <p className="text-rose-800/80">
              Restores all 5 workshops, seeded orders, tasks, and clears chat history.
            </p>
            <button
              type="button"
              disabled={resetting}
              onClick={handleReset}
              className="min-h-[40px] w-full flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
              {resetting ? "Resetting..." : "Reset Demo Data"}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
