import { useEffect, useRef, useState } from 'react';
import { Check, Mic, MicOff, Plus, ReceiptText, Volume2 } from 'lucide-react';
import { formatINR, SPEECH_LOCALES } from '../lib/format';
import { isSpeechSupported, startListenSession } from '../lib/speech';
import type { ListenSession } from '../lib/speech';
import type { Language } from '../lib/types';
import { balanceFor, emptyDraft, interpret, makeRecord, persistInvoices, readInvoices, spokenBalance, totals, validate } from './ledger';
import type { Draft, InvoiceLine } from './ledger';

const button = 'rounded-xl px-4 py-2.5 text-sm font-semibold ring-1 ring-inset ring-emerald-200 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-40';
const primary = 'rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700';
const input = 'w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm focus:outline-emerald-700';
const initialMessage = 'Speak an order or type it below. Review the amounts before you save.';

const examples: Record<string, [string, string, string]> = {
  te: ['రవి కి మూడు షర్ట్లు ఒక్కొక్కటి 200 రూపాయలు అడ్వాన్స్ 300', 'అడ్వాన్స్ 200, 300 కాదు', 'రవి బాకీ ఎంత?'],
  hi: ['रवि, 3 shirts 200 each, advance 300', 'एडवांस 200 करो, 300 नहीं', 'रवि का बकाया कितना है?'],
  en: ['Invoice for Ravi, 3 shirts at 200 each, advance 300', 'Change advance to 200, not 300', 'Balance for Ravi'],
};

