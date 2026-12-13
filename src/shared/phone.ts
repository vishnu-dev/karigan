import type { Lang, OrderStatus } from "./types";

/**
 * Normalizes Indian / international phone numbers to E.164 format (+91XXXXXXXXXX).
 * Returns null if the input does not contain a valid phone number.
 */
export function normalizePhoneE164(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const digitsOnly = trimmed.replace(/\D/g, "");
  if (digitsOnly.length === 10 && /^[6-9]/.test(digitsOnly)) {
    return `+91${digitsOnly}`;
  }
  if (digitsOnly.length === 11 && digitsOnly.startsWith("0") && /^[6-9]/.test(digitsOnly.slice(1))) {
    return `+91${digitsOnly.slice(1)}`;
  }
  if (digitsOnly.length === 12 && digitsOnly.startsWith("91") && /^[6-9]/.test(digitsOnly.slice(2))) {
    return `+${digitsOnly}`;
  }
  if (trimmed.startsWith("+") && digitsOnly.length >= 10 && digitsOnly.length <= 15) {
    return `+${digitsOnly}`;
  }
  return null;
}

export function formatWhatsAppNumber(phone?: string | null): string | null {
  const e164 = normalizePhoneE164(phone);
  if (!e164) return null;
  return e164.replace(/^\+/, "");
}

const WHATSAPP_TEMPLATES: Record<
  Lang,
  (p: { customer: string; product: string; code: string; workshop: string; status: OrderStatus; dueDate?: string | null }) => string
> = {
  en: ({ customer, product, code, workshop, status, dueDate }) => {
    if (status === "Completed") {
      return `Hello ${customer}, your ${product} (${code}) is ready for pickup at ${workshop}!`;
    }
    if (status === "Delivered") {
      return `Hello ${customer}, thank you for picking up your ${product} (${code}) from ${workshop}.`;
    }
    return `Hello ${customer}, update on your ${product} (${code}) at ${workshop}: status is ${status}${dueDate ? `, due ${dueDate}` : ""}.`;
  },
  hi: ({ customer, product, code, workshop, status, dueDate }) => {
    if (status === "Completed") {
      return `नमस्ते ${customer} जी, आपका ${product} (${code}) ${workshop} में तैयार है। कृपया आकर ले जाएँ!`;
    }
    if (status === "Delivered") {
      return `नमस्ते ${customer} जी, ${workshop} से आपका ${product} (${code}) डिलीवर हो गया है। धन्यवाद!`;
    }
    return `नमस्ते ${customer} जी, ${workshop} में आपके ${product} (${code}) का स्टेटस: ${status}${dueDate ? ` (तारीख: ${dueDate})` : ""}।`;
  },
  ta: ({ customer, product, code, workshop, status, dueDate }) => {
    if (status === "Completed") {
      return `வணக்கம் ${customer}, உங்கள் ${product} (${code}) ${workshop}-ல் தயாராகிவிட்டது. வந்து பெற்றுக்கொள்ளலாம்!`;
    }
    if (status === "Delivered") {
      return `வணக்கம் ${customer}, ${workshop}-ல் உங்கள் ${product} (${code}) ஒப்படைக்கப்பட்டது. நன்றி!`;
    }
    return `வணக்கம் ${customer}, ${workshop}-ல் உங்கள் ${product} (${code}) நிலை: ${status}${dueDate ? ` (தேதி: ${dueDate})` : ""}.`;
  },
  kn: ({ customer, product, code, workshop, status, dueDate }) => {
    if (status === "Completed") {
      return `ನಮಸ್ಕಾರ ${customer}, ನಿಮ್ಮ ${product} (${code}) ${workshop} ನಲ್ಲಿ ಸಿದ್ಧವಾಗಿದೆ. ಬಂದು ತೆಗೆದುಕೊಳ್ಳಬಹುದು!`;
    }
    if (status === "Delivered") {
      return `ನಮಸ್ಕಾರ ${customer}, ${workshop} ನಿಂದ ನಿಮ್ಮ ${product} (${code}) ತಲುಪಿಸಲಾಗಿದೆ. ಧನ್ಯವಾದಗಳು!`;
    }
    return `ನಮಸ್ಕಾರ ${customer}, ${workshop} ನಲ್ಲಿ ನಿಮ್ಮ ${product} (${code}) ಸ್ಥಿತಿ: ${status}${dueDate ? ` (ದಿನಾಂಕ: ${dueDate})` : ""}.`;
  },
  te: ({ customer, product, code, workshop, status, dueDate }) => {
    if (status === "Completed") {
      return `నమస్కారం ${customer} గారు, మీ ${product} (${code}) ${workshop} లో సిద్ధంగా ఉంది. వచ్చి తీసుకోవచ్చు!`;
    }
    if (status === "Delivered") {
      return `నమస్కారం ${customer} గారు, ${workshop} నుండి మీ ${product} (${code}) డెలివరీ అయింది. ధన్యవాదాలు!`;
    }
    return `నమస్కారం ${customer} గారు, ${workshop} లో మీ ${product} (${code}) స్థితి: ${status}${dueDate ? ` (తేదీ: ${dueDate})` : ""}.`;
  },
  ml: ({ customer, product, code, workshop, status, dueDate }) => {
    if (status === "Completed") {
      return `നമസ്കാരം ${customer}, നിങ്ങളുടെ ${product} (${code}) ${workshop}-ൽ തയ്യാറായിട്ടുണ്ട്. വന്ന് വാങ്ങാം!`;
    }
    if (status === "Delivered") {
      return `നമസ്കാരം ${customer}, ${workshop}-ൽ നിന്ന് നിങ്ങളുടെ ${product} (${code}) കൈമാറി. നന്ദി!`;
    }
    return `നമസ്കാരം ${customer}, ${workshop}-ൽ നിങ്ങളുടെ ${product} (${code}) നില: ${status}${dueDate ? ` (തീയതി: ${dueDate})` : ""}.`;
  },
};

export function buildWhatsAppOrderUrl(opts: {
  phone?: string | null;
  customerName: string;
  product: string;
  orderCode: string;
  workshopName: string;
  status: OrderStatus;
  dueDate?: string | null;
  lang: Lang;
}): string | null {
  const waNum = formatWhatsAppNumber(opts.phone);
  if (!waNum) return null;
  const builder = WHATSAPP_TEMPLATES[opts.lang] ?? WHATSAPP_TEMPLATES.en;
  const message = builder({
    customer: opts.customerName,
    product: opts.product,
    code: opts.orderCode,
    workshop: opts.workshopName,
    status: opts.status,
    dueDate: opts.dueDate,
  });
  return `https://wa.me/${waNum}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppWorkerInviteUrl(opts: {
  phone?: string | null;
  workerName: string;
  workshopName: string;
  appUrl: string;
}): string | null {
  const waNum = formatWhatsAppNumber(opts.phone);
  if (!waNum) return null;
  const msg = `Namaste ${opts.workerName}, you have been added to ${opts.workshopName} on Karigan. Open ${opts.appUrl} and sign in with your phone number to see your tasks.`;
  return `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`;
}
