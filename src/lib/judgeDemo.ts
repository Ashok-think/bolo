import type { Business, Customer, Invoice, InvoiceItem } from './types';

// Browser-only sample workspace. Never attach credentials or make a real network request.
export const demoBusiness: Business = {
  id: 'bolo-demo-workspace', user_id: 'bolo-demo-local', name: 'Bolo Demo',
  upi_id: '', phone: null, language: 'te', qr_image_url: null, created_at: '2026-01-01T00:00:00Z',
};

type LocalInvoice = Invoice & { request_id?: string };
type Ledger = { business: Business; customers: Customer[]; invoices: LocalInvoice[]; items: InvoiceItem[] };
const KEY = 'bolo.original-judge-demo.v1';
const empty = (): Ledger => ({ business: {...demoBusiness}, customers: [], invoices: [], items: [] });
const read = (): Ledger => {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null') || empty(); } catch { return empty(); }
};
export const getLocalBusiness = () => read().business;
const write = (state: Ledger) => localStorage.setItem(KEY, JSON.stringify(state));
const ok = (value: unknown) => Response.json(value);
const fail = (message: string, status = 400) => Response.json({ message, code: 'BOLO_LOCAL_DEMO', hint: null, details: null }, { status });
const money = (value: number) => Math.round(value * 100) / 100;

export const judgeFetch: typeof fetch = async (input, init) => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  const segments = url.pathname.split('/').filter(Boolean);
  const table = segments[2];
  if (url.origin !== 'http://127.0.0.1:54321' || segments[0] !== 'rest' || segments[1] !== 'v1')
    return fail('A hosted configuration is required for this feature.');
  const state = read();
  try {
    if (table === 'rpc' && req.method === 'POST' && segments[3] === 'create_invoice_batched_v2') {
      const b = await req.json();
      if (b.p_business_id !== demoBusiness.id || typeof b.p_request_id !== 'string' || !Array.isArray(b.p_items) || !b.p_items.length || b.p_items.length > 30) return fail('Enter at least one valid bill item.');
      const existing = state.invoices.find(inv => inv.request_id === b.p_request_id);
      if (existing) return ok(existing);
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const items: InvoiceItem[] = b.p_items.map((row: Record<string, unknown>) => ({
        id: crypto.randomUUID(), invoice_id: id, name: String(row.name ?? '').trim().slice(0, 150),
        quantity: Number(row.quantity), unit_price: money(Number(row.unit_price)),
      }));
      if (items.some(i => !i.name || !Number.isFinite(i.quantity) || i.quantity <= 0 || !Number.isFinite(i.unit_price) || i.unit_price < 0)) return fail('Check the quantity and rate.');
      const total = money(items.reduce((sum, i) => sum + i.quantity * i.unit_price, 0));
      const advance = money(Number(b.p_advance));
      if (!Number.isFinite(total) || total > 10000000 || !Number.isFinite(advance) || advance < 0 || advance > total) return fail('Advance must be between zero and the bill total.');
      const name = typeof b.p_customer_name === 'string' ? b.p_customer_name.trim().slice(0, 100) : '';
      let customer = state.customers.find(c => c.id === b.p_customer_id);
      if (!customer && name) customer = state.customers.find(c => c.name.toLowerCase() === name.toLowerCase());
      if (!customer && name) {
        customer = { id: crypto.randomUUID(), business_id: demoBusiness.id, name, phone: null, created_at: now };
        state.customers.push(customer);
      }
      const inv: LocalInvoice = {
        id, business_id: demoBusiness.id, customer_id: customer?.id ?? null, number: Math.max(0,...state.invoices.map(i => i.number)) + 1,
        total, paid_amount: advance, status: advance === total ? 'paid' : 'pending', paid_at: advance === total ? now : null,
        sent_at: null, notes: typeof b.p_notes === 'string' ? b.p_notes.slice(0, 500) : null, public_token: '', due_date: null,
        created_at: now, request_id: b.p_request_id,
      };
      state.invoices.push(inv); state.items.push(...items); write(state);
      return ok(inv);
    }
    const rows: object[] | undefined = table === 'businesses' ? [state.business] :
      table === 'customers' ? state.customers : table === 'invoices' ? state.invoices :
      table === 'invoice_items' ? state.items : undefined;
    if (!rows) return fail('This feature requires the hosted app.');
    if (req.method !== 'GET') return fail('Use the hosted app for payments, settings changes, and sharing.');
    let matches = rows.map(row => ({...row}) as Record<string, unknown>);
    for (const [field, value] of url.searchParams) {
      if (value.startsWith('eq.')) matches = matches.filter(row => String(row[field]) === value.slice(3));
      if (value.startsWith('neq.')) matches = matches.filter(row => String(row[field]) !== value.slice(4));
    }
    const order = url.searchParams.get('order')?.split('.')[0];
    if (order) matches.sort((a, b) => String(a[order]).localeCompare(String(b[order])) * (url.searchParams.get('order')?.endsWith('.desc') ? -1 : 1));
    const limit = Number(url.searchParams.get('limit'));
    if (limit > 0) matches = matches.slice(0, limit);
    if (table === 'invoices') matches = matches.map(row => ({
      ...row, customers: state.customers.find(c => c.id === row.customer_id) ?? null,
      businesses: state.business, invoice_items: state.items.filter(i => i.invoice_id === row.id),
    }));
    if (req.headers.get('accept')?.includes('vnd.pgrst.object')) return matches.length === 1 ? ok(matches[0]) : fail('Record not found.', 406);
    return ok(matches);
  } catch {
    return fail('Could not read or save this local demo. Browser storage is required.');
  }
};
