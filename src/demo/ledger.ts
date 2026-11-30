import { normalizeSpokenNumbers, parseWithRules } from '../lib/parserRules';
import type { ParsedInvoice } from '../lib/parserRules';
import type { Language } from '../lib/types';

export interface InvoiceLine { name: string; quantity: number; unit_price: number }
export interface Draft { customer: string; items: InvoiceLine[]; advance: number }
export interface SavedInvoice extends Draft { id: string; savedAt: string }

const storageKey = 'bolo.guest.invoices.v1';
const DIGITS = ['౦౧౨౩౪౫౬౭౮౯', '०१२३४५६७८९'];
const advanceWord = /advance|అడ్వాన్సు?|ముందస్తు|एडवांस|अग्रिम|आगाऊ/iu;
const correctionWord = /\b(?:change|correct|update|replace|make|set|not|instead)\b|కాదు|బదులు|మార్చ|नहीं|नही|बदलो|ऐवजी/iu;
const additionWord = /\b(?:another|additional|extra|add|more)\b|ఇంకో|ఇంకా|అదనంగా|और|अतिरिक्त|आणखी/iu;
const stripAmountFormatting = (text: string) => text.replace(/[౦-౯०-९]/gu, char =>
  String(DIGITS.map(group => group.indexOf(char)).find(index => index >= 0)),
).replace(/(?<=\d),(?=\d{2,3}\b)/g, '');
export const emptyDraft = (): Draft => ({ customer: '', items: [], advance: 0 });
export const cleanName = (value: string) => value.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
export const cents = (amount: number) => Math.round(amount * 100);

export function totals(draft: Draft) {
  const gross = draft.items.reduce((sum, line) => sum + cents(line.unit_price) * line.quantity, 0);
  return { total: gross / 100, due: Math.max(0, gross - cents(draft.advance)) / 100 };
}

export function validate(draft: Draft) {
  if (!draft.customer.trim()) return 'Enter a customer name before saving.';
  if (!draft.items.length || draft.items.some(line => !line.name.trim() || !Number.isInteger(line.quantity) || line.quantity <= 0 || !Number.isFinite(line.unit_price) || line.unit_price < 0 || line.unit_price > 10000000)) {
    return 'Add a valid item, whole quantity, and rate before saving.';
  }
  const { total } = totals(draft);
  if (!Number.isFinite(total) || total > 10000000) return 'The invoice total must be at most ₹1 crore.';
  if (!Number.isFinite(draft.advance) || draft.advance < 0 || cents(draft.advance) > cents(total)) return 'Advance must be between ₹0 and the total.';
  return '';
}

function isSaved(value: unknown): value is SavedInvoice {
  if (!value || typeof value !== 'object') return false;
  const record = value as SavedInvoice;
  return typeof record.id === 'string' && typeof record.savedAt === 'string'
    && typeof record.customer === 'string' && typeof record.advance === 'number'
    && Array.isArray(record.items)
    && record.items.every(item => item && typeof item.name === 'string' && typeof item.quantity === 'number' && typeof item.unit_price === 'number')
    && !validate(record);
}

export function readInvoices(store: Pick<Storage, 'getItem'>): SavedInvoice[] {
  try {
    const parsed: unknown = JSON.parse(store.getItem(storageKey) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isSaved).slice(0, 100) : [];
  } catch { return []; }
}

export function persistInvoices(store: Pick<Storage, 'setItem'>, invoices: SavedInvoice[]) {
  store.setItem(storageKey, JSON.stringify(invoices.slice(0, 100)));
}

export function makeRecord(draft: Draft, id: string, savedAt: string): SavedInvoice {
  if (validate(draft)) throw new Error(validate(draft));
  return {
    id, savedAt, customer: draft.customer.trim(), advance: cents(draft.advance) / 100,
    items: draft.items.map(item => ({ name: item.name.trim(), quantity: item.quantity, unit_price: cents(item.unit_price) / 100 })),
  };
}

export type Intent =
  | { kind: 'advance'; value: number }
  | { kind: 'invoice'; parsed: ParsedInvoice }
  | { kind: 'balance'; customer: string | null }
  | { kind: 'clarify'; reason: string };

