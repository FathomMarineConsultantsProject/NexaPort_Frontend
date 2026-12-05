// Decide what a printed summary label means before its amount is used: "TOTAL EX GST"
// contains a tax word but names the total excluding tax. Keep in step with
// quotation_python/summary_labels.py.
const TAX = String.raw`(?:gst|vat|tax(?:es)?)`;
const TAXES = String.raw`${TAX}(?:\s*/\s*${TAX})?`;
const EXCLUDING = String.raw`(?:ex|exc|excl|excluding|exclusive|before|without|net\s+of|pre)(?![a-z])`;
const INCLUDING = String.raw`(?:inc|incl|including|inclusive|includes?|with)(?![a-z])`;
const excludesTax = new RegExp(String.raw`(?<![a-z])${EXCLUDING}\.?[\s-]*(?:of\s+)?${TAXES}(?![a-z])|(?<![a-z])${TAX}[\s-]*${EXCLUDING}`, 'i');
const includesTax = new RegExp(String.raw`(?<![a-z])${INCLUDING}\.?[\s-]*(?:of\s+)?${TAXES}(?![a-z])|(?<![a-z])${TAX}[\s-]*${INCLUDING}`, 'i');
const registration = new RegExp(String.raw`\b${TAX}\s*(?:no\b|number|id\b|reg|invoice|code)`);
const exempt = new RegExp(String.raw`\b${TAX}[\s-]*(?:free|exempt)`);
const includedTax = new RegExp(String.raw`^(?:this\s+)?(?:(?:total|price|amount)\s+)?includes\s+(?:${TAX})\b`);
const taxLabel = new RegExp(String.raw`^(?:(?:add|plus|total)\s+)?${TAXES}\.?(?:\s+(?:total|amount|value|payable))?` +
  String.raw`(?:\s*(?:@|at)?\s*\d+(?:[.,]\d+)?\s*%)?(?:\s+(?:total|amount))?$`);
const taxWord = new RegExp(String.raw`\b${TAX}\b`);

export function classifySummaryLabel(label) {
  const text = String(label ?? '').toLowerCase().replace(/[()[\]:=$€£¥*|]/g, ' ')
    .replace(/\b(?:aud|usd|eur|jpy|gbp|nzd|sgd|cad|hkd|chf|cny|inr|aed)\b/g, ' ')
    .replace(/\s+/g, ' ').replace(/^[ .-]+|[ .-]+$/g, '');
  if (!text || registration.test(text) || exempt.test(text)) return null;
  if (includedTax.test(text)) return 'included_tax';
  const excluding = excludesTax.exec(text), including = includesTax.exec(text);
  if (excluding && including) return null;
  const namesAmount = /total|amount|value|\bdue\b|price/.test(text);
  if (excluding) return namesAmount || text === excluding[0].replace(/^[ .]+|[ .]+$/g, '') ? 'subtotal' : null;
  if (including) return namesAmount ? 'total' : null;
  if (/sub\s*-?\s*total|untaxed|taxable|parts\s+total/.test(text)) return 'subtotal';
  if (taxLabel.test(text)) return 'tax';
  if (taxWord.test(text) || /\btotal\s+(?:qty|quantity|items|weight)\b/.test(text)) return null;
  return /\btotal\b|\bamount\s+due\b|\bbalance\s+due\b/.test(text) ? 'total' : null;
}

// A label stating a tax basis must never be read as a tax charge.
export const statesTaxBasis = label => excludesTax.test(String(label ?? '')) || includesTax.test(String(label ?? ''));

// A charge whose own label names a total is that total. It is never added as a charge.
export function separateTotals(charges = [], totals = {}) {
  const kept = [], found = {...totals};
  for (const charge of charges) {
    const meaning = classifySummaryLabel(charge.label);
    if (meaning !== 'subtotal' && meaning !== 'total') kept.push(charge);
    else if (found[meaning] == null && charge.amount != null) found[meaning] = String(charge.amount);
  }
  return {charges: kept, totals: found};
}
