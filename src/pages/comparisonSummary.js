// Plain-language figures for Analyze & Compare: one aligned summary per supplier, which charges are known,
// and a recommendation that is only made when it can be explained and verified.
// Amounts are handled in cents so that totals add up exactly.

const toCents = value => {
  const number = Number(value);
  return value === null || value === undefined || value === '' || !Number.isFinite(number) ? null : Math.round(number * 100);
};
const sum = values => values.reduce((total, value) => total + (value || 0), 0);

export const formatCents = (currency, cents) => cents === null || cents === undefined ? '—'
  : `${currency} ${(cents / 100).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
export const formatMoney = (currency, value) => formatCents(currency, toCents(value));
export const formatUnitPrice = (currency, value) => {
  const number = Number(value);
  return !Number.isFinite(number) || value === '' || value === null ? '—'
    : `${currency} ${number.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 4})}`;
};
const quantityText = value => String(value ?? '').replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1');
export const chargeName = kind => ({discount: 'Discount', freight: 'Freight', tax: 'GST / tax', delivery: 'Delivery',
  handling: 'Handling', other: 'Other charge'})[kind] || 'Other charge';

const convert = (amount, from, target, rates) => {
  const cents = toCents(amount);
  if (cents === null || !from) return null;
  if (from === target) return cents;
  const rate = rates.find(row => row.base === from && !row.blocked && Number(row.rate) > 0);
  return rate ? Math.round(cents * Number(rate.rate)) : null;
};

const covers = (offer, allocation) => Number(offer.quantity) >= Number(allocation.requiredQuantity);

// What an offer shows for its line: quantities, unit price and the line total with how it was worked out.
export function offerFigures(offer, allocation, currency) {
  const needed = Number(allocation.requiredQuantity), offered = Number(offer.quantity);
  const bought = Math.min(Number.isFinite(needed) ? needed : offered, offered);
  const total = toCents(offer.convertedCost);
  const sameCurrency = offer.originalCurrency === currency;
  const price = toCents(offer.originalUnitPrice);
  const exact = sameCurrency && total !== null && price !== null && Math.abs(Math.round(Number(offer.originalUnitPrice) * bought * 100) - total) <= 1;
  return {
    offeredText: `${quantityText(offer.quantity)} ${offer.uom || ''}`.trim(),
    short: Number.isFinite(needed) && offered < needed ? needed - offered : 0,
    unitPrice: formatUnitPrice(offer.originalCurrency, offer.originalUnitPrice),
    lineTotal: total === null ? null : formatCents(currency, total),
    basis: total === null ? null : exact ? `${quantityText(bought)} × ${formatUnitPrice(offer.originalCurrency, offer.originalUnitPrice)}`
      : sameCurrency ? 'As quoted for the requested quantity (includes any line discount)'
        : `Converted to ${currency} for ${quantityText(bought)}`,
  };
}

// One supplier's column: what it covers, what it leaves out, and its charges.
// A supplier's charges are known only for its whole offer. Bought in part, tax and discount are not applied.
export function supplierColumn({quote, lines = [], allocations, currency, rates = [], chosen = null, itemName = id => id}) {
  const picks = [], missing = [];
  for (const allocation of allocations) {
    const mine = (allocation.offers || []).filter(offer => offer.quoteId === quote.quote_id);
    const usable = mine.filter(offer => offer.eligible && covers(offer, allocation));
    const wanted = chosen ? usable.find(offer => chosen.has(offer.lineId)) : null;
    const pick = wanted || [...usable].sort((a, b) => Number(a.alternative) - Number(b.alternative)
      || (toCents(a.convertedCost) ?? Infinity) - (toCents(b.convertedCost) ?? Infinity))[0];
    if (chosen && !wanted) continue; // an item bought from another supplier is not missing from this part order
    if (pick) { picks.push({offer: pick, allocation}); continue; }
    const short = mine.find(offer => offer.eligible && !covers(offer, allocation));
    const stated = mine.find(offer => offer.state && offer.state !== 'ready');
    missing.push({itemId: allocation.itemId, reason: short
      ? `Only ${quantityText(short.quantity)} of ${quantityText(allocation.requiredQuantity)} ${short.uom || ''} offered`.trim()
      : stated?.message || 'Not quoted'});
  }
  const goods = sum(picks.map(({offer}) => toCents(offer.convertedCost)));
  const priced = lines.filter(line => line.quote_id === quote.quote_id && Number(line.unit_price) > 0);
  const wholeOffer = priced.length > 0 && priced.every(line => picks.some(({offer, allocation}) =>
    offer.lineId === line.id && Number(line.quantity) <= Number(allocation.requiredQuantity)));
  const charges = (quote.charges_json || []).map(charge => ({kind: charge.kind, name: chargeName(charge.kind),
    cents: convert(charge.amount, charge.currency, currency, rates), known: Boolean(charge.amount && charge.currency)}));
  const byKind = kind => charges.filter(charge => charge.kind === kind);
  const known = kind => byKind(kind).filter(charge => charge.known && charge.cents !== null);
  const discount = sum(known('discount').map(charge => charge.cents));
  const freight = sum(['freight', 'delivery', 'handling', 'other'].flatMap(kind => known(kind)).map(charge => charge.cents));
  const tax = sum(known('tax').map(charge => charge.cents));
  const unknown = charges.filter(charge => !charge.known || charge.cents === null);
  const complete = missing.length === 0 && picks.length > 0;
  const printedValue = quote.printed_totals?.[currency];
  const printed = printedValue === undefined || printedValue === null || printedValue === '' ? null : toCents(printedValue);
  let total = null, basis = '', held = [];
  if (complete && wholeOffer && !unknown.length) { total = goods - discount + freight + tax; basis = 'whole offer'; }
  else if (complete) {
    total = goods + freight;
    basis = 'estimate';
    held = [...(discount ? [`discount ${formatCents(currency, discount)}`] : []), ...(tax ? [`GST / tax ${formatCents(currency, tax)}`] : [])];
  }
  return {
    quoteId: quote.quote_id, supplier: quote.supplier_name, complete, missing: missing.map(row => ({...row, name: itemName(row.itemId)})),
    picks, goods: picks.length ? goods : null, discount, freight, tax, unknown, wholeOffer, total, basis, held, printed,
    unknownText: unknown.map(charge => `${charge.name.toLowerCase()} amount missing`),
    printedDiffers: basis === 'whole offer' && printed !== null && Math.abs(printed - total) > 1,
    verified: complete && wholeOffer && !unknown.length,
  };
}

// The recommendation is a complete supplier whose charges are known, only when no cheaper complete supplier is unconfirmed.
export function recommendation(columns, currency, available = () => true) {
  const complete = columns.filter(column => column.complete && column.total !== null);
  const verified = complete.filter(column => column.verified && available(column)).sort((a, b) => a.total - b.total);
  const incomplete = columns.filter(column => !column.complete);
  const lowerCase = text => text.charAt(0).toLowerCase() + text.slice(1);
  const notes = incomplete.map(column => `${column.supplier} is incomplete: ${column.missing.map(row => `${row.name} (${lowerCase(row.reason)})`).join('; ')}.`);
  const best = verified[0];
  // A complete supplier whose total rests on unconfirmed charges may be cheaper, so the lowest confirmed total is not proven cheapest.
  const unverifiedLower = complete.filter(column => !verified.includes(column) && (!best || column.total < best.total));
  if (best && !unverifiedLower.length) {
    const next = verified[1];
    return {kind: 'supplier', quoteId: best.quoteId, supplier: best.supplier, total: best.total,
      reason: (verified.length === 1 ? 'The only supplier that quotes every item at the required quantity.' : `Lowest total of the ${verified.length} suppliers that quote every item at the required quantity.`)
        + ' The total includes all quoted discount, freight and GST.' + (next ? ` ${formatCents(currency, next.total - best.total)} below ${next.supplier}.` : ''),
      notes};
  }
  if (complete.length) return {kind: 'unconfirmed', best: best && {quoteId: best.quoteId, supplier: best.supplier, total: best.total},
    blockers: unverifiedLower.length && best
      ? unverifiedLower.map(column => `${column.supplier} covers every item and may cost less (${formatCents(currency, column.total)} before charges still to confirm), so no supplier can be called cheapest yet. Its tax, discount or freight needs confirming.`)
      : complete.map(column => `${column.supplier} covers every item, but its charges need confirming before it can be called cheapest.`),
    notes};
  return {kind: 'none', blockers: ['No supplier quotes every item at the required quantity. Choose items from more than one supplier, or ask a supplier for the missing items.'], notes};
}

// The cost of a selection that mixes suppliers. Only charges whose rules are known are added.
export function selectionSummary(columns, currency) {
  const goods = sum(columns.map(column => column.goods));
  const freight = sum(columns.map(column => column.freight));
  const wholeExtras = sum(columns.filter(column => column.verified).map(column => column.tax - column.discount));
  const held = columns.flatMap(column => column.verified ? [] : [
    ...(column.wholeOffer && column.unknown.length ? [] : column.held.map(text => `${column.supplier}: ${text}`)),
    ...column.unknownText.map(text => `${column.supplier}: ${text}`)]);
  const assumed = columns.filter(column => !column.verified && !column.unknown.length && column.freight)
    .map(column => `${column.supplier}: freight ${formatCents(currency, column.freight)}`);
  return {goods, total: goods + freight + wholeExtras, confirmed: columns.length > 0 && columns.every(column => column.verified), held, assumed};
}

const itemLabel = (workspace, id) => {
  const item = workspace.items.find(row => row.id === id);
  const name = String(item?.description || '').split(/[,;(]/)[0].trim() || item?.description || '';
  return [item?.clientItemNumber && `Item ${item.clientItemNumber}`, name].filter(Boolean).join(' · ');
};

// A column for every supplier in the workspace, optionally limited to the offers in a selection.
export function columnsFor({workspace, preview, currency, rates = [], chosen = null, onlyChosen = false}) {
  const quotes = onlyChosen && chosen
    ? workspace.quotes.filter(quote => preview.allocations.some(row => (row.offers || []).some(offer => offer.quoteId === quote.quote_id && chosen.has(offer.lineId))))
    : workspace.quotes;
  return quotes.map(quote => supplierColumn({quote, lines: workspace.lines, allocations: preview.allocations, currency, rates, chosen,
    itemName: id => itemLabel(workspace, id)}));
}