export function GuestDemo() {
  const [language, setLanguage] = useState<Language>('te');
  const [text, setText] = useState('');
  const [alternatives, setAlternatives] = useState<string[]>([]);
  const [chooseCustomer, setChooseCustomer] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [invoices, setInvoices] = useState(() => readInvoices(localStorage));
  const [recordId, setRecordId] = useState<string | null>(null);
  const [message, setMessage] = useState(initialMessage);
  const [listening, setListening] = useState(false);
  const [readout, setReadout] = useState('');
  const session = useRef<ListenSession | null>(null);
  const lastMicError = useRef('');
  const { total, due } = totals(draft);
  const phrases = examples[language] ?? examples.en;

  useEffect(() => () => {
    session.current?.cancel();
    window.speechSynthesis?.cancel();
  }, []);

  const showBalance = (customer: string | null) => {
    const answer = balanceFor(invoices, customer);
    const who = customer || 'All customers';
    if (!answer.count) {
      setChooseCustomer(invoices.length > 0 && customer !== null);
      setMessage(`No saved invoices matched “${who}”. Select the saved name if you meant someone else.`);
      return;
    }
    setChooseCustomer(false);
    setReadout(spokenBalance(language, customer, answer.due, answer.unpaid));
    setMessage(`${who}: ${formatINR(answer.due)} due across ${answer.unpaid} unpaid ${answer.unpaid === 1 ? 'invoice' : 'invoices'}.`);
  };

  const apply = (command: string) => {
    setChooseCustomer(false);
    setAlternatives([]);
    const result = interpret(command, language, draft);
    setReadout('');
    if (result.kind === 'clarify') return setMessage(result.reason);
    if (result.kind === 'balance') return showBalance(result.customer);
    if (result.kind === 'advance') {
      const next = { ...draft, advance: result.value };
      const error = validate(next);
      if (error) return setMessage(error);
      setDraft(next);
      setMessage(`Advance updated to ${formatINR(result.value)}. Review the amount due before saving.`);
      return;
    }
    setRecordId(null);
    setDraft({ customer: result.parsed.customer, items: result.parsed.items, advance: result.parsed.advance });
    setMessage('Draft created. Check the customer, items, rate and advance before saving.');
  };

  const listen = () => {
    if (session.current?.active) { session.current.stop(); return; }
    window.speechSynthesis?.cancel();
    if (!window.isSecureContext || !isSpeechSupported()) {
      setMessage('This browser cannot open the mic here. Use Chrome on localhost or HTTPS, or type your command.');
      return;
    }
    setAlternatives([]);
    setChooseCustomer(false);
    lastMicError.current = '';
    setListening(true);
    setMessage('Listening. Press Stop when you finish.');
    const started = startListenSession(language, {
      onTranscript: setText,
      onAlternatives: setAlternatives,
      onStateChange: state => setListening(state !== 'stopped'),
      onError: code => {
        if (code === 'aborted') return;
        lastMicError.current = code;
        setMessage(code === 'not-allowed' || code === 'service-not-allowed'
          ? 'Microphone access was denied. Allow it in your browser, or type your command.'
          : 'Speech recognition couldn’t finish. Check your microphone or connection, or type below.');
      },
      onFinish: (value, reason) => {
        session.current = null;
        setListening(false);
        if (value) setText(value);
        if (reason === 'error' || lastMicError.current) return;
        setMessage(value
          ? 'Transcript ready. Check the words, then choose Apply command.'
          : 'I didn’t catch that. Try the mic again or type your command.');
      },
    });
    session.current = started?.active ? started : null;
    if (!session.current) setListening(false);
  };

  const speak = () => {
    if (listening) return;
    const engine = window.speechSynthesis;
    if (!engine || typeof SpeechSynthesisUtterance === 'undefined') {
      setMessage('Readback is unavailable here. The total and amount due are shown on screen.');
      return;
    }
    const amount = (n: number) => new Intl.NumberFormat(language === 'te' ? 'te-IN' : 'en-IN').format(n);
    const invoiceSummary = language === 'te'
      ? `మొత్తం ${amount(total)} రూపాయలు. అడ్వాన్స్ ${amount(draft.advance)} రూపాయలు. బాకీ ${amount(due)} రూపాయలు.`
      : language === 'hi'
      ? `कुल ${amount(total)} रुपये। एडवांस ${amount(draft.advance)} रुपये। बकाया ${amount(due)} रुपये।`
      : `Total ${amount(total)} rupees. Advance ${amount(draft.advance)} rupees. Due ${amount(due)} rupees.`;
    const utterance = new SpeechSynthesisUtterance(readout || invoiceSummary);
    utterance.lang = SPEECH_LOCALES[language];
    const voice = engine.getVoices().find(v => v.lang.toLowerCase().split('-')[0] === utterance.lang.toLowerCase().split('-')[0]);
    if (voice) utterance.voice = voice;
    utterance.onerror = event => {
      if (event.error === 'interrupted' || event.error === 'canceled') return;
      setMessage('No matching speaking voice is available. The result is still shown on screen.');
    };
    engine.cancel();
    engine.speak(utterance);
  };

  const updateLine = (index: number, patch: Partial<InvoiceLine>) => {
    setReadout('');
    setDraft(current => ({ ...current, items: current.items.map((line, i) => i === index ? { ...line, ...patch } : line) }));
  };

  const save = () => {
    const error = validate(draft);
    if (error) return setMessage(error);
    try {
      const id = recordId ?? crypto.randomUUID();
      const record = makeRecord(draft, id, new Date().toISOString());
      const updated = [record, ...invoices.filter(invoice => invoice.id !== id)].slice(0, 100);
      persistInvoices(localStorage, updated);
      setInvoices(updated);
      setDraft(record);
      setRecordId(id);
      setReadout('');
      setMessage(`Saved ${record.customer}’s invoice on this device. Ask “balance for ${record.customer}”.`);
    } catch { setMessage('Could not save on this browser. Your draft is still here.'); }
  };

  return (
    <main className="min-h-screen bg-[#f3f7ee] px-4 py-7 text-emerald-950 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header className="mb-6 rounded-3xl bg-emerald-950 p-6 text-white sm:p-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 flex items-center gap-2 text-lg font-bold tracking-wide"><ReceiptText size={21} /> BOLO</p>
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-emerald-100">Guest demo · no account required</span>
          </div>
          <h1 className="max-w-xl text-3xl font-bold leading-tight sm:text-4xl">Speak an order. Know what’s owed.</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-emerald-100">Make a bill, correct the advance, and ask for a customer’s unpaid balance. Demo invoices stay in this browser.</p>
        </header>

        <div className="grid items-start gap-5 md:grid-cols-2">
          <section aria-labelledby="command-title" className="rounded-3xl bg-white p-5 shadow-sm">
            <h2 id="command-title" className="text-lg font-bold">1. Tell BOLO what to do</h2>
            <div className="my-4 flex flex-wrap items-end gap-3">
              <label className="flex-1 text-sm font-semibold">Microphone language
                <select className={input + ' mt-1'} value={language} onChange={e => setLanguage(e.target.value as Language)} disabled={listening}>
                  <option value="te">తెలుగు · Telugu</option><option value="hi">हिन्दी · Hindi</option><option value="en">English</option>
                </select>
              </label>
              <button type="button" aria-pressed={listening} className={primary + ' inline-flex items-center gap-2'} onClick={listen}>
                {listening ? <MicOff size={16} /> : <Mic size={16} />}{listening ? 'Stop' : 'Speak'}
              </button>
            </div>
            <label className="block text-sm font-semibold">Transcript or typed command
              <textarea className={input + ' mt-1 min-h-24'} value={text} onChange={e => setText(e.target.value)} disabled={listening} />
            </label>
            {!listening && alternatives.length > 0 && <section className="mt-3" aria-label="Other possible transcripts">
              <p className="text-xs font-semibold">Did Chrome hear the name or amount wrong? Compare what it heard:</p>
              <div className="mt-2 flex flex-col items-stretch gap-2">{alternatives.map(candidate =>
                <button type="button" className={button + ' text-left'} key={candidate} onClick={() => {
                  setText(candidate);
                  setAlternatives([]);
                  setMessage('Alternative selected. Check its names and amounts before applying.');
                }}>{candidate}</button>)}</div>
            </section>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={primary} onClick={() => apply(text)} disabled={listening}>Apply command</button>
              <button type="button" className={button + ' inline-flex items-center gap-2'} onClick={speak} disabled={listening || (!readout && !draft.items.length)}><Volume2 size={16} />Read result</button>
            </div>
            <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm leading-5" role="status">{message}</p>
            {chooseCustomer && <div className="mt-3">
              <p className="text-xs font-semibold">Confirm which saved customer you meant:</p>
              <div className="mt-2 flex flex-wrap gap-2">{[...new Set(invoices.map(invoice => invoice.customer))].map(name =>
                <button type="button" className={button} key={name} onClick={() => showBalance(name)}>{name}</button>)}</div>
            </div>}
            <div className="mt-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Sample commands</p>
              {phrases.map((phrase, i) => <button type="button" key={phrase} className={button + ' mr-2'} onClick={() => setText(phrase)} disabled={listening}>{['New invoice', 'Correct advance', 'Check balance'][i]}</button>)}
              <p className="text-xs leading-5 text-emerald-800">Samples fill the input, then choose Apply command. Browser speech may need internet; typing does not use Gemini.</p>
            </div>
          </section>

          <section aria-labelledby="invoice-title" className="rounded-3xl bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <h2 id="invoice-title" className="text-lg font-bold">2. Review and save</h2>
              <button type="button" className={button} onClick={() => { setDraft(emptyDraft()); setRecordId(null); setReadout(''); setMessage(initialMessage); }}>New draft</button>
            </div>
            <label className="mt-3 block text-sm font-semibold">Customer
              <input className={input + ' mt-1'} value={draft.customer} onChange={e => setDraft({ ...draft, customer: e.target.value })} />
            </label>
            {draft.items.map((line, i) => (
              <div key={i} className="mt-3 grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] items-end gap-2 text-xs font-semibold">
                <label>Item<input aria-label={`Item ${i + 1}`} className={input} value={line.name} onChange={e => updateLine(i, { name: e.target.value })} /></label>
                <label>Qty<input aria-label={`Quantity ${i + 1}`} className={input} type="number" min="1" value={line.quantity} onChange={e => updateLine(i, { quantity: Number(e.target.value) })} /></label>
                <label>Rate ₹<input aria-label={`Rate ${i + 1}`} className={input} type="number" min="0" step="0.01" value={line.unit_price} onChange={e => updateLine(i, { unit_price: Number(e.target.value) })} /></label>
                <button type="button" className="rounded-lg p-2 text-lg hover:bg-red-50 hover:text-red-700" aria-label={`Remove item ${i + 1}`} onClick={() => { setReadout(''); setDraft({ ...draft, items: draft.items.filter((_, j) => i !== j) }); }}>×</button>
              </div>
            ))}
            <button type="button" className={button + ' mt-3 inline-flex items-center gap-2'} onClick={() => setDraft({ ...draft, items: [...draft.items, { name: '', quantity: 1, unit_price: 0 }] })}><Plus size={16} />Add item</button>
            <label className="mt-3 block text-sm font-semibold">Advance ₹
              <input className={input + ' mt-1'} type="number" min="0" step="0.01" value={draft.advance} onChange={e => { setReadout(''); setDraft({ ...draft, advance: Number(e.target.value) }); }} />
            </label>
            <dl className="my-4 grid grid-cols-2 gap-3 rounded-xl bg-emerald-50 p-3 text-sm">
              <div><dt>Total</dt><dd className="text-xl font-bold">{formatINR(total)}</dd></div>
              <div><dt>Amount due</dt><dd className="text-xl font-bold" data-testid="amount-due">{formatINR(due)}</dd></div>
            </dl>
            <button type="button" className={primary + ' inline-flex items-center gap-2'} onClick={save}><Check size={16} />Save invoice</button>
          </section>
        </div>

        <section className="mt-5 rounded-3xl bg-white p-5 shadow-sm" aria-labelledby="saved-title">
          <h2 id="saved-title" className="text-lg font-bold">Saved invoices</h2>
          {invoices.length ? <ul className="mt-2 divide-y divide-emerald-100">
            {invoices.map(invoice => <li key={invoice.id}><button type="button" className="flex w-full justify-between gap-3 p-3 text-left text-sm hover:bg-emerald-50" onClick={() => {
              setDraft(invoice); setRecordId(invoice.id); setReadout(''); setMessage(`Opened ${invoice.customer}’s saved invoice.`);
            }}><span>{invoice.customer}</span><span className="font-semibold">{formatINR(totals(invoice).due)} due</span></button></li>)}
          </ul> : <p className="mt-2 text-sm">No invoices saved yet.</p>}
        </section>
      </div>
    </main>
  );
}
