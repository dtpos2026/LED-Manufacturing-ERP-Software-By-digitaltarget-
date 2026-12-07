/** Normalises a Pakistani/international phone number for WhatsApp (0345... -> 92345...). */
export const waPhone = (p?: string | null) => { const d = (p ?? '').replace(/\D/g, ''); return d.startsWith('00') ? d.slice(2) : d.startsWith('0') ? '92' + d.slice(1) : d; };
export const WA_KEY = 'dt-wa-open', WA_EVENT = 'dt-wa-open';
/** Opens the WhatsApp page inside the software (QR code shown right there). With a phone and text, that chat opens with the message ready to send. */
export const openWhatsApp = (phone?: string | null, text?: string) => {
  const ph = waPhone(phone); const url = ph ? `https://web.whatsapp.com/send?phone=${ph}&text=${encodeURIComponent((text ?? '').slice(0, 1500))}` : 'https://web.whatsapp.com/';
  try { sessionStorage.setItem(WA_KEY, url); } catch { /* ignore */ }
  window.dispatchEvent(new Event(WA_EVENT)); window.location.hash = '#/whatsapp';
};
