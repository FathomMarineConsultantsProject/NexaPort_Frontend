import {extractedDetailsForSave} from './quotationDocumentDetails.js';
import {activeWarnings} from './quotationReviewState.js';

const lineFields=['sourceOrder','supplierLineNumber','clientItemNumber','description','impaCode',
 'makerReference','quantity','uom','currency','unitPrice','statedLineTotal','lineDiscount','leadTime',
 'availability','sourcePage','sourceSheet','sourceEvidence','reviewStatus','isAlternative'];

export function structuredQuotationPayload(draft,{requestKey,supplierName,directoryContactId,rfqId,finalize,expectedRevisionId}){
 const reviewProtocol = draft.reviewProtocolVersion===2;
 return {
  requestKey,
  supplierName:supplierName.trim(),
  directoryContactId:directoryContactId||null,
  rfqId:rfqId||null,
  ...(draft.sourceKind?{sourceKind:draft.sourceKind}:{filename:draft.filename,mimeType:draft.mimeType,byteSize:draft.byteSize,sha256:draft.sha256}),
  ...(expectedRevisionId?{expectedRevisionId}:{}),
  supplierQuotationReference:draft.supplierQuotationReference||null,
  ...(draft.rfqReference?{sourceRfqReference:draft.rfqReference}:{}),
  quotationDate:draft.quotationDate||null,
  expiryDate:draft.expiryDate||null,
  defaultCurrency:draft.defaultCurrency||null,
  statedTotals:draft.statedTotals||{},
  charges:draft.charges||[],
  commercialTerms:draft.commercialTerms||null,
  ...(reviewProtocol?{dateReview:draft.dateReview||null,resolvedWarnings:(draft.resolvedWarnings||[])
    .map(({code,sourceOrder,message,action,reason})=>({code,sourceOrder,...(message?{message}:{}),...(action?{action}:{}),...(reason?{reason}:{})}))}:{}),
  ...(draft.supportsExtractedDetails?{extractedDetails:extractedDetailsForSave(draft)}:{}),
  layoutFingerprint:draft.layoutFingerprint||null,
  layoutMapping:draft.layoutMapping||null,
  parserVersion:draft.parserVersion||'browser-quotation-v1',
  extractionMethod:draft.extractionMethod||'browser',
  lines:draft.lines.map(row=>({
   ...Object.fromEntries(lineFields.filter(field=>row[field]!==undefined).map(field=>[field,row[field]])),
   sourceCells:row.sourceCells||[],
   ...(reviewProtocol&&typeof row.reviewConfirmed==='boolean'?{reviewConfirmed:row.reviewConfirmed}:{}),
  })),
  warnings:activeWarnings(draft,supplierName),
  finalize,
 };
}