function balanceName(text: string): string | null | undefined {
  const en = text.match(/^(?:what(?:'s| is)\s+)?(?:the\s+)?(?:unpaid\s+)?balance(?:\s+(?:for|of)\s+(.+))?[?.!]?$/iu)
    ?? text.match(/^how much (?:does|is)\s+(.+?)\s+(?:owe|due)[?.!]?$/iu);
  if (en) return en[1]?.replace(/[?.!]+$/u, '').trim() || null;
  const teMixed = text.match(/^(.+?)\s*(?:కి|కు|\bki)?\s*(?:ఇంకా|\binka)?\s*(?:ఎంత|\bentha)\s*(?:బాకీ|బ్యాలెన్స్|due|balance)\s*(?:ఉంది|ఉందీ|ఉందా|undi)?[?.!]*$/iu);
  if (teMixed) return teMixed[1].trim() || null;
  const te = text.match(/^(.*?)\s*(?:బాకీ|బ్యాలెన్స్)\s*(?:ఎంత|చెప్పు|చెప్పండి)?[?.!]?$/u);
  if (te) return te[1].trim().replace(/(?:కి|కు)$/u, '').trim() || null;
  const hiMixed = text.match(/^(.+?)\s+(?:का|की|के|ka|ki|ke)\s+(?:kitna\s+|कितना\s+)?(?:due|balance)\s*(?:kitna|कितना)?\s*(?:है|hai)?[?.!]*$/iu);
  if (hiMixed) return hiMixed[1].trim() || null;
  const hi = text.match(/^(.*?)\s*(?:का|की)?\s*(?:बकाया|बैलेंस)\s*(?:कितना है|बताओ)?[?.!]?$/u);
  if (hi) return hi[1].trim().replace(/\s+(?:का|की)$/u, '') || null;
  return undefined;
}

export function interpretAdvance(text: string, draft: Draft): Extract<Intent, {kind: 'advance' | 'clarify'}> | null {
  const normalized = normalizeSpokenNumbers(stripAmountFormatting(text.normalize('NFKC')).replace(/([,!?])(?=\s|$)/gu, ' $1 ')).trim();
  if (advanceWord.test(normalized) && (correctionWord.test(normalized) || additionWord.test(normalized))) {
    if (/(?:[-−]\s*₹?\s*\d|\bminus\b)/iu.test(normalized)) return { kind: 'clarify', reason: 'Advance cannot be negative.' };
    if (!draft.items.length) return { kind: 'clarify', reason: 'Create or open an invoice before changing its advance.' };
    if (/\b(?:shirts?|items?|qty|quantity|unit price|per item)\b|షర్ట్లు|చొక్కాలు/iu.test(normalized)) return { kind: 'clarify', reason: 'Change one field at a time. Tell me only the new advance.' };
    const numbers = [...normalized.matchAll(/\d+(?:\.\d+)?/gu)].map(match => ({ value: Number(match[0]), index: match.index ?? 0 }));
    if (numbers.length === 2 && /\bfrom\b.+\bto\b/iu.test(normalized) && !additionWord.test(normalized)) {
      if (cents(numbers[0].value) !== cents(draft.advance)) return { kind: 'clarify', reason: 'The old advance does not match this invoice. Say the new advance only.' };
      return { kind: 'advance', value: numbers[1].value };
    }
    if (numbers.length === 2 && /\bnot\b|కాదు|नहीं/iu.test(normalized) && !additionWord.test(normalized)) {
      const beforeFirst = normalized.slice(0, numbers[0].index);
      const between = normalized.slice(numbers[0].index + String(numbers[0].value).length, numbers[1].index);
      const afterSecond = normalized.slice(numbers[1].index + String(numbers[1].value).length);
      const neg = /\bnot\b|కాదు|नहीं/iu;
      if (!neg.test(beforeFirst) && (neg.test(between) || neg.test(afterSecond)) && cents(numbers[1].value) === cents(draft.advance)) return { kind: 'advance', value: numbers[0].value };
      if (neg.test(beforeFirst) && !neg.test(between) && cents(numbers[0].value) === cents(draft.advance)) return { kind: 'advance', value: numbers[1].value };
    }
    if (numbers.length === 1 && /\bnot\b|కాదు|नहीं|नही/iu.test(normalized)) return { kind: 'clarify', reason: 'Say the new advance directly without a negation.' };
    if (numbers.length !== 1) return { kind: 'clarify', reason: 'Say one clear amount, for example, “change advance to 200.”' };
    if (additionWord.test(normalized) && correctionWord.test(normalized)) return { kind: 'clarify', reason: 'Say whether to replace the advance or add to it.' };
    return { kind: 'advance', value: additionWord.test(normalized) ? (cents(draft.advance) + cents(numbers[0].value)) / 100 : numbers[0].value };
  }
  if (draft.items.length && additionWord.test(normalized) && !advanceWord.test(normalized) && /\d/.test(normalized)) return { kind: 'clarify', reason: 'Say “add 50 to the advance” or edit the item directly.' };
  return null;
}

export function interpret(text: string, lang: Language, draft: Draft): Intent {
  const normalized = stripAmountFormatting(text.normalize('NFKC')).trim();
  const name = balanceName(normalized);
  if (name !== undefined) return { kind: 'balance', customer: name };
  const advance = interpretAdvance(normalized, draft);
  if (advance) return advance;
  const parsed = parseWithRules(normalized, lang);
  if (!parsed.ok || !parsed.items.length) return { kind: 'clarify', reason: 'No invoice changed. Try a customer, quantity, item and price, or ask “balance for Ravi”.' };
  return { kind: 'invoice', parsed };
}

export function balanceFor(invoices: SavedInvoice[], name: string | null) {
  const key = cleanName(name || '');
  const hits = invoices.filter(invoice => name === null || (key !== '' && cleanName(invoice.customer) === key));
  return {
    count: hits.length,
    unpaid: hits.filter(invoice => totals(invoice).due > 0).length,
    due: hits.reduce((sum, invoice) => sum + cents(totals(invoice).due), 0) / 100,
  };
}

export function spokenBalance(lang: Language, customer: string | null, due: number, unpaid: number) {
  const amount = new Intl.NumberFormat('en-IN').format(due);
  if (lang === 'te') return `${customer || 'అందరి మొత్తం'} బాకీ ${amount} రూపాయలు. చెల్లించాల్సిన బిల్లులు ${unpaid}.`;
  if (lang === 'hi') return `${customer || 'सभी ग्राहकों'} का बकाया ${amount} रुपये। बकाया बिल ${unpaid}।`;
  return `${customer || 'All customers'}: ${amount} rupees due across ${unpaid} unpaid ${unpaid === 1 ? 'invoice' : 'invoices'}.`;
}
