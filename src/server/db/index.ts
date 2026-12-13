import { createClient } from "@supabase/supabase-js";
import { MemoryStore } from "./memoryStore";
import type { KariganStore } from "./store";
import { SupabaseStore } from "./supabaseStore";

let prodStoreSingleton: KariganStore | null = null;

interface DemoEntry {
  store: MemoryStore;
  lastTouchedAt: number;
}

const DEMO_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_DEMO_SESSIONS = 200;
const demoRegistry = new Map<string, DemoEntry>();

export function getSupabaseUrl(): string | null {
  return (
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    null
  );
}

export function getSupabasePublishableKey(): string | null {
  return (
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    null
  );
}

export function getSupabaseSecretKey(): string | null {
  return (
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    null
  );
}

export function isSupabaseConfigured(): boolean {
  return !!(
    getSupabaseUrl() &&
    getSupabasePublishableKey() &&
    getSupabaseSecretKey()
  );
}

export function getProductionStore(): KariganStore {
  if (prodStoreSingleton) return prodStoreSingleton;

  const url = getSupabaseUrl();
  const secretKey = getSupabaseSecretKey();
  if (url && getSupabasePublishableKey() && secretKey) {
    const client = createClient(url, secretKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    prodStoreSingleton = new SupabaseStore(client);
    return prodStoreSingleton;
  }

  // Fallback for local zero-config development when Supabase env vars are not set
  prodStoreSingleton = new MemoryStore(true);
  return prodStoreSingleton;
}

export function getDemoStore(demoSessionId: string): MemoryStore {
  const now = Date.now();
  for (const [key, entry] of demoRegistry.entries()) {
    if (now - entry.lastTouchedAt > DEMO_TTL_MS) {
      demoRegistry.delete(key);
    }
  }

  const existing = demoRegistry.get(demoSessionId);
  if (existing) {
    existing.lastTouchedAt = now;
    return existing.store;
  }

  if (demoRegistry.size >= MAX_DEMO_SESSIONS) {
    const oldestKey = demoRegistry.keys().next().value;
    if (oldestKey) demoRegistry.delete(oldestKey);
  }

  const store = new MemoryStore(true);
  demoRegistry.set(demoSessionId, { store, lastTouchedAt: now });
  return store;
}

export function resetDemoStore(demoSessionId: string): MemoryStore {
  const store = new MemoryStore(true);
  demoRegistry.set(demoSessionId, { store, lastTouchedAt: Date.now() });
  return store;
}
