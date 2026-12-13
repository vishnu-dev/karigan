import type { Lang, SummaryCardData } from "@/shared/types";

export interface Phrases {
  lowConfidence: string;
  confirmPrompt: (summary: string) => string;
  savedOrder: (code: string, customer: string, product: string) => string;
  savedUpdate: (details: string) => string;
  cancelled: string;
  askUnit: (values: string) => string;
  askMissingField: (field: string) => string;
  askWhichOrder: (optionsText: string) => string;
  askUnknownWorker: (raw: string, names: string) => string;
  noTasks: string;
  noMatchingOrders: string;
  ordersFound: (count: number, summaryText: string) => string;
  tasksReadout: (count: number, firstLine: string) => string;
  summaryReadout: (s: SummaryCardData) => string;
  languageSwitched: (langName: string) => string;
  leaderOnlyAction: string;
  helpText: string;
  outOfScopeText: string;
  unknownText: string;
  nothingPending: string;
  greeting: (name: string) => string;
  thanks: string;
  generalChat: (name: string) => string;
  forLabel: string;
  dueLabel: string;
  measurementsLabel: string;
  assigningLabel: string;
  customerFieldLabel: string;
  productFieldLabel: string;
  assignSummary: (stage: string, code: string, customer: string, product: string, assignee: string, dueStr: string) => string;
  progressSummary: (code: string, customer: string, product: string, desc: string) => string;
  deliverSummary: (code: string, customer: string, product: string) => string;
  qaTeamLeader: (workers: string, teamSuffix: string) => string;
  qaTeamWorker: (names: string) => string;
  qaNoWorkers: string;
  qaTeamSuffix: (teams: string) => string;
  qaWorkerFree: string;
  qaWorkerOpen: (count: number) => string;
  qaCustomerPhone: (name: string, phone: string) => string;
  qaNoCustomerPhone: (name: string) => string;
  qaWorkerNoTasks: (name: string) => string;
  qaWorkerTasks: (name: string, count: number, listStr: string) => string;
  qaNoMeasurements: (label: string) => string;
  qaMeasurements: (label: string, mStr: string) => string;
  qaNoDueDate: (label: string) => string;
  qaDueDate: (label: string, dateStr: string) => string;
  qaNoMaterials: (label: string) => string;
  qaMaterials: (label: string, materials: string) => string;
  qaNoOrderTasks: (label: string) => string;
  qaOrderTasks: (label: string, tStr: string) => string;
  qaOrderStatus: (label: string, status: string, dueStr: string, tStr: string) => string;
  qaStatusLabel: string;
  qaQtyLabel: string;
  qaMaterialsLabel: string;
  qaTasksLabel: string;
  qaUnassigned: string;
}

