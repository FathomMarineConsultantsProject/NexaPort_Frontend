// Buyer edits to a received quotation draft. Row identity is sourceOrder, which never renumbers.

const templateCell = /Supplier Quotation![A-N](\d+)\b/;
const namedItem = /(?:^|: )Item ([\w.-]+)(?= has\b|:)/;

// Older saved drafts hold warnings that name a row only in their text.
export function bindWarnings(draft) {
  const known = [...(draft.lines || []), ...(draft.deletedRows || []).map(entry => entry.row)];
  let changed = false;
  const warnings = (draft.warnings || []).map(warning => {
    if (warning.sourceOrder != null) return warning;
    const message = warning.message || '';
    const cell = templateCell.exec(message);
    const name = namedItem.exec(message)?.[1];
    const matches = cell && Number(cell[1]) >= 10 ? known.filter(row => row.sourceOrder === Number(cell[1]) - 9) :
      name ? known.filter(row => String(row.supplierLineNumber || row.sourceOrder) === name) : [];
    if (matches.length !== 1) return warning;
    changed = true;
    return {...warning, sourceOrder: matches[0].sourceOrder};
  });
  return changed ? {...draft, warnings} : draft;
}

export function deleteQuotationRow(draft, sourceOrder) {
  const bound = bindWarnings(draft);
  const index = bound.lines.findIndex(row => row.sourceOrder === sourceOrder);
  if (index < 0) return draft;
  const owned = list => (list || []).filter(entry => entry.sourceOrder === sourceOrder);
  const others = list => (list || []).filter(entry => entry.sourceOrder !== sourceOrder);
  return {...bound,
    lines: bound.lines.filter(row => row.sourceOrder !== sourceOrder),
    warnings: others(bound.warnings),
    resolvedWarnings: others(bound.resolvedWarnings),
    deletedRows: [...(bound.deletedRows || []), {row: bound.lines[index], index,
      warnings: owned(bound.warnings), resolvedWarnings: owned(bound.resolvedWarnings)}],
  };
}

export function restoreQuotationRow(draft) {
  const entry = draft.deletedRows?.at(-1);
  if (!entry) return draft;
  const lines = [...draft.lines];
  lines.splice(Math.min(entry.index, lines.length), 0, entry.row);
  return {...draft, lines, warnings: [...(draft.warnings || []), ...entry.warnings],
    resolvedWarnings: [...(draft.resolvedWarnings || []), ...entry.resolvedWarnings],
    deletedRows: draft.deletedRows.slice(0, -1)};
}

// Choosing the document currency fills blank and inherited values; a different explicit currency stays.
export function setDocumentCurrency(draft, code) {
  const previous = draft.defaultCurrency || '';
  const inherits = value => !value || previous && value === previous;
  const statedTotals = {...draft.statedTotals};
  if (previous && previous !== code && Object.hasOwn(statedTotals, previous) && code && !statedTotals[code]) {
    statedTotals[code] = statedTotals[previous];
    delete statedTotals[previous];
  }
  if (code && !Object.keys(statedTotals).length && draft.printedTotals?.total) statedTotals[code] = draft.printedTotals.total;
  return {...draft, defaultCurrency: code, statedTotals,
    lines: draft.lines.map(row => inherits(row.currency) && (row.currency || '') !== code ?
      {...row, currency: code || null, ...(previous ? {reviewStatus: 'corrected', reviewConfirmed: false} : {})} : row),
    charges: (draft.charges || []).map(charge => inherits(charge.currency) ? {...charge, currency: code || null} : charge),
  };
}

export function acknowledgeDifference(draft, difference) {
  return {...draft, resolvedWarnings: [...(draft.resolvedWarnings || []),
    {code: difference.code, sourceOrder: difference.sourceOrder, message: difference.accept, action: 'acknowledged'}]};
}

// The first value the server would reject, named by the field the buyer can fix.
export function invalidDraftValue(draft) {
  const amount = value => value == null || value === '' || /^\d+(?:\.\d{1,4})?$/.test(value);
  if (!draft.lines.length) return {label: null, message: 'Add at least one product before saving.'};
  for (const row of draft.lines) {
    const name = 'Line ' + (row.supplierLineNumber || row.sourceOrder);
    if (row.quantity && !(/^\d+(?:\.\d{1,3})?$/.test(row.quantity) && (Number(row.quantity) > 0 || row.quoteStatus === 'No Bid' || row.quoteStatus === 'Unquoted')))
      return {label: 'Quantity ' + row.sourceOrder, message: name + ': quantity must be a positive number with up to three decimal places, or blank.'};
    for (const [key, label] of [['unitPrice', 'Unit price'], ['statedLineTotal', 'Stated total'], ['lineDiscount', 'Line discount']])
      if (!amount(row[key])) return {label: label + ' ' + row.sourceOrder, message: name + ': ' + label.toLowerCase() + ' must be a number without currency symbols or commas, or blank.'};
  }
  for (const [index, charge] of (draft.charges || []).entries())
    if (!amount(charge.amount)) return {label: 'Charge amount ' + (index + 1), message: 'Charge ' + (index + 1) + ': amount must be a number, or blank.'};
  for (const [currency, value] of Object.entries(draft.statedTotals || {}))
    if (!amount(value)) return {label: 'Stated total ' + currency, message: 'Stated total ' + currency + ' must be a number, or blank.'};
  return null;
}
