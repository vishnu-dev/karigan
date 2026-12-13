import { GoogleGenAI, Modality, Type } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import { isActiveSession, resolveSession } from "@/server/auth/session";
import { getTodayIso } from "@/server/nlu/dates";
import { checkRateLimit, getClientIp } from "@/server/security/rateLimit";
import { normalizeGeminiVoice } from "@/server/speech/geminiSpeech";
import { LANG_LABELS } from "@/shared/types";

export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ error: "GEMINI_API_KEY not configured" }, { status: 503 });
  }

  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const rlKey = session.kind === "demo" ? `live:demo:${getClientIp(req.headers)}` : `live:${session.workshop.id}`;
  const rl = checkRateLimit(rlKey, 15, 5 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many live session requests." }, { status: 429 });
  }

  const todayIso = getTodayIso(new Date(), session.workshop.timezone);
  const usage = await session.store.getDailyUsage(session.workshop.id, todayIso);
  if (usage.remaining <= 0) {
    return NextResponse.json({ error: "Daily cloud AI quota reached." }, { status: 429 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { voice?: string };
    const voiceName = normalizeGeminiVoice(body.voice || process.env.GEMINI_TTS_VOICE?.trim() || "Aoede");
    const liveModel = process.env.GEMINI_LIVE_MODEL?.trim() || "gemini-2.5-flash-native-audio-preview-12-2025";
    const keyterms = await session.store.getWorkshopKeyterms(session.workshop.id);

    const langInfo = LANG_LABELS[session.member.language];
    const langName = langInfo.name;
    const systemInstruction = [
      `You are Karigan, a voice assistant for ${session.workshop.name} (${session.workshop.trade} workshop in ${session.workshop.city}).`,
      `The speaker is ${session.member.name} (${session.member.role}). SELECTED REPLY LANGUAGE (MANDATORY): ${langName} (${langInfo.native}).`,
      `Workshop terms & names: ${keyterms.slice(0, 40).join(", ")}.`,
      "RULES:",
      `- ALWAYS speak ONLY in ${langName} (${langInfo.native}), even if the user speaks English, another language, or code-mixed speech, unless the user explicitly asks to switch language.`,
      "- Whenever the user gives a command, asks about orders/tasks/measurements/due dates/team/summaries, asks a follow-up question, confirms ('yes'/'aamaa'/'haan'), or cancels ('no'/'cancel'), ALWAYS call the tool `process_karigan_utterance` with their exact spoken request.",
      `- NEVER invent order numbers, measurements, dates, phone numbers, or task statuses on your own. Always speak the response returned by \`process_karigan_utterance\` in ${langName} in a warm, concise voice.`,
      `- You ONLY help with workshop orders, task assignments, progress updates, deliveries, and summaries. If the user asks about anything unrelated (such as weather, jokes, news, sports, trivia, recipes, or personal topics), politely explain in ${langName} that you can only help with workshop tasks.`,
    ].join("\n");

    const client = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1alpha" } });
    const expireTime = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

    const token = await client.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: liveModel,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
            tools: [
              {
                functionDeclarations: [
                  {
                    name: "process_karigan_utterance",
                    description:
                      "Processes any workshop command, order creation, task assignment, progress update, confirmation, or query through Karigan's deterministic database.",
                    parameters: {
                      type: Type.OBJECT,
                      properties: {
                        text: {
                          type: Type.STRING,
                          description: "The user's spoken request or confirmation in English or transliterated/native script.",
                        },
                      },
                      required: ["text"],
                    },
                  },
                ],
              },
            ],
          },
        },
      },
    });

    await session.store.incrementDailyUsage(session.workshop.id, todayIso, "stt");

    return NextResponse.json({
      token: token.name,
      model: liveModel,
      voice: voiceName,
    });
  } catch (err) {
    console.error(JSON.stringify({ level: "error", component: "api.live.token", message: err instanceof Error ? err.message : "unknown" }));
    return NextResponse.json({ error: "Could not start Gemini Live session." }, { status: 500 });
  }
}