const TEMPLATES: Record<Lang, Phrases> = {
  en: {
    lowConfidence: "I couldn't hear clearly. Please repeat or move somewhere quieter, or tap edit to fix the transcript.",
    confirmPrompt: (summary) => `${summary} Shall I save this?`,
    savedOrder: (code, customer, product) => `Saved order ${code} for ${customer}'s ${product}.`,
    savedUpdate: (details) => `Done. Updated: ${details}.`,
    cancelled: "Okay, cancelled. Nothing was saved.",
    askUnit: (values) => `For ${values}, should I use inches, centimetres, or feet?`,
    askMissingField: (field) => `What is the ${field} for this order?`,
    askWhichOrder: (optionsText) => `I found more than one matching order. Which one do you mean? ${optionsText}`,
    askUnknownWorker: (raw, names) => `I didn't recognise "${raw}" on your team. Who should I assign it to? (${names})`,
    noTasks: "You have no pending tasks right now.",
    noMatchingOrders: "No matching orders found.",
    ordersFound: (count, summaryText) => `Found ${count} order${count === 1 ? "" : "s"}: ${summaryText}.`,
    tasksReadout: (count, firstLine) => `You have ${count} open ${count === 1 ? "task" : "tasks"}. First: ${firstLine}.`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "Weekly" : "Today's"} summary: ${s.activeOrders} active orders, ${s.pendingTasks} pending tasks, ${s.overdueOrders} overdue, and ${s.upcomingDeliveries} upcoming deliveries.`,
    languageSwitched: (langName) => `Switched to ${langName}. I will reply in ${langName} now.`,
    leaderOnlyAction: "Only the workshop leader can create orders, assign tasks, mark deliveries, or view full workshop summaries. You can ask for your tasks or update your progress.",
    helpText: "You can create orders, assign tasks to workers or teams, ask 'what's next for me?', report progress, or ask for today's or this week's summary.",
    outOfScopeText: "I can only help with workshop tasks like creating orders, assigning work, checking tasks, updating progress, and summaries. Try asking about your workshop orders or tasks.",
    unknownText: "I didn't quite catch that. Try saying a new order, assigning a task, asking for your work, or asking for a summary.",
    nothingPending: "Nothing is waiting to be saved right now. What would you like to do?",
    greeting: (name) => `Hello ${name}! How can I help with your workshop today?`,
    thanks: "You're welcome! Let me know if you need anything else.",
    generalChat: (name) => `I'm Karigan, your workshop assistant, ${name}. Ask me about any order, measurement, due date, worker, or tell me what to update.`,
    forLabel: "for",
    dueLabel: "due",
    measurementsLabel: "measurements",
    assigningLabel: "assigning",
    customerFieldLabel: "customer name",
    productFieldLabel: "item or product",
    assignSummary: (stage, code, customer, product, assignee, dueStr) =>
      `Assign ${stage} for ${code} (${customer}'s ${product}) to ${assignee}${dueStr}.`,
    progressSummary: (code, customer, product, desc) =>
      `Update ${code} (${customer}'s ${product}): ${desc}.`,
    deliverSummary: (code, customer, product) =>
      `Mark order ${code} (${customer}'s ${product}) as Delivered.`,
    qaTeamLeader: (workers, teamSuffix) => `Your team: ${workers}.${teamSuffix}`,
    qaTeamWorker: (names) => `Workshop team: ${names}.`,
    qaNoWorkers: "No workers added yet.",
    qaTeamSuffix: (teams) => ` Teams: ${teams}.`,
    qaWorkerFree: "free",
    qaWorkerOpen: (count) => `${count} open`,
    qaCustomerPhone: (name, phone) => `${name}'s phone number is ${phone}.`,
    qaNoCustomerPhone: (name) => `No phone number is saved for ${name} yet.`,
    qaWorkerNoTasks: (name) => `${name} has no open tasks right now.`,
    qaWorkerTasks: (name, count, listStr) => `${name} has ${count} open ${count === 1 ? "task" : "tasks"}: ${listStr}.`,
    qaNoMeasurements: (label) => `No measurements are recorded for ${label}.`,
    qaMeasurements: (label, mStr) => `Measurements for ${label}: ${mStr}.`,
    qaNoDueDate: (label) => `No due date is set for ${label}.`,
    qaDueDate: (label, dateStr) => `${label} is due on ${dateStr}.`,
    qaNoMaterials: (label) => `No materials are recorded for ${label}.`,
    qaMaterials: (label, materials) => `${label} uses ${materials}.`,
    qaNoOrderTasks: (label) => `No tasks are assigned yet for ${label}.`,
    qaOrderTasks: (label, tStr) => `${label} tasks: ${tStr}.`,
    qaOrderStatus: (label, status, dueStr, tStr) => `${label} is currently ${status}.${dueStr}${tStr}`,
    qaStatusLabel: "status",
    qaQtyLabel: "qty",
    qaMaterialsLabel: "materials",
    qaTasksLabel: "tasks",
    qaUnassigned: "Unassigned",
  },
  ta: {
    lowConfidence: "சரியாகக் கேட்கவில்லை. அமைதியான இடத்தில் மீண்டும் சொல்லுங்கள் அல்லது திருத்துங்கள்.",
    confirmPrompt: (summary) => `${summary} இதை சேமிக்கலாமா? (ஆமா / வேண்டாம்)`,
    savedOrder: (code, customer, product) => `ஆர்டர் ${code} (${customer} - ${product}) சேமிக்கப்பட்டது.`,
    savedUpdate: (details) => `சரி, புதுப்பிக்கப்பட்டது: ${details}.`,
    cancelled: "சரி, ரத்து செய்யப்பட்டது. எதுவும் சேமிக்கப்படவில்லை.",
    askUnit: (values) => `${values} — இன்ச், சென்டிமீட்டர் அல்லது அடி எது?`,
    askMissingField: (field) => `இந்த ஆர்டருக்கு ${field} என்ன?`,
    askWhichOrder: (optionsText) => `ஒன்றுக்கு மேற்பட்ட ஆர்டர்கள் உள்ளன. எதைச் சொல்கிறீர்கள்? ${optionsText}`,
    askUnknownWorker: (raw, names) => `"${raw}" குழுவில் இல்லை. யாருக்கு கொடுக்க வேண்டும்? (${names})`,
    noTasks: "உங்களுக்கு இப்போது நிலுவை வேலைகள் இல்லை.",
    noMatchingOrders: "பொருந்தும் ஆர்டர்கள் எதுவும் இல்லை.",
    ordersFound: (count, summaryText) => `${count} ஆர்டர்கள் உள்ளன: ${summaryText}.`,
    tasksReadout: (count, firstLine) => `உங்களுக்கு ${count} வேலைகள் உள்ளன. முதல் வேலை: ${firstLine}.`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "இந்த வார" : "இன்றைய"} சுருக்கம்: ${s.activeOrders} ஆர்டர்கள் செயல்பாட்டில், ${s.pendingTasks} நிலுவை வேலைகள், ${s.overdueOrders} தாமதம், ${s.upcomingDeliveries} டெலிவரிகள்.`,
    languageSwitched: (langName) => `${langName} மொழிக்கு மாற்றப்பட்டது.`,
    leaderOnlyAction: "புதிய ஆர்டர், வேலை ஒதுக்கீடு, டெலிவரி மற்றும் முழு சுருக்கம் ஆகியவை உரிமையாளருக்கு மட்டுமே. உங்கள் வேலைகளைப் பார்க்கலாம் அல்லது நிலையைப் புதுப்பிக்கலாம்.",
    helpText: "புதிய ஆர்டர் போடலாம், வேலை கொடுக்கலாம், 'எனக்கு என்ன வேலை?' என்று கேட்கலாம், அல்லது வார சுருக்கம் கேட்கலாம்.",
    outOfScopeText: "நான் ஆர்டர்கள், வேலை ஒதுக்கீடு, உங்கள் வேலைகள், நிலை புதுப்பிப்பு மற்றும் சுருக்கம் போன்ற ஒர்க்ஷாப் பணிகளுக்கு மட்டுமே உதவ முடியும். உங்கள் ஒர்க்ஷாப் வேலைகளைப் பற்றி கேளுங்கள்.",
    unknownText: "புரியவில்லை. புதிய ஆர்டர், வேலை ஒதுக்கீடு, அல்லது சுருக்கம் பற்றிச் சொல்லுங்கள்.",
    nothingPending: "இப்போது சேமிக்க எதுவும் நிலுவையில் இல்லை. நான் என்ன உதவ வேண்டும்?",
    greeting: (name) => `வணக்கம் ${name}! இன்று உங்கள் பட்டறையில் எப்படி உதவலாம்?`,
    thanks: "நன்றி! வேறு ஏதாவது உதவி வேண்டுமா?",
    generalChat: (name) => `நான் உங்கள் பட்டறை உதவியாளர் கரிகன், ${name}. ஆர்டர், அளவு, தேதி, அல்லது வேலை பற்றி எதையும் கேளுங்கள்.`,
    forLabel: "வாடிக்கையாளர்",
    dueLabel: "தேதி",
    measurementsLabel: "அளவுகள்",
    assigningLabel: "வேலை",
    customerFieldLabel: "வாடிக்கையாளர் பெயர்",
    productFieldLabel: "பொருள் அல்லது ஆடை",
    assignSummary: (stage, code, customer, product, assignee, dueStr) =>
      `${code} (${customer} - ${product}) ${stage} வேலையை ${assignee} அவர்களுக்கு ஒதுக்கலாமா${dueStr}.`,
    progressSummary: (code, customer, product, desc) =>
      `${code} (${customer} - ${product}) நிலை: ${desc}.`,
    deliverSummary: (code, customer, product) =>
      `${code} (${customer} - ${product}) ஆர்டரை டெலிவரி ஆனதாகக் குறிக்கலாமா.`,
    qaTeamLeader: (workers, teamSuffix) => `உங்கள் குழு: ${workers}.${teamSuffix}`,
    qaTeamWorker: (names) => `பட்டறை குழு: ${names}.`,
    qaNoWorkers: "இன்னும் பணியாளர்கள் சேர்க்கப்படவில்லை.",
    qaTeamSuffix: (teams) => ` குழுக்கள்: ${teams}.`,
    qaWorkerFree: "காலி",
    qaWorkerOpen: (count) => `${count} நிலுவை`,
    qaCustomerPhone: (name, phone) => `${name} தொலைபேசி எண்: ${phone}.`,
    qaNoCustomerPhone: (name) => `${name} தொலைபேசி எண் இன்னும் சேமிக்கப்படவில்லை.`,
    qaWorkerNoTasks: (name) => `${name} அவர்களுக்கு இப்போது நிலுவை வேலைகள் இல்லை.`,
    qaWorkerTasks: (name, count, listStr) => `${name} அவர்களுக்கு ${count} நிலுவை வேலைகள் உள்ளன: ${listStr}.`,
    qaNoMeasurements: (label) => `${label} அளவுகள் இன்னும் பதிவு செய்யப்படவில்லை.`,
    qaMeasurements: (label, mStr) => `${label} அளவுகள்: ${mStr}.`,
    qaNoDueDate: (label) => `${label} க்கு டெலிவரி தேதி அமைக்கப்படவில்லை.`,
    qaDueDate: (label, dateStr) => `${label} டெலிவரி தேதி: ${dateStr}.`,
    qaNoMaterials: (label) => `${label} க்கு பொருட்கள் பதிவு செய்யப்படவில்லை.`,
    qaMaterials: (label, materials) => `${label} பொருள்: ${materials}.`,
    qaNoOrderTasks: (label) => `${label} க்கு இன்னும் வேலைகள் ஒதுக்கப்படவில்லை.`,
    qaOrderTasks: (label, tStr) => `${label} வேலைகள்: ${tStr}.`,
    qaOrderStatus: (label, status, dueStr, tStr) => `${label} தற்போதைய நிலை: ${status}.${dueStr}${tStr}`,
    qaStatusLabel: "நிலை",
    qaQtyLabel: "எண்ணிக்கை",
    qaMaterialsLabel: "பொருட்கள்",
    qaTasksLabel: "வேலைகள்",
    qaUnassigned: "ஒதுக்கப்படவில்லை",
  },
  hi: {
    lowConfidence: "साफ़ सुनाई नहीं दिया। कृपया शांत जगह से दोबारा बोलें या टेक्स्ट संपादित करें।",
    confirmPrompt: (summary) => `${summary} क्या इसे सेव कर दूँ? (हाँ / नहीं)`,
    savedOrder: (code, customer, product) => `ऑर्डर ${code} (${customer} का ${product}) सेव हो गया।`,
    savedUpdate: (details) => `ठीक है, अपडेट हो गया: ${details}।`,
    cancelled: "ठीक है, रद्द कर दिया। कुछ भी सेव नहीं हुआ।",
    askUnit: (values) => `${values} के लिए इंच, सेंटीमीटर या फीट — कौन सी इकाई रखें?`,
    askMissingField: (field) => `इस ऑर्डर के लिए ${field} क्या है?`,
    askWhichOrder: (optionsText) => `एक से ज़्यादा ऑर्डर मिले। आप किसकी बात कर रहे हैं? ${optionsText}`,
    askUnknownWorker: (raw, names) => `टीम में "${raw}" नहीं मिले। यह काम किसे देना है? (${names})`,
    noTasks: "अभी आपका कोई काम बाकी नहीं है।",
    noMatchingOrders: "कोई मिलता-जुलता ऑर्डर नहीं मिला।",
    ordersFound: (count, summaryText) => `${count} ऑर्डर मिले: ${summaryText}।`,
    tasksReadout: (count, firstLine) => `आपके ${count} काम बाकी हैं। पहला: ${firstLine}।`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "इस हफ़्ते" : "आज"} का सारांश: ${s.activeOrders} सक्रिय ऑर्डर, ${s.pendingTasks} बाकी काम, ${s.overdueOrders} देरी से, और ${s.upcomingDeliveries} आने वाली डिलीवरी।`,
    languageSwitched: (langName) => `${langName} में बदल दिया गया है।`,
    leaderOnlyAction: "नया ऑर्डर बनाना, काम बाँटना, डिलीवरी और पूरा सारांश केवल वर्कशॉप लीडर के लिए है। आप अपने काम देख सकते हैं और प्रगति अपडेट कर सकते हैं।",
    helpText: "आप नया ऑर्डर बना सकते हैं, काम बाँट सकते हैं, 'मेरा क्या काम है?' पूछ सकते हैं, या हफ़्ते का सारांश सुन सकते हैं।",
    outOfScopeText: "मैं केवल वर्कशॉप के कामों में मदद कर सकता हूँ — जैसे नया ऑर्डर बनाना, काम बाँटना, अपने काम देखना, प्रगति अपडेट करना और सारांश सुनना। कृपया वर्कशॉप से जुड़ा कोई सवाल पूछें।",
    unknownText: "मैं समझ नहीं पाया। कृपया नया ऑर्डर, काम, प्रगति या सारांश के बारे में बोलें।",
    nothingPending: "अभी सेव करने के लिए कुछ भी पेंडिंग नहीं है। आप क्या करना चाहते हैं?",
    greeting: (name) => `नमस्ते ${name}! आज आपकी वर्कशॉप में मैं कैसे मदद कर सकता हूँ?`,
    thanks: "आपका स्वागत है! कुछ और मदद चाहिए तो बताइए।",
    generalChat: (name) => `मैं करिगन हूँ, आपका वर्कशॉप सहायक, ${name}। किसी भी ऑर्डर, नाप, तारीख या काम के बारे में पूछिए।`,
    forLabel: "ग्राहक",
    dueLabel: "तारीख",
    measurementsLabel: "नाप",
    assigningLabel: "काम",
    customerFieldLabel: "ग्राहक का नाम",
    productFieldLabel: "सामान या कपड़ा",
    assignSummary: (stage, code, customer, product, assignee, dueStr) =>
      `${code} (${customer} का ${product}) का ${stage} काम ${assignee} को दें${dueStr}।`,
    progressSummary: (code, customer, product, desc) =>
      `${code} (${customer} का ${product}) अपडेट: ${desc}।`,
    deliverSummary: (code, customer, product) =>
      `ऑर्डर ${code} (${customer} का ${product}) को डिलीवर मार्क करें।`,
    qaTeamLeader: (workers, teamSuffix) => `आपकी टीम: ${workers}।${teamSuffix}`,
    qaTeamWorker: (names) => `वर्कशॉप टीम: ${names}।`,
    qaNoWorkers: "अभी कोई कारीगर नहीं जोड़ा गया है।",
    qaTeamSuffix: (teams) => ` टीमें: ${teams}।`,
    qaWorkerFree: "फ़्री",
    qaWorkerOpen: (count) => `${count} बाकी`,
    qaCustomerPhone: (name, phone) => `${name} का फ़ोन नंबर ${phone} है।`,
    qaNoCustomerPhone: (name) => `${name} का फ़ोन नंबर अभी सेव नहीं है।`,
    qaWorkerNoTasks: (name) => `${name} के पास अभी कोई बाकी काम नहीं है।`,
    qaWorkerTasks: (name, count, listStr) => `${name} के ${count} काम बाकी हैं: ${listStr}।`,
    qaNoMeasurements: (label) => `${label} के लिए कोई नाप दर्ज नहीं है।`,
    qaMeasurements: (label, mStr) => `${label} के नाप: ${mStr}।`,
    qaNoDueDate: (label) => `${label} की डिलीवरी तारीख तय नहीं है।`,
    qaDueDate: (label, dateStr) => `${label} की डिलीवरी तारीख ${dateStr} है।`,
    qaNoMaterials: (label) => `${label} के लिए कोई मटेरियल दर्ज नहीं है।`,
    qaMaterials: (label, materials) => `${label} में ${materials} इस्तेमाल हो रहा है।`,
    qaNoOrderTasks: (label) => `${label} के लिए अभी कोई काम असाइन नहीं है।`,
    qaOrderTasks: (label, tStr) => `${label} के काम: ${tStr}।`,
    qaOrderStatus: (label, status, dueStr, tStr) => `${label} की वर्तमान स्थिति ${status} है।${dueStr}${tStr}`,
    qaStatusLabel: "स्थिति",
    qaQtyLabel: "मात्रा",
    qaMaterialsLabel: "मटेरियल",
    qaTasksLabel: "काम",
    qaUnassigned: "असाइन नहीं",
  },
  kn: {
    lowConfidence: "ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಶಾಂತ ಸ್ಥಳದಲ್ಲಿ ಮತ್ತೆ ಹೇಳಿ.",
    confirmPrompt: (summary) => `${summary} ಇದನ್ನು ಉಳಿಸಲೇ? (ಹೌದು / ಬೇಡ)`,
    savedOrder: (code, customer, product) => `ಆರ್ಡರ್ ${code} (${customer} - ${product}) ಉಳಿಸಲಾಗಿದೆ.`,
    savedUpdate: (details) => `ಸರಿ, ನವೀಕರಿಸಲಾಗಿದೆ: ${details}.`,
    cancelled: "ಸರಿ, ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.",
    askUnit: (values) => `${values} ಗೆ ಇಂಚು, ಸೆಂಟಿಮೀಟರ್ ಅಥವಾ ಅಡಿ ಯಾವುದು?`,
    askMissingField: (field) => `ಈ ಆರ್ಡರ್‌ಗೆ ${field} ಏನು?`,
    askWhichOrder: (optionsText) => `ಒಂದಕ್ಕಿಂತ ಹೆಚ್ಚು ಆರ್ಡರ್‌ಗಳಿವೆ. ಯಾವುದು? ${optionsText}`,
    askUnknownWorker: (raw, names) => `"${raw}" ತಂಡದಲ್ಲಿ ಇಲ್ಲ. ಯಾರಿಗೆ ಕೊಡಬೇಕು? (${names})`,
    noTasks: "ನಿಮಗೆ ಈಗ ಯಾವುದೇ ಬಾಕಿ ಕೆಲಸಗಳಿಲ್ಲ.",
    noMatchingOrders: "ಹೊಂದಾಣಿಕೆಯ ಆರ್ಡರ್‌ಗಳು ಕಂಡುಬಂದಿಲ್ಲ.",
    ordersFound: (count, summaryText) => `${count} ಆರ್ಡರ್‌ಗಳು ಕಂಡುಬಂದಿವೆ: ${summaryText}.`,
    tasksReadout: (count, firstLine) => `ನಿಮಗೆ ${count} ಕೆಲಸಗಳಿವೆ. ಮೊದಲನೆಯದು: ${firstLine}.`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "ಈ ವಾರದ" : "ಇಂದಿನ"} ವಿವರ: ${s.activeOrders} ಸಕ್ರಿಯ ಆರ್ಡರ್, ${s.pendingTasks} ಬಾಕಿ ಕೆಲಸ, ${s.overdueOrders} ತಡವಾದವು, ${s.upcomingDeliveries} ಡೆಲಿವರಿ.`,
    languageSwitched: (langName) => `${langName} ಭಾಷೆಗೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.`,
    leaderOnlyAction: "ಹೊಸ ಆರ್ಡರ್, ಕೆಲಸ ಹಂಚಿಕೆ ಮತ್ತು ಪೂರ್ಣ ವಿವರಗಳು ಲೀಡರ್‌ಗೆ ಮಾತ್ರ. ನೀವು ನಿಮ್ಮ ಕೆಲಸಗಳನ್ನು ನೋಡಬಹುದು ಮತ್ತು ಪ್ರಗತಿ ಅಪ್‌ಡೇಟ್ ಮಾಡಬಹುದು.",
    helpText: "ಹೊಸ ಆರ್ಡರ್, ಕೆಲಸ ಹಂಚಿಕೆ, ನಿಮ್ಮ ಕೆಲಸ, ಅಥವಾ ವಾರದ ವಿವರ ಕೇಳಬಹುದು.",
    outOfScopeText: "ನಾನು ಹೊಸ ಆರ್ಡರ್, ಕೆಲಸ ಹಂಚಿಕೆ, ನಿಮ್ಮ ಕೆಲಸಗಳು, ಪ್ರಗತಿ ಅಪ್‌ಡೇಟ್ ಮತ್ತು ಸಾರಾಂಶದಂತಹ ವರ್ಕ್‌ಶಾಪ್ ಕೆಲಸಗಳಿಗೆ ಮಾತ್ರ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ. ದಯವಿಟ್ಟು ವರ್ಕ್‌ಶಾಪ್ ಕೆಲಸದ ಬಗ್ಗೆ ಕೇಳಿ.",
    unknownText: "ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಹೇಳಿ.",
    nothingPending: "ಈಗ ಉಳಿಸಲು ಯಾವುದೂ ಬಾಕಿ ಇಲ್ಲ. ನೀವು ಏನು ಮಾಡಲು ಬಯಸುತ್ತೀರಿ?",
    greeting: (name) => `ನಮಸ್ಕಾರ ${name}! ಇಂದು ನಿಮ್ಮ ಕಾರ್ಯಾಗಾರದಲ್ಲಿ ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?`,
    thanks: "ಧನ್ಯವಾದಗಳು! ಬೇರೆ ಏನಾದರೂ ಸಹಾಯ ಬೇಕೇ?",
    generalChat: (name) => `ನಾನು ಕರಿಗನ್, ನಿಮ್ಮ ಕಾರ್ಯಾಗಾರ ಸಹಾಯಕ, ${name}. ಯಾವುದೇ ಆರ್ಡರ್, ಅಳತೆ, ದಿನಾಂಕ ಅಥವಾ ಕೆಲಸದ ಬಗ್ಗೆ ಕೇಳಿ.`,
    forLabel: "ಗ್ರಾಹಕ",
    dueLabel: "ದಿನಾಂಕ",
    measurementsLabel: "ಅಳತೆ",
    assigningLabel: "ಕೆಲಸ",
    customerFieldLabel: "ಗ್ರಾಹಕರ ಹೆಸರು",
    productFieldLabel: "ವಸ್ತು ಅಥವಾ ಉತ್ಪನ್ನ",
    assignSummary: (stage, code, customer, product, assignee, dueStr) =>
      `${code} (${customer} - ${product}) ${stage} ಕೆಲಸವನ್ನು ${assignee} ಅವರಿಗೆ ನೀಡಲಾಗಿದೆ${dueStr}.`,
    progressSummary: (code, customer, product, desc) =>
      `${code} (${customer} - ${product}) ಸ್ಥಿತಿ: ${desc}.`,
    deliverSummary: (code, customer, product) =>
      `ಆರ್ಡರ್ ${code} (${customer} - ${product}) ಡೆಲಿವರಿ ಆಯಿತು ಎಂದು ಗುರುತಿಸಿ.`,
    qaTeamLeader: (workers, teamSuffix) => `ನಿಮ್ಮ ತಂಡ: ${workers}.${teamSuffix}`,
    qaTeamWorker: (names) => `ಕಾರ್ಯಾಗಾರ ತಂಡ: ${names}.`,
    qaNoWorkers: "ಇನ್ನೂ ಯಾವುದೇ ಕಾರ್ಮಿಕರನ್ನು ಸೇರಿಸಲಾಗಿಲ್ಲ.",
    qaTeamSuffix: (teams) => ` ತಂಡಗಳು: ${teams}.`,
    qaWorkerFree: "ಖಾಲಿ",
    qaWorkerOpen: (count) => `${count} ಬಾಕಿ`,
    qaCustomerPhone: (name, phone) => `${name} ಅವರ ಫೋನ್ ಸಂಖ್ಯೆ ${phone}.`,
    qaNoCustomerPhone: (name) => `${name} ಅವರ ಫೋನ್ ಸಂಖ್ಯೆ ಇನ್ನೂ ಉಳಿಸಲಾಗಿಲ್ಲ.`,
    qaWorkerNoTasks: (name) => `${name} ಅವರಿಗೆ ಈಗ ಯಾವುದೇ ಬಾಕಿ ಕೆಲಸಗಳಿಲ್ಲ.`,
    qaWorkerTasks: (name, count, listStr) => `${name} ಅವರಿಗೆ ${count} ಬಾಕಿ ಕೆಲಸಗಳಿವೆ: ${listStr}.`,
    qaNoMeasurements: (label) => `${label} ಗೆ ಯಾವುದೇ ಅಳತೆ ದಾಖಲಾಗಿಲ್ಲ.`,
    qaMeasurements: (label, mStr) => `${label} ಅಳತೆಗಳು: ${mStr}.`,
    qaNoDueDate: (label) => `${label} ಗೆ ದಿನಾಂಕ ನಿಗದಿಯಾಗಿಲ್ಲ.`,
    qaDueDate: (label, dateStr) => `${label} ದಿನಾಂಕ: ${dateStr}.`,
    qaNoMaterials: (label) => `${label} ಗೆ ಸಾಮಗ್ರಿ ದಾಖಲಾಗಿಲ್ಲ.`,
    qaMaterials: (label, materials) => `${label} ಸಾಮಗ್ರಿ: ${materials}.`,
    qaNoOrderTasks: (label) => `${label} ಗೆ ಇನ್ನೂ ಕೆಲಸ ಹಂಚಿಕೆಯಾಗಿಲ್ಲ.`,
    qaOrderTasks: (label, tStr) => `${label} ಕೆಲಸಗಳು: ${tStr}.`,
    qaOrderStatus: (label, status, dueStr, tStr) => `${label} ಪ್ರಸ್ತುತ ಸ್ಥಿತಿ: ${status}.${dueStr}${tStr}`,
    qaStatusLabel: "ಸ್ಥಿತಿ",
    qaQtyLabel: "ಪ್ರಮಾಣ",
    qaMaterialsLabel: "ಸಾಮಗ್ರಿ",
    qaTasksLabel: "ಕೆಲಸಗಳು",
    qaUnassigned: "ಹಂಚಿಕೆಯಾಗಿಲ್ಲ",
  },
  te: {
    lowConfidence: "స్పష్టంగా వినిపించలేదు. దయచేసి మళ్ళీ చెప్పండి.",
    confirmPrompt: (summary) => `${summary} దీన్ని సేవ్ చేయాలా? (అవును / వద్దు)`,
    savedOrder: (code, customer, product) => `ఆర్డర్ ${code} (${customer} - ${product}) సేవ్ అయింది.`,
    savedUpdate: (details) => `అయింది, అప్‌డేట్ చేశాను: ${details}.`,
    cancelled: "సరే, రద్దు చేశాను.",
    askUnit: (values) => `${values} కోసం అంగుళాలు, సెంటీమీటర్లు లేదా అడుగులు ఏది?`,
    askMissingField: (field) => `ఈ ఆర్డర్‌కు ${field} ఏమిటి?`,
    askWhichOrder: (optionsText) => `ఒకటి కంటే ఎక్కువ ఆర్డర్లు ఉన్నాయి. ఏది? ${optionsText}`,
    askUnknownWorker: (raw, names) => `"${raw}" టీమ్‌లో లేరు. ఎవరికి ఇవ్వాలి? (${names})`,
    noTasks: "మీకు ఇప్పుడు పెండింగ్ పనులు లేవు.",
    noMatchingOrders: "సరిపోయే ఆర్డర్లు ఏవీ లేవు.",
    ordersFound: (count, summaryText) => `${count} ఆర్డర్లు ఉన్నాయి: ${summaryText}.`,
    tasksReadout: (count, firstLine) => `మీకు ${count} పనులు ఉన్నాయి. మొదటిది: ${firstLine}.`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "ఈ వారం" : "ఈరోజు"} సారాంశం: ${s.activeOrders} యాక్టివ్ ఆర్డర్లు, ${s.pendingTasks} పెండింగ్ పనులు, ${s.overdueOrders} ఆలస్యం, ${s.upcomingDeliveries} డెలివరీలు.`,
    languageSwitched: (langName) => `${langName} భాషకు మార్చాను.`,
    leaderOnlyAction: "కొత్త ఆర్డర్, పని కేటాయింపు, డెలివరీ మరియు పూర్తి సారాంశం లీడర్‌కు మాత్రమే. మీరు మీ పనులు చూడవచ్చు మరియు ప్రోగ్రెస్ అప్‌డేట్ చేయవచ్చు.",
    helpText: "కొత్త ఆర్డర్, పని కేటాయింపు, మీ పనులు లేదా వారం సారాంశం అడగవచ్చు.",
    outOfScopeText: "నేను కొత్త ఆర్డర్లు, పని కేటాయింపు, మీ పనులు, ప్రోగ్రెస్ అప్‌డేట్ మరియు సారాంశం వంటి వర్క్‌షాప్ పనులకు మాత్రమే సహాయం చేయగలను. దయచేసి వర్క్‌షాప్ పనుల గురించి అడగండి.",
    unknownText: "అర్థం కాలేదు. దయచేసి మళ్ళీ చెప్పండి.",
    nothingPending: "ఇప్పుడు సేవ్ చేయడానికి ఏమీ పెండింగ్‌లో లేదు. మీరు ఏమి చేయాలనుకుంటున్నారు?",
    greeting: (name) => `నమస్కారం ${name}! ఈరోజు మీ వర్క్‌షాప్‌లో ఎలా సహాయం చేయగలను?`,
    thanks: "ధన్యవాదాలు! ఇంకేదైనా సహాయం కావాలా?",
    generalChat: (name) => `నేను కరిగన్, మీ వర్క్‌షాప్ అసిస్టెంట్, ${name}. ఏదైనా ఆర్డర్, కొలతలు, తేదీ లేదా పని గురించి అడగండి.`,
    forLabel: "కస్టమర్",
    dueLabel: "తేదీ",
    measurementsLabel: "కొలతలు",
    assigningLabel: "పని",
    customerFieldLabel: "కస్టమర్ పేరు",
    productFieldLabel: "వస్తువు లేదా ఉత్పత్తి",
    assignSummary: (stage, code, customer, product, assignee, dueStr) =>
      `${code} (${customer} - ${product}) ${stage} పనిని ${assignee} కు కేటాయించండి${dueStr}.`,
    progressSummary: (code, customer, product, desc) =>
      `${code} (${customer} - ${product}) అప్‌డేట్: ${desc}.`,
    deliverSummary: (code, customer, product) =>
      `ఆర్డర్ ${code} (${customer} - ${product}) డెలివరీ అయినట్లు గుర్తించండి.`,
    qaTeamLeader: (workers, teamSuffix) => `మీ టీమ్: ${workers}.${teamSuffix}`,
    qaTeamWorker: (names) => `వర్క్‌షాప్ టీమ్: ${names}.`,
    qaNoWorkers: "ఇంకా కార్మికులను చేర్చలేదు.",
    qaTeamSuffix: (teams) => ` టీమ్‌లు: ${teams}.`,
    qaWorkerFree: "ఖాళీ",
    qaWorkerOpen: (count) => `${count} పెండింగ్`,
    qaCustomerPhone: (name, phone) => `${name} ఫోన్ నంబర్ ${phone}.`,
    qaNoCustomerPhone: (name) => `${name} ఫోన్ నంబర్ ఇంకా సేవ్ చేయలేదు.`,
    qaWorkerNoTasks: (name) => `${name} కు ఇప్పుడు పెండింగ్ పనులు లేవు.`,
    qaWorkerTasks: (name, count, listStr) => `${name} కు ${count} పెండింగ్ పనులు ఉన్నాయి: ${listStr}.`,
    qaNoMeasurements: (label) => `${label} కు కొలతలు నమోదు చేయలేదు.`,
    qaMeasurements: (label, mStr) => `${label} కొలతలు: ${mStr}.`,
    qaNoDueDate: (label) => `${label} కు గడువు తేదీ లేదు.`,
    qaDueDate: (label, dateStr) => `${label} గడువు తేదీ: ${dateStr}.`,
    qaNoMaterials: (label) => `${label} కు మెటీరియల్స్ నమోదు చేయలేదు.`,
    qaMaterials: (label, materials) => `${label} మెటీరియల్స్: ${materials}.`,
    qaNoOrderTasks: (label) => `${label} కు ఇంకా పనులు కేటాయించలేదు.`,
    qaOrderTasks: (label, tStr) => `${label} పనులు: ${tStr}.`,
    qaOrderStatus: (label, status, dueStr, tStr) => `${label} ప్రస్తుత స్థితి: ${status}.${dueStr}${tStr}`,
    qaStatusLabel: "స్థితి",
    qaQtyLabel: "పరిమాణం",
    qaMaterialsLabel: "మెటీరియల్స్",
    qaTasksLabel: "పనులు",
    qaUnassigned: "కేటాయించలేదు",
  },
  ml: {
    lowConfidence: "വ്യക്തമായി കേട്ടില്ല. ദയവായി വീണ്ടും പറയൂ.",
    confirmPrompt: (summary) => `${summary} ഇത് സേവ് ചെയ്യട്ടെ? (അതെ / വേണ്ട)`,
    savedOrder: (code, customer, product) => `ഓർഡർ ${code} (${customer} - ${product}) സേവ് ചെയ്തു.`,
    savedUpdate: (details) => `ശരി, അപ്‌ഡേറ്റ് ചെയ്തു: ${details}.`,
    cancelled: "ശരി, റദ്ദാക്കി.",
    askUnit: (values) => `${values} — ഇഞ്ച്, സെന്റീമീറ്റർ, അല്ലെങ്കിൽ അടി ഏതാണ്?`,
    askMissingField: (field) => `ഈ ഓർഡറിന്റെ ${field} എന്താണ്?`,
    askWhichOrder: (optionsText) => `ഒന്നിലധികം ഓർഡറുകൾ ഉണ്ട്. ഏതാണ് ഉദ്ദേശിച്ചത്? ${optionsText}`,
    askUnknownWorker: (raw, names) => `"${raw}" ടീമിൽ ഇല്ല. ആർക്കാണ് നൽകേണ്ടത്? (${names})`,
    noTasks: "നിങ്ങൾക്ക് ഇപ്പോൾ ബാക്കി ജോലികൾ ഒന്നുമില്ല.",
    noMatchingOrders: "പൊരുത്തപ്പെടുന്ന ഓർഡറുകൾ ഒന്നും കണ്ടെത്തിയില്ല.",
    ordersFound: (count, summaryText) => `${count} ഓർഡറുകൾ കണ്ടെത്തി: ${summaryText}.`,
    tasksReadout: (count, firstLine) => `നിങ്ങൾക്ക് ${count} ജോലികൾ ഉണ്ട്. ആദ്യത്തേത്: ${firstLine}.`,
    summaryReadout: (s) =>
      `${s.period === "week" ? "ഈ ആഴ്ചയിലെ" : "ഇന്നത്തെ"} സംഗ്രഹം: ${s.activeOrders} സജീവ ഓർഡറുകൾ, ${s.pendingTasks} ബാക്കി ജോലികൾ, ${s.overdueOrders} വൈകിയവ, ${s.upcomingDeliveries} ഡെലിവറികൾ.`,
    languageSwitched: (langName) => `${langName} ഭാഷയിലേക്ക് മാറ്റി.`,
    leaderOnlyAction: "പുതിയ ഓർഡർ, ജോലി ഏൽപ്പിക്കൽ, ഡെലിവറി, സംഗ്രഹം എന്നിവ ലീഡർക്ക് മാത്രമാണ്. നിങ്ങൾക്ക് നിങ്ങളുടെ ജോലികൾ കാണാനും പുരോഗതി അപ്‌ഡേറ്റ് ചെയ്യാനും കഴിയും.",
    helpText: "പുതിയ ഓർഡർ, ജോലി ഏൽപ്പിക്കൽ, നിങ്ങളുടെ ജോലികൾ, അല്ലെങ്കിൽ സംഗ്രഹം ചോദിക്കാം.",
    outOfScopeText: "പുതിയ ഓർഡറുകൾ, ജോലി ഏൽപ്പിക്കൽ, നിങ്ങളുടെ ജോലികൾ, പുരോഗതി അപ്‌ഡേറ്റ്, സംഗ്രഹം തുടങ്ങിയ വർക്ക്‌ഷോപ്പ് കാര്യങ്ങളിൽ മാത്രമേ എനിക്ക് സഹായിക്കാൻ കഴിയൂ. ദയവായി വർക്ക്‌ഷോപ്പ് ജോലികളെക്കുറിച്ച് ചോദിക്കൂ.",
    unknownText: "മനസ്സിലായില്ല. ദയവായി വീണ്ടും പറയൂ.",
    nothingPending: "ഇപ്പോൾ സേവ് ചെയ്യാൻ ഒന്നും ബാക്കിയില്ല. ഞാൻ എന്താണ് ചെയ്യേണ്ടത്?",
    greeting: (name) => `നമസ്കാരം ${name}! ഇന്ന് നിങ്ങളുടെ വർക്ക്‌ഷോപ്പിൽ എങ്ങനെ സഹായിക്കാം?`,
    thanks: "നന്ദി! മറ്റെന്തെങ്കിലും സഹായം വേണോ?",
    generalChat: (name) => `ഞാൻ കരിഗൻ ആണ്, നിങ്ങളുടെ വർക്ക്‌ഷോപ്പ് അസിസ്റ്റന്റ്, ${name}. ഏത് ഓർഡറിനെക്കുറിച്ചും അളവിനെക്കുറിച്ചും തീയതിയെക്കുറിച്ചും ചോദിക്കാം.`,
    forLabel: "ഉപഭോക്താവ്",
    dueLabel: "തീയതി",
    measurementsLabel: "അളവുകൾ",
    assigningLabel: "ജോലി",
    customerFieldLabel: "ഉപഭോക്താവിന്റെ പേര്",
    productFieldLabel: "സാധനം അല്ലെങ്കിൽ ഉൽപ്പന്നം",
    assignSummary: (stage, code, customer, product, assignee, dueStr) =>
      `${code} (${customer} - ${product}) ${stage} ജോലി ${assignee}-ന് നൽകുക${dueStr}.`,
    progressSummary: (code, customer, product, desc) =>
      `${code} (${customer} - ${product}) അപ്‌ഡേറ്റ്: ${desc}.`,
    deliverSummary: (code, customer, product) =>
      `ഓർഡർ ${code} (${customer} - ${product}) ഡെലിവറി ചെയ്തതായി രേഖപ്പെടുത്തുക.`,
    qaTeamLeader: (workers, teamSuffix) => `നിങ്ങളുടെ ടീം: ${workers}.${teamSuffix}`,
    qaTeamWorker: (names) => `വർക്ക്‌ഷോപ്പ് ടീം: ${names}.`,
    qaNoWorkers: "ഇതുവരെ തൊഴിലാളികളെ ചേർത്തിട്ടില്ല.",
    qaTeamSuffix: (teams) => ` ടീമുകൾ: ${teams}.`,
    qaWorkerFree: "ഒഴിവ്",
    qaWorkerOpen: (count) => `${count} ബാക്കി`,
    qaCustomerPhone: (name, phone) => `${name} ഫോൺ നമ്പർ ${phone} ആണ്.`,
    qaNoCustomerPhone: (name) => `${name} ഫോൺ നമ്പർ ഇതുവരെ സേവ് ചെയ്തിട്ടില്ല.`,
    qaWorkerNoTasks: (name) => `${name}-ന് ഇപ്പോൾ ബാക്കി ജോലികൾ ഒന്നുമില്ല.`,
    qaWorkerTasks: (name, count, listStr) => `${name}-ന് ${count} ബാക്കി ജോലികൾ ഉണ്ട്: ${listStr}.`,
    qaNoMeasurements: (label) => `${label}-ന് അളവുകൾ രേഖപ്പെടുത്തിയിട്ടില്ല.`,
    qaMeasurements: (label, mStr) => `${label} അളവുകൾ: ${mStr}.`,
    qaNoDueDate: (label) => `${label}-ന് തീയതി നിശ്ചയിച്ചിട്ടില്ല.`,
    qaDueDate: (label, dateStr) => `${label} തീയതി: ${dateStr}.`,
    qaNoMaterials: (label) => `${label}-ന് മെറ്റീരിയലുകൾ രേഖപ്പെടുത്തിയിട്ടില്ല.`,
    qaMaterials: (label, materials) => `${label} മെറ്റീരിയലുകൾ: ${materials}.`,
    qaNoOrderTasks: (label) => `${label}-ന് ഇതുവരെ ജോലികൾ നൽകിയിട്ടില്ല.`,
    qaOrderTasks: (label, tStr) => `${label} ജോലികൾ: ${tStr}.`,
    qaOrderStatus: (label, status, dueStr, tStr) => `${label} നിലവിലെ അവസ്ഥ: ${status}.${dueStr}${tStr}`,
    qaStatusLabel: "അവസ്ഥ",
    qaQtyLabel: "എണ്ണം",
    qaMaterialsLabel: "മെറ്റീരിയലുകൾ",
    qaTasksLabel: "ജോലികൾ",
    qaUnassigned: "നൽകിയിട്ടില്ല",
  },
};

export function getTemplates(lang: Lang): Phrases {
  return TEMPLATES[lang] ?? TEMPLATES.en;
}
