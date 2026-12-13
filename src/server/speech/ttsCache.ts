export interface CachedTtsAudio {
  audio: Buffer;
  contentType: string;
}

interface CacheEntry extends CachedTtsAudio {
  expiresAt: number;
}

const MAX_ENTRIES = 128;
const TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ENTRY_BYTES = 1024 * 1024; // 1 MB per entry

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<CachedTtsAudio>>();

export function buildTtsCacheKey(
  provider: "gemini" | "sarvam",
  voice: string,
  lang: string,
  text: string,
): string {
  return `${provider}:${voice.toLowerCase()}:${lang}:${text}`;
}

export async function getOrSynthesizeTts(
  key: string,
  synthesize: () => Promise<CachedTtsAudio>,
): Promise<CachedTtsAudio & { cacheHit: boolean }> {
  const now = Date.now();
  const existing = cache.get(key);
  if (existing) {
    if (existing.expiresAt > now) {
      // Promote to most-recently-used
      cache.delete(key);
      cache.set(key, existing);
      return { audio: existing.audio, contentType: existing.contentType, cacheHit: true };
    }
    cache.delete(key);
  }

  const pending = inFlight.get(key);
  if (pending) {
    const res = await pending;
    return { ...res, cacheHit: true };
  }

  const promise = synthesize()
    .then((result) => {
      if (result.audio.byteLength > 0 && result.audio.byteLength <= MAX_ENTRY_BYTES) {
        if (cache.size >= MAX_ENTRIES) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey !== undefined) {
            cache.delete(oldestKey);
          }
        }
        cache.set(key, {
          audio: result.audio,
          contentType: result.contentType,
          expiresAt: Date.now() + TTL_MS,
        });
      }
      return result;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise);
  const res = await promise;
  return { ...res, cacheHit: false };
}

export function clearTtsCache(): void {
  cache.clear();
  inFlight.clear();
}
