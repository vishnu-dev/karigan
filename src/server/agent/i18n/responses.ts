import type { Lang, SummaryCardData } from "@/shared/types";

interface Phrases {
  lowConfidence: string;
  speakerMismatch: (name: string) => string;
  confirmPrompt: (summary: string) => string;
  savedOrder: (code: string, customer: string, product: string) => string;
  savedUpdate: (details: string) => string;
  cancelled: string;
  askUnit: (values: string) => string;
  askMissingField: (field: string) => string;
  askWhichOrder: (optionsText: string) => string;
  askUnknownWorker: (raw: string, names: string) => string;
  noTasks: string;
  tasksReadout: (count: number, firstLine: string) => string;
  summaryReadout: (s: SummaryCardData) => string;
  languageSwitched: (langName: string) => string;
  helpText: string;
  unknownText: string;
}

const TEMPLATES: Record<Lang, Phrases> = {
  en: {
    lowConfidence: "I couldn't hear clearly. Please repeat or move somewhere quieter, or tap edit to fix the transcript.",
    speakerMismatch: (name) => `Different voice detected; is this ${name}? Nothing was changed. Please speak again or switch speaker.`,
    confirmPrompt: (summary) => `${summary} Shall I save this?`,
    savedOrder: (code, customer, product) => `Saved order ${code} for ${customer}'s ${product}.`,
    savedUpdate: (details) => `Done. Updated: ${details}.`,
    cancelled: "Okay, cancelled. Nothing was saved.",
    askUnit: (values) => `For ${values}, should I use inches, centimetres, or feet?`,
    askMissingField: (field) => `What is the ${field} for this order?`,
    askWhichOrder: (optionsText) => `I found more than one matching order. Which one do you mean? ${optionsText}`,
    askUnknownWorker: (raw, names) => `I didn't recognise "${raw}" on your team. Who should I assign it to? (${names})`,
    noTasks: "You have no pending tasks right now.",
    tasksReadout: (count, firstLine) => `You have ${count} open ${count === 1 ? "task" : "tasks"}. First: ${firstLine}.`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "Weekly" : "Today's"} summary: ${s.activeOrders} active orders, ${s.pendingTasks} pending tasks, ${s.overdueOrders} overdue, and ${s.upcomingDeliveries} upcoming deliveries.`,
    languageSwitched: (langName) => `Switched to ${langName}. I will reply in ${langName} now.`,
    helpText: "You can create orders, assign tasks to workers or teams, ask 'what's next for me?', report progress, or ask for today's or this week's summary.",
    unknownText: "I didn't quite catch that. Try saying a new order, assigning a task, asking for your work, or asking for a summary.",
  },
  ta: {
    lowConfidence: "சரியாகக் கேட்கவில்லை. அமைதியான இடத்தில் மீண்டும் சொல்லுங்கள் அல்லது திருத்துங்கள்.",
    speakerMismatch: (name) => `வேறொரு குரல் கேட்கிறது; இது ${name} தானா? எதுவும் மாற்றப்படவில்லை.`,
    confirmPrompt: (summary) => `${summary} இதை சேமிக்கலாமா? (ஆமா / வேண்டாம்)`,
    savedOrder: (code, customer, product) => `ஆர்டர் ${code} (${customer} - ${product}) சேமிக்கப்பட்டது.`,
    savedUpdate: (details) => `சரி, புதுப்பிக்கப்பட்டது: ${details}.`,
    cancelled: "சரி, ரத்து செய்யப்பட்டது. எதுவும் சேமிக்கப்படவில்லை.",
    askUnit: (values) => `${values} — இன்ச், சென்டிமீட்டர் அல்லது அடி எது?`,
    askMissingField: (field) => `இந்த ஆர்டருக்கு ${field} என்ன?`,
    askWhichOrder: (optionsText) => `ஒன்றுக்கு மேற்பட்ட ஆர்டர்கள் உள்ளன. எதைச் சொல்கிறீர்கள்? ${optionsText}`,
    askUnknownWorker: (raw, names) => `"${raw}" குழுவில் இல்லை. யாருக்கு கொடுக்க வேண்டும்? (${names})`,
    noTasks: "உங்களுக்கு இப்போது நிலுவை வேலைகள் இல்லை.",
    tasksReadout: (count, firstLine) => `உங்களுக்கு ${count} வேலைகள் உள்ளன. முதல் வேலை: ${firstLine}.`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "இந்த வார" : "இன்றைய"} சுருக்கம்: ${s.activeOrders} ஆர்டர்கள் செயல்பாட்டில், ${s.pendingTasks} நிலுவை வேலைகள், ${s.overdueOrders} தாமதம், ${s.upcomingDeliveries} டெலிவரிகள்.`,
    languageSwitched: (langName) => `${langName} மொழிக்கு மாற்றப்பட்டது.`,
    helpText: "புதிய ஆர்டர் போடலாம், வேலை கொடுக்கலாம், 'எனக்கு என்ன வேலை?' என்று கேட்கலாம், அல்லது வார சுருக்கம் கேட்கலாம்.",
    unknownText: "புரியவில்லை. புதிய ஆர்டர், வேலை ஒதுக்கீடு, அல்லது சுருக்கம் பற்றிச் சொல்லுங்கள்.",
  },
  hi: {
    lowConfidence: "साफ़ सुनाई नहीं दिया। कृपया शांत जगह से दोबारा बोलें या टेक्स्ट संपादित करें।",
    speakerMismatch: (name) => `अलग आवाज़ सुनाई दी; क्या यह ${name} हैं? कुछ भी बदला नहीं गया।`,
    confirmPrompt: (summary) => `${summary} क्या इसे सेव कर दूँ? (हाँ / नहीं)`,
    savedOrder: (code, customer, product) => `ऑर्डर ${code} (${customer} का ${product}) सेव हो गया।`,
    savedUpdate: (details) => `ठीक है, अपडेट हो गया: ${details}।`,
    cancelled: "ठीक है, रद्द कर दिया। कुछ भी सेव नहीं हुआ।",
    askUnit: (values) => `${values} के लिए इंच, सेंटीमीटर या फीट — कौन सी इकाई रखें?`,
    askMissingField: (field) => `इस ऑर्डर के लिए ${field} क्या है?`,
    askWhichOrder: (optionsText) => `एक से ज़्यादा ऑर्डर मिले। आप किसकी बात कर रहे हैं? ${optionsText}`,
    askUnknownWorker: (raw, names) => `टीम में "${raw}" नहीं मिले। यह काम किसे देना है? (${names})`,
    noTasks: "अभी आपका कोई काम बाकी नहीं है।",
    tasksReadout: (count, firstLine) => `आपके ${count} काम बाकी हैं। पहला: ${firstLine}।`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "इस हफ़्ते" : "आज"} का सारांश: ${s.activeOrders} सक्रिय ऑर्डर, ${s.pendingTasks} बाकी काम, ${s.overdueOrders} देरी से, और ${s.upcomingDeliveries} आने वाली डिलीवरी।`,
    languageSwitched: (langName) => `${langName} में बदल दिया गया है।`,
    helpText: "आप नया ऑर्डर बना सकते हैं, काम बाँट सकते हैं, 'मेरा क्या काम है?' पूछ सकते हैं, या हफ़्ते का सारांश सुन सकते हैं।",
    unknownText: "मैं समझ नहीं पाया। कृपया नया ऑर्डर, काम, प्रगति या सारांश के बारे में बोलें।",
  },
  kn: {
    lowConfidence: "ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಶಾಂತ ಸ್ಥಳದಲ್ಲಿ ಮತ್ತೆ ಹೇಳಿ.",
    speakerMismatch: (name) => `ಬೇರೆ ಧ್ವನಿ ಕೇಳಿಸುತ್ತಿದೆ; ಇದು ${name} ಅವರೇ? ಏನೂ ಬದಲಾಯಿಸಿಲ್ಲ.`,
    confirmPrompt: (summary) => `${summary} ಇದನ್ನು ಉಳಿಸಲೇ? (ಹೌದು / ಬೇಡ)`,
    savedOrder: (code, customer, product) => `ಆರ್ಡರ್ ${code} (${customer} - ${product}) ಉಳಿಸಲಾಗಿದೆ.`,
    savedUpdate: (details) => `ಸರಿ, ನವೀಕರಿಸಲಾಗಿದೆ: ${details}.`,
    cancelled: "ಸರಿ, ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.",
    askUnit: (values) => `${values} ಗೆ ಇಂಚು, ಸೆಂಟಿಮೀಟರ್ ಅಥವಾ ಅಡಿ ಯಾವುದು?`,
    askMissingField: (field) => `ಈ ಆರ್ಡರ್‌ಗೆ ${field} ಏನು?`,
    askWhichOrder: (optionsText) => `ಒಂದಕ್ಕಿಂತ ಹೆಚ್ಚು ಆರ್ಡರ್‌ಗಳಿವೆ. ಯಾವುದು? ${optionsText}`,
    askUnknownWorker: (raw, names) => `"${raw}" ತಂಡದಲ್ಲಿ ಇಲ್ಲ. ಯಾರಿಗೆ ಕೊಡಬೇಕು? (${names})`,
    noTasks: "ನಿಮಗೆ ಈಗ ಯಾವುದೇ ಬಾಕಿ ಕೆಲಸಗಳಿಲ್ಲ.",
    tasksReadout: (count, firstLine) => `ನಿಮಗೆ ${count} ಕೆಲಸಗಳಿವೆ. ಮೊದಲನೆಯದು: ${firstLine}.`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "ಈ ವಾರದ" : "ಇಂದಿನ"} ವಿವರ: ${s.activeOrders} ಸಕ್ರಿಯ ಆರ್ಡರ್, ${s.pendingTasks} ಬಾಕಿ ಕೆಲಸ, ${s.overdueOrders} ತಡವಾದವು, ${s.upcomingDeliveries} ಡೆಲಿವರಿ.`,
    languageSwitched: (langName) => `${langName} ಭಾಷೆಗೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.`,
    helpText: "ಹೊಸ ಆರ್ಡರ್, ಕೆಲಸ ಹಂಚಿಕೆ, ನಿಮ್ಮ ಕೆಲಸ, ಅಥವಾ ವಾರದ ವಿವರ ಕೇಳಬಹುದು.",
    unknownText: "ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಹೇಳಿ.",
  },
  te: {
    lowConfidence: "స్పష్టంగా వినిపించలేదు. దయచేసి మళ్ళీ చెప్పండి.",
    speakerMismatch: (name) => `వేరే గొంతు వినిపిస్తోంది; ఇది ${name} గారా? ఏదీ మార్చలేదు.`,
    confirmPrompt: (summary) => `${summary} దీన్ని సేవ్ చేయాలా? (అవును / వద్దు)`,
    savedOrder: (code, customer, product) => `ఆర్డర్ ${code} (${customer} - ${product}) సేవ్ అయింది.`,
    savedUpdate: (details) => `అయింది, అప్‌డేట్ చేశాను: ${details}.`,
    cancelled: "సరే, రద్దు చేశాను.",
    askUnit: (values) => `${values} కోసం అంగుళాలు, సెంటీమీటర్లు లేదా అడుగులు ఏది?`,
    askMissingField: (field) => `ఈ ఆర్డర్‌కు ${field} ఏమిటి?`,
    askWhichOrder: (optionsText) => `ఒకటి కంటే ఎక్కువ ఆర్డర్లు ఉన్నాయి. ఏది? ${optionsText}`,
    askUnknownWorker: (raw, names) => `"${raw}" టీమ్‌లో లేరు. ఎవరికి ఇవ్వాలి? (${names})`,
    noTasks: "మీకు ఇప్పుడు పెండింగ్ పనులు లేవు.",
    tasksReadout: (count, firstLine) => `మీకు ${count} పనులు ఉన్నాయి. మొదటిది: ${firstLine}.`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "ఈ వారం" : "ఈరోజు"} సారాంశం: ${s.activeOrders} యాక్టివ్ ఆర్డర్లు, ${s.pendingTasks} పెండింగ్ పనులు, ${s.overdueOrders} ఆలస్యం, ${s.upcomingDeliveries} డెలివరీలు.`,
    languageSwitched: (langName) => `${langName} భాషకు మార్చాను.`,
    helpText: "కొత్త ఆర్డర్, పని కేటాయింపు, మీ పనులు లేదా వారం సారాంశం అడగవచ్చు.",
    unknownText: "అర్థం కాలేదు. దయచేసి మళ్ళీ చెప్పండి.",
  },
  ml: {
    lowConfidence: "വ്യക്തമായി കേട്ടില്ല. ദയവായി വീണ്ടും പറയൂ.",
    speakerMismatch: (name) => `മറ്റൊരു ശബ്ദമാണ് കേൾക്കുന്നത്; ഇത് ${name} ആണോ? ഒന്നും മാറ്റിയിട്ടില്ല.`,
    confirmPrompt: (summary) => `${summary} ഇത് സേവ് ചെയ്യട്ടെ? (അതെ / വേണ്ട)`,
    savedOrder: (code, customer, product) => `ഓർഡർ ${code} (${customer} - ${product}) സേവ് ചെയ്തു.`,
    savedUpdate: (details) => `ശരി, അപ്‌ഡേറ്റ് ചെയ്തു: ${details}.`,
    cancelled: "ശരി, റദ്ദാക്കി.",
    askUnit: (values) => `${values} — ഇഞ്ച്, സെന്റീമീറ്റർ, അല്ലെങ്കിൽ അടി ഏതാണ്?`,
    askMissingField: (field) => `ഈ ഓർഡറിന്റെ ${field} എന്താണ്?`,
    askWhichOrder: (optionsText) => `ഒന്നിലധികം ഓർഡറുകൾ ഉണ്ട്. ഏതാണ് ഉദ്ദേശിച്ചത്? ${optionsText}`,
    askUnknownWorker: (raw, names) => `"${raw}" ടീമിൽ ഇല്ല. ആർക്കാണ് നൽകേണ്ടത്? (${names})`,
    noTasks: "നിങ്ങൾക്ക് ഇപ്പോൾ ബാക്കി ജോലികൾ ഒന്നുമില്ല.",
    tasksReadout: (count, firstLine) => `നിങ്ങൾക്ക് ${count} ജോലികൾ ഉണ്ട്. ആദ്യത്തേത്: ${firstLine}.`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "ഈ ആഴ്ചയിലെ" : "ഇന്നത്തെ"} സംഗ്രഹം: ${s.activeOrders} സജീവ ഓർഡറുകൾ, ${s.pendingTasks} ബാക്കി ജോലികൾ, ${s.overdueOrders} വൈകിയവ, ${s.upcomingDeliveries} ഡെലിവറികൾ.`,
    languageSwitched: (langName) => `${langName} ഭാഷയിലേക്ക് മാറ്റി.`,
    helpText: "പുതിയ ഓർഡർ, ജോലി ഏൽപ്പിക്കൽ, നിങ്ങളുടെ ജോലികൾ, അല്ലെങ്കിൽ സംഗ്രഹം ചോദിക്കാം.",
    unknownText: "മനസ്സിലായില്ല. ദയവായി വീണ്ടും പറയൂ.",
  },
};

export function getTemplates(lang: Lang): Phrases {
  return TEMPLATES[lang] ?? TEMPLATES.en;
}
