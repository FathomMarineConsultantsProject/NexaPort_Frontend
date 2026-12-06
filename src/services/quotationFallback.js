import {financialIssues,nonOfferStatus} from './quotationReviewState.js';

const saveable = new Set(['pdf','xlsx','csv','docx','eml']);
const unread = /^(?:TABLE_HEADER_MISSING|REQUIRED_FIELDS_MISSING|NO_QUOTATION_LINES|OCR_|AI_EVIDENCE_TOO_LARGE|AI_NO_SHAREABLE_TEXT)/;
const extension = name => /\.([a-z0-9]+)$/i.exec(name || '')?.[1].toLowerCase() || '';

// Say what happened in the operator's words, whatever the transport called it.
export function conversionFailure(error) {
  const status = error?.response?.status, message = error?.response?.data?.message || error?.message || '';
  if (error?.code === 'ECONNABORTED' || status === 504 || /time(?:d)?\s*out/i.test(message))
    return 'The conversion took too long and was stopped.';
  if (status === 413) return 'The file is too large for the conversion service.';
  if (!status && /network|failed to fetch/i.test(message)) return 'Nexaport could not reach the conversion service.';
  if (!status || status < 500) return message || 'The file could not be converted.';
  return 'The conversion service returned an error or an incomplete response.';
}

// A usage limit is not a verdict on the file, so say when to try again.
export const rateLimitNotice = result =>
  (result?.warnings || []).find(warning => warning.code === 'AI_RATE_LIMITED')?.message || '';

// Why this file still needs help, or null when the products on screen are complete and add up.
export function fallbackState({sourceName, failure, draft}) {
  if (!sourceName) return null;
  const mine = draft?.filename === sourceName;
  if (failure) {
    const reasons = [failure];
    if (draft && !mine && draft.lines.length) reasons.push(`The products on screen are not from ${sourceName}.`);
    return {failed: true, title: `${sourceName} was not converted`, reasons};
  }
  if (!mine || draft.extractionMethod === 'nexaport-workbook-v1') return null;
  const reasons = [];
  if (!saveable.has(extension(sourceName)))
    reasons.push(`Nexaport can read .${extension(sourceName)} files but cannot save one as a quotation source. The completed import template can be saved.`);
  if (!draft.lines.length) return {failed: true, title: `No products were found in ${sourceName}`,
    reasons: ['Nexaport could not identify the product table in this file.', ...reasons]};
  const priced = draft.lines.filter(row => !nonOfferStatus(row.quoteStatus));
  const gaps = priced.filter(row => !row.description?.trim() || !row.quantity || !row.unitPrice).length;
  if (gaps) reasons.push(`${gaps} product${gaps === 1 ? ' is' : 's are'} missing a description, quantity or unit price.`);
  if (priced.some(row => !/^[A-Z]{3}$/.test(row.currency || draft.defaultCurrency || '')))
    reasons.push('The currency could not be confirmed. Choose it under Default currency if the quotation shows it.');
  const pagesUnread = (draft.warnings || []).filter(warning => warning.code === 'OCR_PAGE_UNREAD').length;
  if (pagesUnread) reasons.push(`${pagesUnread} page${pagesUnread === 1 ? ' was' : 's were'} not read, so products may be missing. This quotation cannot be finalized until the missing products are added from the completed template.`);
  else if ((draft.warnings || []).some(warning => unread.test(warning.code || ''))) reasons.push('Part of the document could not be read.');
  const amounts = financialIssues(draft).filter(issue => !/currency/i.test(issue));
  if (amounts.length) reasons.push(`The amounts need checking: ${amounts.slice(0, 2).join('; ')}${amounts.length > 2 ? ` and ${amounts.length - 2} more` : ''}`);
  if ((draft.warnings || []).some(warning => warning.code === 'MISSING_TOTAL')) reasons.push('No printed grand total was found.');
  return reasons.length ? {failed: false, attention: pagesUnread > 0, title: 'Some of this conversion is uncertain', reasons} : null;
}

// An upload offered as the completed template must be one; anything else keeps the screen as it is.
export function completedTemplateProblem(result, filename) {
  if (result?.extractionMethod !== 'nexaport-workbook-v1')
    return `${filename} is not a completed Nexaport import template. Upload the .xlsx file the external tool returned.`;
  if (!result.lines?.length) return `${filename} has no products. Check that the external tool filled in the template.`;
  return '';
}

// A reading that failed outright can still be recovered by AI analysis. Rejected files, refused
// requests and timeouts would only fail the same way again.
export const worthAnalysing = (error,type) => type !== 'eml' && [422,502].includes(error?.response?.status) &&
  !['INVALID_NEXAPORT_WORKBOOK','EXTRACTOR_NOT_CONFIGURED'].includes(error.response.data?.code);

// An empty reading has nothing to merge with, so the analysed quotation replaces it for the same file.
export function analysedDraft(baseline,candidate) {
  const draft = {...baseline,...candidate};
  for (const key of ['quoteId','filename','mimeType','byteSize','sha256']) draft[key] = baseline[key];
  for (const key of ['quotationDate','expiryDate','supplierQuotationReference','commercialTerms','defaultCurrency'])
    draft[key] = candidate[key] || baseline[key] || '';
  draft.documentSupplierName = candidate.supplierName || null;
  draft.supplierName = baseline.supplierName?.trim() || candidate.supplierName || '';
  return draft;
}

// The converter offers the same kit when a supplier quotation was not converted, or still has gaps.
export function conversionHelp(record,target) {
  if (!record?.supportsQuotationRecovery || !record.filename || record.filename === 'Pasted email' || !record.turns?.length) return null;
  const draft = record.draft;
  if (!draft) return target === 'quotation' ? {failed: true, title: `${record.filename} was not converted`,
    reasons: [record.turns.at(-1).reply]} : null;
  if (draft.target !== 'quotation' || draft.extractionMethod === 'nexaport-workbook-v1') return null;
  const reasons = [];
  if (draft.aiPending) reasons.push('AI analysis was not completed.');
  if (!draft.lines.length) reasons.push('No products are in the draft yet.');
  if (draft.blockers?.length) reasons.push(`${draft.blockers.length} field${draft.blockers.length === 1 ? ' needs' : 's need'} correcting before the quotation can be used.`);
  return reasons.length ? {failed: false, title: 'Some of this conversion is uncertain', reasons} : null;
}

export const hasBuyerEdits = draft => Boolean(draft?.lines?.some(row => row.reviewStatus === 'corrected' || row.sourceEvidence === 'Manual quotation product'));
