"use client";

import { useCallback, useEffect, useState } from "react";
import { ChatScreen, type HealthInfo } from "@/components/ChatScreen";
import { PersonaPicker, type WorkshopWithRoster } from "@/components/PersonaPicker";
import type { Lang, Member } from "@/shared/types";

const STORAGE_KEY = "karigan_persona_v1";

export default function HomePage() {
  const [workshops, setWorkshops] = useState<WorkshopWithRoster[]>([]);
  const [health, setHealth] = useState<HealthInfo>({
    sarvam: false,
    gemini: false,
    sttModel: "saaras:v4",
    ttsModel: "bulbul:v3",
    defaultSpeaker: "priya",
    speakers: [],
  });
  const [activeIds, setActiveIds] = useState<{ workshopId: string; memberId: string } | null>(null);
  const [loading, setLoading] = useState(true);

  const loadBootstrap = useCallback(async () => {
    const [sessRes, healthRes] = await Promise.all([
      fetch("/api/session"),
      fetch("/api/health"),
    ]);
    const sessData = (await sessRes.json()) as { workshops?: WorkshopWithRoster[] };
    const healthData = (await healthRes.json()) as HealthInfo;
    const list = sessData.workshops ?? [];
    setWorkshops(list);
    setHealth(healthData);

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { workshopId: string; memberId: string };
        const ws = list.find((w) => w.id === parsed.workshopId);
        if (ws && ws.members.some((m) => m.id === parsed.memberId)) {
          setActiveIds(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const handleSelectPersona = useCallback(
    async (workshopId: string, memberId: string, lang?: Lang) => {
      if (lang) {
        await fetch("/api/session", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memberId, language: lang }),
        });
        setWorkshops((prev) =>
          prev.map((w) =>
            w.id !== workshopId
              ? w
              : {
                  ...w,
                  members: w.members.map((m) => (m.id === memberId ? { ...m, language: lang } : m)),
                },
          ),
        );
      }
      const next = { workshopId, memberId };
      setActiveIds(next);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    },
    [],
  );

  const handleSwitchSpeaker = () => {
    setActiveIds(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const handleResetDemo = async () => {
    await fetch("/api/reset", { method: "POST" });
    await loadBootstrap();
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#faf7f2]">
        <div className="w-10 h-10 rounded-full border-4 border-indigo-900 border-t-saffron-500 animate-spin" />
        <p className="text-sm font-semibold text-indigo-950">Loading Karigan…</p>
      </div>
    );
  }

  const activeWorkshop = activeIds ? workshops.find((w) => w.id === activeIds.workshopId) : null;
  const activeMember = activeWorkshop?.members.find((m) => m.id === activeIds?.memberId) ?? null;

  if (!activeWorkshop || !activeMember) {
    return (
      <PersonaPicker
        workshops={workshops}
        health={health}
        onSelect={(wsId, memId, lang) => void handleSelectPersona(wsId, memId, lang)}
      />
    );
  }

  return (
    <ChatScreen
      workshop={activeWorkshop}
      member={activeMember}
      health={health}
      onSwitchSpeaker={handleSwitchSpeaker}
      onSelectPersona={handleSelectPersona}
      onWorkshopUpdated={(patch) =>
        setWorkshops((prev) =>
          prev.map((w) => (w.id === activeWorkshop.id ? { ...w, ...patch } : w)),
        )
      }
      onMemberUpdated={(patch: Partial<Member>) =>
        setWorkshops((prev) =>
          prev.map((w) =>
            w.id !== activeWorkshop.id
              ? w
              : {
                  ...w,
                  members: w.members.map((m) =>
                    m.id === activeMember.id ? { ...m, ...patch } : m,
                  ),
                },
          ),
        )
      }
      onResetDemo={handleResetDemo}
    />
  );
}
