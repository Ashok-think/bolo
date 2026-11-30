import assert from 'node:assert/strict';
import test from 'node:test';
import { balanceFor, emptyDraft, interpret, makeRecord, persistInvoices, readInvoices, spokenBalance, totals, validate } from '../src/demo/ledger';

const order = { customer: 'Ravi', items: [{ name: 'shirts', quantity: 3, unit_price: 200 }], advance: 300 };
test('English demo creates a 600 rupee bill from a real transcript', () => {
  const result = interpret('Invoice for Ravi, 3 shirts at 200 each, advance 300', 'en', emptyDraft());
  assert.equal(result.kind, 'invoice');
  if (result.kind !== 'invoice') return;
  assert.equal(result.parsed.customer, 'Ravi');
  assert.deepEqual(totals(result.parsed), { total: 600, due: 300 });
});
test('advance replacement never adds the old advance', () => {
  const correction = interpret('Change advance to ₹200, not ₹300', 'en', order);
  assert.deepEqual(correction, { kind: 'advance', value: 200 });
  assert.deepEqual(totals({ ...order, advance: 200 }), { total: 600, due: 400 });
  assert.deepEqual(interpret('అడ్వాన్స్ ౨౦౦, ౩౦౦ కాదు', 'te', order), { kind: 'advance', value: 200 });
});
test('additive intent and zero are explicit; mismatched or ambiguous numbers are rejected', () => {
  assert.deepEqual(interpret('Add another 50 to the advance', 'en', order), { kind: 'advance', value: 350 });
  assert.deepEqual(interpret('Set advance to 0', 'en', order), { kind: 'advance', value: 0 });
  assert.equal(interpret('Change advance to 100 or 200', 'en', order).kind, 'clarify');
  assert.equal(interpret('Change advance from 350 to 200', 'en', order).kind, 'clarify');
  assert.equal(interpret('Add another 50', 'en', order).kind, 'clarify');
  assert.equal(interpret('Set advance to 100', 'en', emptyDraft()).kind, 'clarify');
});
test('saved invoice balance is exact-match and based only on persisted amounts', () => {
  const ravi = makeRecord({ ...order, advance: 200 }, '1', '2026-11-30T00:00:00Z');
  const paid = makeRecord({ ...order, advance: 600 }, '2', '2026-11-30T00:00:00Z');
  const other = makeRecord({ ...order, customer: 'Ravi Kumar', advance: 0 }, '3', '2026-11-30T00:00:00Z');
  const data = new Map<string, string>();
  const store = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
  persistInvoices(store, [ravi, paid, other]);
  assert.deepEqual(balanceFor(readInvoices(store), '  RAVI '), { count: 2, unpaid: 1, due: 400 });
  assert.deepEqual(interpret('Balance for Ravi?', 'en', order), { kind: 'balance', customer: 'Ravi' });
  assert.deepEqual(interpret('రవి బాకీ ఎంత?', 'te', order), { kind: 'balance', customer: 'రవి' });
  assert.ok(validate({ ...order, advance: 601 }));
});

test('Telugu order and correction retain the customer and item totals', () => {
  const result = interpret('రవి కి మూడు షర్ట్లు ఒక్కొక్కటి 200 రూపాయలు అడ్వాన్స్ 300', 'te', emptyDraft());
  assert.equal(result.kind, 'invoice');
  if (result.kind !== 'invoice') return;
  assert.equal(result.parsed.customer, 'రవి');
  assert.deepEqual(totals(result.parsed), { total: 600, due: 300 });
  assert.deepEqual(interpret('అడ్వాన్స్ 200, 300 కాదు', 'te', result.parsed), { kind: 'advance', value: 200 });
  assert.equal(interpret('Not 200 advance', 'en', result.parsed).kind, 'clarify');
  assert.equal(interpret('Change advance to -200', 'en', result.parsed).kind, 'clarify');
  assert.deepEqual(interpret('Change advance to two hundred', 'en', result.parsed), { kind: 'advance', value: 200 });
});

test('mixed-language lookup matches exact saved names, and readback uses its ledger amount', () => {
  for (const [phrase, lang, customer] of [
    ['రవికి ఇంకా ఎంత due ఉంది?', 'te', 'రవి'],
    ['Ravi ki inka entha due undi?', 'te', 'Ravi'],
    ['Ravi ka balance kitna hai?', 'hi', 'Ravi'],
    ['रवि का due कितना है?', 'hi', 'रवि'],
  ] as const) assert.deepEqual(interpret(phrase, lang, order), {kind: 'balance', customer});
  const record = makeRecord({ ...order, advance: 200 }, 'abc', '2026-11-30T00:00:00Z');
  assert.equal(balanceFor([record], 'Raji').count, 0);
  assert.match(spokenBalance('te', 'రవి', 400, 1), /400 రూపాయలు/);
  assert.match(spokenBalance('hi', 'रवि', 400, 1), /400 रुपये/);
  assert.match(spokenBalance('en', 'Ravi', 400, 1), /400 rupees/);
});
