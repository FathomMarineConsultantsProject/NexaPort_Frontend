import {normalizeLocalQuotation} from './localQuotationExtraction.js';
import {mergeQuotationReview} from './mergeQuotationReview.js';
import {activeWarnings,financialIssues,rowValidationErrors} from './quotationReviewState.js';

const canonical = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const quoteFields = ['description','quantity','uom','unitPrice','statedLineTotal','lineDiscount','makerReference','impaCode','currency','leadTime'];
const requestFields = ['description','quantity','uom','makerReference','impaCode','notes'];
const populated = value => value !== null && value !== undefined && value !== '';

const sourceIdentity = row => row.sourceEvidence?.match(/\bPT[0-9a-f]{20}:T\d+\b/)?.[0];
const productTokens = value => canonical(value).normalize('NFKC').match(/[\p{L}\p{N}]+/gu) || [];
const productIdentity = row => [...new Set(productTokens([row.description, row.makerReference].filter(Boolean).join(' ')))].sort().join(' ');

const explicitReplacement=(old,row)=>Boolean(row.replacesMakerReference&&row.makerReference
 && canonical(old.makerReference)===canonical(row.replacesMakerReference)
 && (canonical(old.description)===canonical(row.description)
     || sourceIdentity(old)&&sourceIdentity(old)===sourceIdentity(row)));
function sameProduct(a,b){
 const description = canonical(a.description);
 const reference = productTokens(a.makerReference).join(' ');
 const otherReference = productTokens(b.makerReference).join(' ');
 const identity = productIdentity(a);
 if(reference && otherReference && reference!==otherReference)return explicitReplacement(a,b);
 return Boolean(description && description===canonical(b.description)
  || reference && reference===otherReference
  || identity && identity===productIdentity(b));
}

function mergeRows(existing, incoming, key, fields, locked, newRow){
 const updates = [...existing];
 const used = new Set();
 const seen = new Set();
 const reserved = new Set(incoming.map(sourceIdentity).filter(Boolean));
 for(const row of incoming){
  const id = canonical(row[key]);
  const source = row.sourceEvidence;
  const identity = sourceIdentity(row);
  if(!source || seen.has(identity || source)) continue;
  seen.add(identity || source);
  let index = identity ? existing.findIndex(old=>sourceIdentity(old)===identity) : -1;
  if(index<0){
   const available = (old,i) => {
    const oldSource = sourceIdentity(old);
    return !used.has(i) && !reserved.has(oldSource);
   };
   // Older drafts keep the same cited lines without the source identity prefix.
   const citedText = identity ? source.slice(identity.length + 1) : source;
   if(citedText.startsWith('Pasted text ')){
    index=existing.findIndex((old,i)=>available(old,i)&&!sourceIdentity(old)&&old.sourceEvidence?.includes(citedText));
   }
   if(index<0 && id) index=existing.findIndex((old,i)=>available(old,i)&&canonical(old[key])===id);
   if(index<0) index=existing.findIndex((old,i)=>available(old,i)&&!(id&&canonical(old[key]))&&sameProduct(old,row));
  }
  if(index<0){
   updates.push(newRow(row,updates));
   continue;
  }
  if(used.has(index))continue;
  used.add(index);
  const old=updates[index];
  if(locked(old)||!sameProduct(old,row))continue;
  const additions=Object.fromEntries(fields.filter(field=>!populated(old[field])&&populated(row[field]))
   .map(field=>[field,row[field]]));
  if(explicitReplacement(old,row))additions.makerReference=row.makerReference;
  if(Object.keys(additions).length || (identity && !sourceIdentity(old))){
   const evidence=identity ? [source,old.sourceEvidence] : [old.sourceEvidence,source];
   updates[index]={...old,...additions,sourceEvidence:[...new Set(evidence.filter(Boolean))].join(' | ').slice(0,600)};
  }
 }
 return updates;
}

export function quotationNeedsPaste(draft){
 if(!draft?.lines?.length)return true;
 const rowIncomplete=draft.lines.some(row=>rowValidationErrors(row,draft.defaultCurrency).some(message=>message!=='Unit is missing'));
 return rowIncomplete||financialIssues(draft).length>0||activeWarnings(draft).some(warning=>
  ['NO_QUOTATION_LINES','TABLE_HEADER_MISSING','OCR_REQUIRED','MISSING_FIELD','MISSING_TOTAL','REQUIRED_FIELDS_MISSING'].includes(warning.code));
}

function mergeCommercialTerms(previous, incoming){
 if(!populated(previous))return incoming;
 const before=canonical(previous), extra=canonical(incoming);
 if(!extra||before.includes(extra))return previous;
 if(extra.includes(before))return incoming;
 const tax=/\b(gst|vat|tax)\s+(exclusive|inclusive)\b/gi;
 const older=new Map([...previous.matchAll(tax)].map(match=>[canonical(match[1]),canonical(match[2])]));
 if([...incoming.matchAll(tax)].some(match=>older.has(canonical(match[1]))&&older.get(canonical(match[1]))!==canonical(match[2])))return previous;
 return (previous.trim()+'\n'+incoming.trim()).slice(0,3000);
}
export function mergePastedQuotation(baseline, response){
 const candidate=normalizeLocalQuotation(response);
 const fields=mergeQuotationReview({...baseline,lines:[]},{...candidate,lines:[]});
 if(baseline.manualCommercialTerms)fields.commercialTerms=baseline.commercialTerms;
 else if(candidate.metadataEvidence.commercialTerms){
  fields.commercialTerms=mergeCommercialTerms(baseline.commercialTerms,candidate.commercialTerms);
 }
 const lines=mergeRows(baseline.lines,candidate.lines,'supplierLineNumber',quoteFields,
  row=>row.reviewConfirmed===true||row.reviewStatus==='corrected',
  (row,previous)=>({...row,sourceOrder:Math.max(0,...previous.map(r=>r.sourceOrder))+1,sourcePage:null,
   reviewConfirmed:false,reviewStatus:'needs_review'}));
 const warnings=lines.length?baseline.warnings.filter(w=>w.code!=='NO_QUOTATION_LINES'):baseline.warnings;
 const unlinkedOffer=candidate.unlinkedOffer||baseline.unlinkedOffer||null;
 const linked=unlinkedOffer&&lines.some(row=>canonical(row.makerReference)===canonical(unlinkedOffer.supplierPartNumber));
 return {...fields,lines,warnings,unlinkedOffer:linked?null:unlinkedOffer,supportsExtractedDetails:baseline.supportsExtractedDetails||candidate.supportsExtractedDetails};
}

export function requisitionNeedsPaste(pending){
 return !pending?.items?.length||pending.items.some(item=>!item.description||!item.quantity)
  ||pending.warnings?.some(w=>['NO_ITEMS_EXTRACTED','MISSING_ITEM_NUMBER','REPEATED_ITEM_NUMBER','OCR_REVIEW','OCR_REQUIRED','SOURCE_ROW_INCOMPLETE'].includes(w.code));
}

export function mergePastedRequisition(baseline,response){
 const details={...baseline.details};
 const fields={clientReference:response.rfqReference?'rfqReference':'requisitionReference',clientCompany:'buyerName',title:'title',
  documentDate:'quotationDate',requiredDeliveryDate:'deliveryDate',vesselName:'vesselName',imoNumber:'imoNumber',
  deliveryInstructions:'deliveryInstructions'};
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
