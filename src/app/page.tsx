"use client";

import { useCallback, useEffect, useState } from "react";
import { buildApiHeaders, type DemoContextHeaders } from "@/client/api";
import { AuthScreen } from "@/components/AuthScreen";
import { ChatScreen, type HealthInfo } from "@/components/ChatScreen";
import { OnboardingScreen } from "@/components/OnboardingScreen";
import { PersonaPicker, type WorkshopWithRoster } from "@/components/PersonaPicker";
import type { Lang, Member, UsageQuotaInfo } from "@/shared/types";

const DEMO_STORAGE_KEY = "karigan_demo_sandbox_v2";

function createDemoSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  return `demo_${rand}`;
}

interface SessionPayload {
  mode: "unauthenticated" | "needs_onboarding" | "authenticated" | "demo";
  supabaseConfigured?: boolean;
  supabaseUrl?: string | null;
  supabasePublishableKey?: string | null;
  demoEnabled?: boolean;
  fakeOtpEnabled?: boolean;
  phone?: string | null;
  workshop?: WorkshopWithRoster;
  member?: Member;
  usage?: UsageQuotaInfo | null;
  demoWorkshops?: WorkshopWithRoster[];
}

export default function HomePage() {
  const [health, setHealth] = useState<HealthInfo>({
    sarvam: false,
    gemini: false,
    sttModel: "saaras:v4",
    ttsModel: "bulbul:v3",
    defaultSpeaker: "priya",
    speakers: [],
  });
  const [session, setSession] = useState<SessionPayload | null>(null);
  const [demo, setDemo] = useState<DemoContextHeaders | null>(null);
  const [pickingDemoPersona, setPickingDemoPersona] = useState(false);
  const [preferredLang, setPreferredLang] = useState<Lang>("en");
  const [loading, setLoading] = useState(true);

  const loadBootstrap = useCallback(async (demoOverride?: DemoContextHeaders | null) => {
    const activeDemo = demoOverride !== undefined ? demoOverride : demo;
    const [sessRes, healthRes] = await Promise.all([
      fetch("/api/session", { headers: buildApiHeaders(activeDemo) }),
      fetch("/api/health"),
    ]);
    const sessData = (await sessRes.json()) as SessionPayload;
    const healthData = (await healthRes.json()) as HealthInfo;
    setSession(sessData);
    setHealth(healthData);
    setLoading(false);
  }, [demo]);

  useEffect(() => {
    let savedDemo: DemoContextHeaders | null = null;
    try {
      const raw = localStorage.getItem(DEMO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DemoContextHeaders;
        if (parsed.demoSessionId) savedDemo = parsed;
      }
    } catch {
      // ignore storage errors
    }
    if (savedDemo) {
      setDemo(savedDemo);
      void loadBootstrap(savedDemo);
    } else {
      void loadBootstrap(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStartDemo = () => {
    const nextDemo: DemoContextHeaders = {
      demoSessionId: createDemoSessionId(),
      demoMemberId: "mem-murugan",
    };
    setDemo(nextDemo);
    setPickingDemoPersona(true);
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(nextDemo));
    } catch {
      // ignore
    }
    void loadBootstrap(nextDemo);
  };

  const handleExitDemo = () => {
    setDemo(null);
    setPickingDemoPersona(false);
    try {
      localStorage.removeItem(DEMO_STORAGE_KEY);
    } catch {
      // ignore
    }
    void loadBootstrap(null);
  };

  const handleSelectDemoPersona = useCallback(
    async (_workshopId: string, memberId: string, lang?: Lang) => {
      if (!demo) return;
      const nextDemo: DemoContextHeaders = { demoSessionId: demo.demoSessionId, demoMemberId: memberId };
      setDemo(nextDemo);
      try {
        localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(nextDemo));
      } catch {
        // ignore
      }
      if (lang) {
        await fetch("/api/session", {
          method: "PATCH",
          headers: buildApiHeaders(nextDemo, { "Content-Type": "application/json" }),
          body: JSON.stringify({ language: lang }),
        });
      }
      setPickingDemoPersona(false);
      await loadBootstrap(nextDemo);
    },
    [demo, loadBootstrap],
  );

  const handleResetDemo = async () => {
    if (!demo) return;
    await fetch("/api/reset", { method: "POST", headers: buildApiHeaders(demo) });
    await loadBootstrap(demo);
  };

  const handleResetWorkshop = async () => {
    const res = await fetch("/api/reset", {
      method: "POST",
      headers: buildApiHeaders(null, { "Content-Type": "application/json" }),
      body: JSON.stringify({ confirm: true }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error ?? "Failed to reset workshop data");
    }
    await loadBootstrap(null);
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setDemo(null);
    await loadBootstrap(null);
  };

  if (loading || !session) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-5 p-8 text-center bg-[#FAF8F5]">
        <div className="relative flex items-center justify-center">
          <div className="w-20 h-20 rounded-full bg-zinc-900/[0.05] blur-xl absolute animate-orb-breathe" />
          <div className="w-10 h-10 rounded-full border border-zinc-900/15 bg-white/80 backdrop-blur-md shadow-sm animate-orb-breathe" />
        </div>
        <p className="text-xs font-medium tracking-[0.2em] uppercase text-[#71717A]">
          Karigan
        </p>
      </div>
    );
  }

  if (session.mode === "unauthenticated") {
    return (
      <AuthScreen
        supabaseConfigured={Boolean(session.supabaseConfigured)}
        supabaseUrl={session.supabaseUrl ?? null}
        supabasePublishableKey={session.supabasePublishableKey ?? null}
        demoEnabled={Boolean(session.demoEnabled)}
        fakeOtpEnabled={Boolean(session.fakeOtpEnabled)}
        initialLang={preferredLang}
        onLangChange={setPreferredLang}
        onAuthenticated={() => loadBootstrap(null)}
        onStartDemo={handleStartDemo}
      />
    );
  }

  if (session.mode === "needs_onboarding") {
    return (
      <OnboardingScreen
        phone={session.phone ?? null}
        health={health}
        initialLang={preferredLang}
        onCreated={() => loadBootstrap(null)}
        onSignOut={handleSignOut}
      />
    );
  }

  if (session.mode === "demo" && pickingDemoPersona && session.demoWorkshops) {
    return (
      <PersonaPicker
        workshops={session.demoWorkshops}
        health={health}
        onSelect={(wsId, memId, lang) => void handleSelectDemoPersona(wsId, memId, lang)}
      />
    );
  }

  if (!session.workshop || !session.member) {
    return (
      <AuthScreen
        supabaseConfigured={Boolean(health.supabaseConfigured)}
        onAuthenticated={() => loadBootstrap(null)}
        onStartDemo={handleStartDemo}
      />
    );
  }

  return (
    <ChatScreen
      workshop={session.workshop}
      member={session.member}
      health={health}
      usage={session.usage ?? null}
      demo={session.mode === "demo" ? demo : null}
      onSwitchSpeaker={session.mode === "demo" ? () => setPickingDemoPersona(true) : undefined}
      onSelectPersona={session.mode === "demo" ? handleSelectDemoPersona : undefined}
      onWorkshopUpdated={(patch) =>
        setSession((prev) =>
          prev?.workshop ? { ...prev, workshop: { ...prev.workshop, ...patch } } : prev,
        )
      }
      onMemberUpdated={(patch: Partial<Member>) =>
        setSession((prev) =>
          prev?.member ? { ...prev, member: { ...prev.member, ...patch } } : prev,
        )
      }
      onResetDemo={handleResetDemo}
      onResetWorkshop={handleResetWorkshop}
      onExitDemo={handleExitDemo}
      onSignOut={handleSignOut}
    />
  );
}
