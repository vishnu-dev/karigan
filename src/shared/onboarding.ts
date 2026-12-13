import type { Lang, MeasurementUnit, Trade } from "@/shared/types";

export type OnboardingStep = "leaderName" | "workshopName" | "city" | "trade" | "confirm";

export interface OnboardingDraft {
  leaderName: string;
  workshopName: string;
  city: string;
  trade: Trade | null;
  defaultLanguage: Lang;
  defaultUnit: MeasurementUnit;
}

export const TRADE_DEFAULT_UNIT: Record<Trade, MeasurementUnit> = {
  tailoring: "in",
  carpentry: "ft",
  masonry: "ft",
  painting: "ft",
  decoration: "ft",
};

export const TRADE_LABELS: Record<Lang, Record<Trade, string>> = {
  en: {
    tailoring: "Tailoring",
    carpentry: "Carpentry",
    masonry: "Masonry",
    painting: "Painting",
    decoration: "Decoration",
  },
  hi: {
    tailoring: "सिलाई (टेलरिंग)",
    carpentry: "बढ़ईगीरी (कारपेंट्री)",
    masonry: "राजमिस्त्री (मेसनरी)",
    painting: "पेंटिंग",
    decoration: "सजावट (डेकोरेशन)",
  },
  ta: {
    tailoring: "தையல்",
    carpentry: "தச்சு வேலை",
    masonry: "கட்டுமானம்",
    painting: "பெயிண்டிங்",
    decoration: "அலங்காரம்",
  },
  kn: {
    tailoring: "ಟೈಲರಿಂಗ್",
    carpentry: "ಬಡಗಿ ಕೆಲಸ",
    masonry: "ಮೇಸ್ತ್ರಿ ಕೆಲಸ",
    painting: "ಪೇಂಟಿಂಗ್",
    decoration: "ಅಲಂಕಾರ",
  },
  te: {
    tailoring: "టైలరింగ్",
    carpentry: "వడ్రంగి",
    masonry: "తాపీ పని",
    painting: "పెయింటింగ్",
    decoration: "డెకరేషన్",
  },
  ml: {
    tailoring: "തയ്യൽ",
    carpentry: "ആശാരിപ്പണി",
    masonry: "മേസ്തിരിപ്പണി",
    painting: "പെയിന്റിംഗ്",
    decoration: "അലങ്കാരം",
  },
};

export function computeNextOnboardingStep(draft: OnboardingDraft): OnboardingStep {
  if (draft.leaderName.trim().length < 2) return "leaderName";
  if (draft.workshopName.trim().length < 2) return "workshopName";
  if (draft.city.trim().length < 2) return "city";
  if (!draft.trade) return "trade";
  return "confirm";
}

