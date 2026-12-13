"use client";

export interface DemoContextHeaders {
  demoSessionId: string;
  demoMemberId?: string;
}

export function buildApiHeaders(
  demo?: DemoContextHeaders | null,
  extra?: Record<string, string>,
): HeadersInit {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (demo?.demoSessionId) {
    headers["x-karigan-demo-session"] = demo.demoSessionId;
    if (demo.demoMemberId) {
      headers["x-karigan-demo-member"] = demo.demoMemberId;
    }
  }
  return headers;
}
