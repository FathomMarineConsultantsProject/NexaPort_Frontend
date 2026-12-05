import {classifySummaryLabel} from './summaryLabels.js';
// Local editing of a converted draft. Saving sends the whole draft; nothing here calls a model.
export const lineKeys = ['item','quoteStatus','impaCode','makerReference','buyerReference','description','details','quantity','uom',
  'packBasis','acceptableAlternative','unitPrice','lineDiscount','lineTotal','currency','leadTime','notes'];
export const chargeKinds = ['freight','delivery','tax','handling','discount','other'];

const text = value => value ?? '';
const blank = value => value == null || String(value).trim() === '';

export function toModel(draft) {
  return {
    target: draft.target,
    fields: Object.fromEntries(Object.entries(draft.fields).map(([key,value]) => [key,text(value)])),
    requestDetails: {currency: text(draft.requestDetails?.currency), instructions: text(draft.requestDetails?.instructions),
      terms: text(draft.requestDetails?.terms)},
    commercialTerms: text(draft.commercialTerms),
    printedTotals: {subtotal: text(draft.printedTotals?.subtotal), total: text(draft.printedTotals?.total)},
    lines: draft.lines.map(line => ({...line, ...Object.fromEntries(lineKeys.map(key => [key,text(line[key])]))})),
    charges: (draft.charges || []).map(charge => ({...charge, label: text(charge.label), amount: text(charge.amount), currency: text(charge.currency)})),
    removed: (draft.deleted || []).map(entry => ({...entry})),
    acknowledged: [...(draft.acknowledged || [])],
  };
}

export function toPayload(model) {
  const clean = object => Object.fromEntries(Object.entries(object).map(([key,value]) => [key,blank(value) ? null : String(value).trim()]));
  return {
    fields: clean(model.fields),
    requestDetails: clean(model.requestDetails),
    commercialTerms: blank(model.commercialTerms) ? null : model.commercialTerms,
    printedTotals: clean(model.printedTotals),
    lines: model.lines.map(line => ({stableLineId: line.stableLineId, ...(line.mergedFrom?.length ? {mergedFrom: line.mergedFrom} : {}),
      ...clean(Object.fromEntries(lineKeys.map(key => [key,line[key]])))})),
    charges: model.charges.map(charge => ({id: charge.id, kind: charge.kind, ...(charge.fromLineId ? {fromLineId: charge.fromLineId} : {}),
      ...clean({label: charge.label, amount: charge.amount, currency: charge.currency})})),
    acknowledged: model.acknowledged,
  };
}

export const isDirty = (model,draft) => JSON.stringify(toPayload(model)) !== JSON.stringify(toPayload(toModel(draft)));

let sequence = 0;
const temporaryId = () => 'new-' + Date.now().toString(36) + '-' + (sequence += 1);

export function addLine(model) {
  const numbers = model.lines.map(line => Number(line.item)).filter(Number.isInteger);
  return {...model, lines: [...model.lines, {stableLineId: temporaryId(), added: true,
    ...Object.fromEntries(lineKeys.map(key => [key,''])), item: String(Math.max(model.lines.length,...numbers) + 1),
    ...(model.target === 'quotation' ? {quoteStatus: 'Quoted'} : {})}]};
}

const without = (model,id) => model.lines.filter(line => line.stableLineId !== id);

export function deleteLine(model,id,extra = {}) {
  const position = model.lines.findIndex(line => line.stableLineId === id);
  if (position < 0) return model;
  return {...model, lines: without(model,id), removed: [...model.removed, {line: model.lines[position], position, ...extra}]};
}

export function restoreLine(model,id) {
  const entry = model.removed.find(item => item.line.stableLineId === id);
  if (!entry) return model;
  let lines = [...model.lines];
  // Undo a combine or move completely so nothing is counted twice.
  if (entry.into) lines = lines.map(line => {
    if (line.stableLineId !== entry.into.id) return line;
    const reverted = {...line, mergedFrom: (line.mergedFrom || []).filter(other => other !== id)};
    for (const [key,{before,after}] of Object.entries(entry.into.changes)) if (reverted[key] === after) reverted[key] = before;
    return reverted;
  });
  lines.splice(Math.min(entry.position,lines.length),0,entry.line);
  return {...model, lines, charges: model.charges.filter(charge => charge.fromLineId !== id),
    removed: model.removed.filter(item => item !== entry)};
}

