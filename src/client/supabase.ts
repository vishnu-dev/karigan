"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;
let cachedKey = "";

export function getSupabaseBrowserClient(
  runtimeUrl?: string | null,
  runtimePublishableKey?: string | null,
): SupabaseClient | null {
  const url =
    runtimeUrl?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey =
    runtimePublishableKey?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !publishableKey) return null;

  const key = `${url}:${publishableKey}`;
  if (!browserClient || cachedKey !== key) {
    browserClient = createBrowserClient(url, publishableKey);
    cachedKey = key;
  }
  return browserClient;
}
