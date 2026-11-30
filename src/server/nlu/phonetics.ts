// Indic-aware phonetic normalization + Levenshtein fuzzy matching for names/aliases.

export function indicSoundex(input: string): string {
  const cleaned = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z]/g, "");
  if (!cleaned) return "";

  // Collapse common Indic transliteration variations (kh->k, bh->b, sh->s, ee->i, oo->u, th->t, ph->f, v/w)
  const norm = cleaned
    .replace(/ph/g, "f")
    .replace(/([kgcjtdpb])h/g, "$1")
    .replace(/sh|ch/g, "s")
    .replace(/ee|ii/g, "i")
    .replace(/oo|uu/g, "u")
    .replace(/aa/g, "a")
    .replace(/w/g, "v")
    .replace(/z/g, "s")
    .replace(/(.)\1+/g, "$1");

  // Drop trailing Dravidian epenthetic vowels (Rameshu -> Ramesh, Suresha -> Suresh)
  const trimmed = norm.length > 4 ? norm.replace(/[aeiou]$/, "") : norm;
  // Keep first char + consonants
  return trimmed[0] + trimmed.slice(1).replace(/[aeiouy]/g, "");
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

export interface NamedEntity {
  id: string;
  name: string;
  aliases: string[];
}

export interface MatchResult<T extends NamedEntity> {
  entity: T;
  score: number; // 0..1
  certain: boolean;
}

function normalizeToken(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .replace(/['’]s$/i, "")
    .replace(/-(oda|ku|kku|ka|ki|ke|ge|nu|la|mein|lo)$/i, "");
}

export function matchEntity<T extends NamedEntity>(
  query: string,
  candidates: T[],
): MatchResult<T> | null {
  const qNorm = normalizeToken(query);
  if (!qNorm || qNorm.length < 2) return null;
  const qSound = indicSoundex(qNorm);

  let best: MatchResult<T> | null = null;

  for (const c of candidates) {
    const names = [c.name, ...c.aliases];
    for (const rawName of names) {
      const nNorm = normalizeToken(rawName);
      if (!nNorm) continue;

      if (qNorm === nNorm) {
        return { entity: c, score: 1, certain: true };
      }

      // Check direct substring match for multi-word names like "Meena's team"
      if (qNorm.includes(nNorm) && nNorm.length >= 4) {
        const score = 0.92;
        if (!best || score > best.score) best = { entity: c, score, certain: true };
        continue;
      }

      const maxLen = Math.max(qNorm.length, nNorm.length);
      const dist = levenshtein(qNorm, nNorm);
      const levScore = 1 - dist / maxLen;

      const nSound = indicSoundex(nNorm);
      const soundMatch = qSound.length >= 2 && qSound === nSound;
      const score = soundMatch ? Math.max(levScore, 0.86) : levScore;

      if (score >= 0.65 && (!best || score > best.score)) {
        best = { entity: c, score, certain: score >= 0.8 };
      }
    }
  }

  return best;
}