export function combineWithPrevious(model,id) {
  const index = model.lines.findIndex(line => line.stableLineId === id);
  if (index < 1) return model;
  const previous = model.lines[index-1], current = model.lines[index];
  const merged = {...previous, mergedFrom: [...(previous.mergedFrom || []), current.stableLineId, ...(current.mergedFrom || [])]};
  const changes = {};
  const set = (key,value) => {if (value !== merged[key]) {changes[key] = {before: merged[key], after: value}; merged[key] = value;}};
  for (const key of lineKeys) {
    if (key === 'item' || key === 'quoteStatus') continue;
    if (['description','details','notes'].includes(key))
      set(key,[previous[key],current[key]].filter(value => !blank(value)).join(key === 'description' ? ' ' : '\n'));
    else if (blank(previous[key]) && !blank(current[key])) set(key,current[key]);
  }
  if (previous.quoteStatus === 'Unquoted' && !blank(merged.unitPrice)) set('quoteStatus',current.quoteStatus || 'Quoted');
  const next = deleteLine({...model, lines: model.lines.map(line => line === previous ? merged : line)},current.stableLineId,
    {into: {id: previous.stableLineId, changes}, reason: 'Combined with item ' + (previous.item || index)});
  return next;
}

const units = value => /^\d+(\.\d{1,4})?$/.test(value || '') ? BigInt(value.split('.')[0]) * 10000n + BigInt((value.split('.')[1] || '').padEnd(4,'0')) : null;
const printed = value => {
  const fraction = String(value % 10000n).padStart(4,'0').replace(/0{1,2}$/,'');
  return value / 10000n + '.' + fraction;
};

export function calculatedTotal(line) {
  const quantity = units(line.quantity), price = units(line.unitPrice), discount = blank(line.lineDiscount) ? 0n : units(line.lineDiscount);
  if (quantity === null || price === null || discount === null) return null;
  const value = (quantity * price + 5000n) / 10000n - discount;
  return value < 0n ? null : printed(value);
}

const chargeKind = label => /freight|\bfrt\b|shipping|carriage|cartage/i.test(label) ? 'freight' : /deliver/i.test(label) ? 'delivery' :
  /\b(?:gst|vat|tax)\b/i.test(label) && !['subtotal','total'].includes(classifySummaryLabel(label)) ? 'tax' : /handling|pack/i.test(label) ? 'handling' : /discount/i.test(label) ? 'discount' : 'other';

export function moveToCharge(model,id) {
  const line = model.lines.find(item => item.stableLineId === id);
  if (!line) return model;
  const label = (line.description || 'Charge').slice(0,120);
  const next = deleteLine(model,id,{reason: 'Moved to order charges'});
  return {...next, charges: [...next.charges, {id: temporaryId(), kind: chargeKind(label), label, fromLineId: id,
    amount: line.lineTotal || calculatedTotal(line) || '', currency: line.currency || ''}]};
}

export const addCharge = model => ({...model, charges: [...model.charges, {id: temporaryId(), kind: 'freight', label: '', amount: '', currency: ''}]});

// Blank values inherit the document currency; ones matching the previous choice follow it. Others stay as printed.
export function setCurrency(model,code) {
  const quotation = model.target === 'quotation';
  const previous = quotation ? model.fields.currency : model.requestDetails.currency;
  const follow = entry => previous && entry.currency === previous ? {...entry, currency: code} : entry;
  return {...model,
    ...(quotation ? {fields: {...model.fields, currency: code}} : {requestDetails: {...model.requestDetails, currency: code}}),
    lines: model.lines.map(follow), charges: model.charges.map(follow)};
}

export const acknowledge = (model,key) => ({...model, acknowledged: [...new Set([...model.acknowledged,key])]});
