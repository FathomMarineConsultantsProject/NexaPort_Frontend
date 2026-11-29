import {normalizeLocalQuotation} from './localQuotationExtraction.js';
import {mergeQuotationReview} from './mergeQuotationReview.js';
import {activeWarnings,financialIssues,rowValidationErrors} from './quotationReviewState.js';

const canonical = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const quoteFields = ['description','quantity','uom','unitPrice','statedLineTotal','lineDiscount','makerReference','impaCode','currency'];
const requestFields = ['description','quantity','uom','makerReference','impaCode','notes'];
const populated = value => value !== null && value !== undefined && value !== '';

function sameProduct(a,b){
 const description = canonical(a.description);
 const reference = canonical(a.makerReference);
 return Boolean(description && description===canonical(b.description) || reference && reference===canonical(b.makerReference));
}

function mergeRows(existing, incoming, key, fields, locked, newRow){
 const updates = [...existing];
 const used = new Set();
 const sourceIds = new Set();
 for(const row of incoming){
  const id = canonical(row[key]);
  const source = row.sourceEvidence;
  if(!source || sourceIds.has(source)) continue;
  sourceIds.add(source);
  // Repeated products are valid when distinct printed IDs differentiate them.
  const matches = existing.flatMap((old,index) =>
   (id && canonical(old[key]) ? canonical(old[key])===id : sameProduct(old,row)) ? [index] : []);
  if(matches.length>1) continue;
  if(matches.length===1){
   const index = matches[0];
   const old = updates[index];
   if(used.has(index)||locked(old)||!sameProduct(old,row))continue;
   used.add(index);
   const additions = Object.fromEntries(fields.filter(field=>!populated(old[field])&&populated(row[field]))
    .map(field=>[field,row[field]]));
   if(Object.keys(additions).length){
    updates[index]={...old,...additions,sourceEvidence:[old.sourceEvidence,source].filter(Boolean).join(' | ').slice(0,600)};
   }
   continue;
  }
  if(id && updates.slice(existing.length).some(old=>canonical(old[key])===id))continue;
  if(!id && existing.some(old=>sameProduct(old,row)))continue;
  updates.push(newRow(row,updates));
 }
 return updates;
}

export function quotationNeedsPaste(draft){
 if(!draft?.lines?.length)return true;
 const rowIncomplete=draft.lines.some(row=>rowValidationErrors(row,draft.defaultCurrency).some(message=>message!=='Unit is missing'));
 return rowIncomplete||financialIssues(draft).length>0||activeWarnings(draft).some(warning=>
  ['NO_QUOTATION_LINES','TABLE_HEADER_MISSING','OCR_REQUIRED','MISSING_FIELD','MISSING_TOTAL','REQUIRED_FIELDS_MISSING'].includes(warning.code));
}

export function mergePastedQuotation(baseline, response){
 const candidate=normalizeLocalQuotation(response);
 const fields=mergeQuotationReview({...baseline,lines:[]},{...candidate,lines:[]});
 const lines=mergeRows(baseline.lines,candidate.lines,'supplierLineNumber',quoteFields,
  row=>row.reviewConfirmed===true||row.reviewStatus==='corrected',
  (row,previous)=>({...row,sourceOrder:Math.max(0,...previous.map(r=>r.sourceOrder))+1,sourcePage:null,
   reviewConfirmed:false,reviewStatus:'needs_review'}));
 const warnings=lines.length?baseline.warnings.filter(w=>w.code!=='NO_QUOTATION_LINES'):baseline.warnings;
 return {...fields,lines,warnings,supportsExtractedDetails:baseline.supportsExtractedDetails||candidate.supportsExtractedDetails};
}

export function requisitionNeedsPaste(pending){
 return !pending?.items?.length||pending.items.some(item=>!item.description||!item.quantity)
  ||pending.warnings?.some(w=>['NO_ITEMS_EXTRACTED','MISSING_ITEM_NUMBER','REPEATED_ITEM_NUMBER','OCR_REVIEW','OCR_REQUIRED','SOURCE_ROW_INCOMPLETE'].includes(w.code));
}

export function mergePastedRequisition(baseline,response){
 const details={...baseline.details};
 const fields={clientReference:response.rfqReference?'rfqReference':'requisitionReference',clientCompany:'buyerName',
  documentDate:'quotationDate',requiredDeliveryDate:'deliveryDate',vesselName:'vesselName',imoNumber:'imoNumber',
  deliveryInstructions:'commercialTerms'};
 for(const [key,field] of Object.entries(fields)){
  if(!populated(details[key])&&populated(response[field])&&response.metadataEvidence?.[field]){
   details[key]=response[field];
  }
 }
 const recovered=(response.lines||[]).filter(row=>row.description&&/^\d+(?:\.\d{1,3})?$/.test(row.quantity||'')).map(row=>({
  clientItemNumber:row.supplierLineId||null,description:row.description,quantity:row.quantity,uom:row.unit,
  makerReference:row.supplierPartNumber,impaCode:row.impaCode,notes:row.notes,sourceEvidence:row.sourceEvidence,
 }));
 const items=mergeRows(baseline.items,recovered,'clientItemNumber',requestFields,
  row=>row.reviewStatus==='verified'||row.reviewStatus==='corrected',
  (row,previous)=>({...row,id:crypto.randomUUID(),sourceOrder:Math.max(0,...previous.map(r=>r.sourceOrder))+1,
   displayPosition:previous.length+1,sourcePage:null,sourceRegion:{},sourceMethod:'text',reviewStatus:'needs_review'}));
 const warnings=items.length?baseline.warnings.filter(w=>w.code!=='NO_ITEMS_EXTRACTED'):baseline.warnings;
 return {...baseline,items,details,warnings};
}