export function getOnboardingPrompt(
  step: OnboardingStep,
  draft: OnboardingDraft,
  opts?: { isGreeting?: boolean },
): string {
  const lang = draft.defaultLanguage;
  const name = draft.leaderName.trim();
  const ws = draft.workshopName.trim();
  const city = draft.city.trim();
  const tradeLabel = draft.trade ? TRADE_LABELS[lang][draft.trade] : "";

  if (step === "leaderName") {
    if (opts?.isGreeting) {
      switch (lang) {
        case "hi":
          return "कारीगर में आपका स्वागत है! आइए आवाज़ से अपनी वर्कशॉप सेट करें। आपका नाम क्या है?";
        case "ta":
          return "கரிகனுக்கு வரவேற்கிறோம்! குரல் மூலம் உங்கள் பட்டறையை அமைப்போம். உங்கள் பெயர் என்ன?";
        case "kn":
          return "ಕರಿಗನ್‌ಗೆ ಸ್ವಾಗತ! ಧ್ವನಿಯ ಮೂಲಕ ನಿಮ್ಮ ವರ್ಕ್‌ಶಾಪ್ ಸೆಟ್ ಮಾಡೋಣ. ನಿಮ್ಮ ಹೆಸರೇನು?";
        case "te":
          return "కరిగన్‌కు స్వాగతం! వాయిస్ ద్వారా మీ వర్క్‌షాప్ సెట్ చేద్దాం. మీ పేరు ఏమిటి?";
        case "ml":
          return "കരിഗനിലേക്ക് സ്വാഗതം! ശബ്ദത്തിലൂടെ നിങ്ങളുടെ വർക്ക്ഷോപ്പ് തുടങ്ങാം. നിങ്ങളുടെ പേര് എന്താണ്?";
        default:
          return "Welcome to Karigan! Let's set up your workshop by voice. What is your name?";
      }
    }
    switch (lang) {
      case "hi":
        return "कृपया अपना नाम बताइए।";
      case "ta":
        return "தயவுசெய்து உங்கள் பெயரைச் சொல்லுங்கள்.";
      case "kn":
        return "ದಯವಿಟ್ಟು ನಿಮ್ಮ ಹೆಸರನ್ನು ಹೇಳಿ.";
      case "te":
        return "దయచేసి మీ పేరు చెప్పండి.";
      case "ml":
        return "ദയവായി നിങ്ങളുടെ പേര് പറയൂ.";
      default:
        return "What is your name?";
    }
  }

  if (step === "workshopName") {
    switch (lang) {
      case "hi":
        return `नमस्ते ${name}! आपकी वर्कशॉप का नाम क्या है?`;
      case "ta":
        return `வணக்கம் ${name}! உங்கள் பட்டறையின் பெயர் என்ன?`;
      case "kn":
        return `ನಮಸ್ಕಾರ ${name}! ನಿಮ್ಮ ವರ್ಕ್‌ಶಾಪ್ ಹೆಸರೇನು?`;
      case "te":
        return `నమస్కారం ${name}! మీ వర్క్‌షాప్ పేరు ఏమిటి?`;
      case "ml":
        return `നമസ്കാരം ${name}! നിങ്ങളുടെ വർക്ക്ഷോപ്പിന്റെ പേര് എന്താണ്?`;
      default:
        return `Nice to meet you, ${name}! What is your workshop's name?`;
    }
  }

  if (step === "city") {
    switch (lang) {
      case "hi":
        return `बढ़िया, ${ws}। आपकी वर्कशॉप किस शहर में है?`;
      case "ta":
        return `நன்று, ${ws}. உங்கள் பட்டறை எந்த நகரத்தில் உள்ளது?`;
      case "kn":
        return `ಸರಿ, ${ws}. ನಿಮ್ಮ ವರ್ಕ್‌ಶಾಪ್ ಯಾವ ನಗರದಲ್ಲಿದೆ?`;
      case "te":
        return `బాగుంది, ${ws}. మీ వర్క్‌షాప్ ఏ నగరంలో ఉంది?`;
      case "ml":
        return `നല്ലത്, ${ws}. നിങ്ങളുടെ വർക്ക്ഷോപ്പ് ഏത് നഗരത്തിലാണ്?`;
      default:
        return `Got it, ${ws}. Which city is your workshop in?`;
    }
  }

  if (step === "trade") {
    switch (lang) {
      case "hi":
        return "आपका काम क्या है — सिलाई, बढ़ईगीरी, राजमिस्त्री, पेंटिंग, या सजावट?";
      case "ta":
        return "உங்கள் தொழில் என்ன — தையல், தச்சு வேலை, கட்டுமானம், பெயிண்டிங், அல்லது அலங்காரம்?";
      case "kn":
        return "ನಿಮ್ಮ ವೃತ್ತಿ ಯಾವುದು — ಟೈಲರಿಂಗ್, ಬಡಗಿ, ಮೇಸ್ತ್ರಿ, ಪೇಂಟಿಂಗ್, ಅಥವಾ ಅಲಂಕಾರ?";
      case "te":
        return "మీ వృత్తి ఏమిటి — టైలరింగ్, వడ్రంగి, తాపీ పని, పెయింటింగ్, లేదా డెకరేషన్?";
      case "ml":
        return "നിങ്ങളുടെ തൊഴിൽ എന്താണ് — തയ്യൽ, ആശാരിപ്പണി, മേസ്തിരിപ്പണി, പെയിന്റിംഗ്, അല്ലെങ്കിൽ അലങ്കാരം?";
      default:
        return "What is your trade — tailoring, carpentry, masonry, painting, or decoration?";
    }
  }

  // confirm step
  switch (lang) {
    case "hi":
      return `पुष्टि करें: नाम ${name}, वर्कशॉप ${ws}, शहर ${city}, काम ${tradeLabel}। वर्कशॉप बनाने के लिए "हाँ" बोलें, या जो बदलना है बताएँ।`;
    case "ta":
      return `சரிபார்க்கவும்: பெயர் ${name}, பட்டறை ${ws}, நகரம் ${city}, தொழில் ${tradeLabel}. உருவாக்க "சரி" என்று சொல்லுங்கள், அல்லது மாற்ற வேண்டியதைச் சொல்லுங்கள்.`;
    case "kn":
      return `ದೃಢೀಕರಿಸಿ: ಹೆಸರು ${name}, ವರ್ಕ್‌ಶಾಪ್ ${ws}, ನಗರ ${city}, ವೃತ್ತಿ ${tradeLabel}. ರಚಿಸಲು "ಹೌದು" ಎಂದು ಹೇಳಿ, ಅಥವಾ ಬದಲಾವಣೆ ಇದ್ದರೆ ತಿಳಿಸಿ.`;
    case "te":
      return `నిర్ధారించండి: పేరు ${name}, వర్క్‌షాప్ ${ws}, నగరం ${city}, వృత్తి ${tradeLabel}. సృష్టించడానికి "అవును" అని చెప్పండి, లేదా మార్చాల్సింది చెప్పండి.`;
    case "ml":
      return `ഉറപ്പാക്കൂ: പേര് ${name}, വർക്ക്ഷോപ്പ് ${ws}, നഗരം ${city}, തൊഴിൽ ${tradeLabel}. തുടങ്ങാൻ "ശരി" എന്ന് പറയൂ, അല്ലെങ്കിൽ മാറ്റം പറയൂ.`;
    default:
      return `Please confirm: ${name}, workshop ${ws} in ${city}, trade ${tradeLabel}. Say "confirm" to create your workshop, or tell me what to change.`;
  }
}

export function getOnboardingCreatedMessage(draft: OnboardingDraft): string {
  const ws = draft.workshopName.trim();
  switch (draft.defaultLanguage) {
    case "hi":
      return `बधाई हो! आपकी वर्कशॉप ${ws} तैयार है।`;
    case "ta":
      return `வாழ்த்துகள்! உங்கள் பட்டறை ${ws} தயாராகிவிட்டது.`;
    case "kn":
      return `ಅಭಿನಂದನೆಗಳು! ನಿಮ್ಮ ವರ್ಕ್‌ಶಾಪ್ ${ws} ಸಿದ್ಧವಾಗಿದೆ.`;
    case "te":
      return `అభినందనలు! మీ వర్క్‌షాప్ ${ws} సిద్ధమైంది.`;
    case "ml":
      return `അഭിനന്ദനങ്ങൾ! നിങ്ങളുടെ വർക്ക്ഷോപ്പ് ${ws} തയ്യാറായി.`;
    default:
      return `All set! Your workshop ${ws} is ready.`;
  }
}
