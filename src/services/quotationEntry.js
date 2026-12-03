const canonicalDate=value=>value?String(value).slice(0,10):'';
export const emptyQuotationRow=(n,manual=false)=>({sourceOrder:n,supplierLineNumber:null,clientItemNumber:null,description:'',impaCode:null,makerReference:null,quantity:null,uom:null,currency:null,unitPrice:null,statedLineTotal:null,lineDiscount:null,leadTime:null,availability:null,sourcePage:null,sourceSheet:null,sourceCells:[],sourceEvidence:manual?'Manual quotation product':'Manual row',reviewStatus:'needs_review',reviewConfirmed:false});
export const storedQuotationDraft=(data)=>{const r=data.revisions[0];if(!r)return null;return {...r.extracted_details_json,supportsExtractedDetails:'extracted_details_json' in r,quoteId:data.quote.id,rfqReference:r.source_rfq_reference||null,supplierName:data.quote.supplier_name,documentSupplierName:data.quote.supplier_name,filename:r.original_filename,mimeType:r.mime_type,byteSize:r.byte_size,sha256:r.sha256,supplierQuotationReference:r.supplier_quotation_reference||'',quotationDate:canonicalDate(r.quotation_date),expiryDate:canonicalDate(r.expiry_date),defaultCurrency:r.default_currency||'',statedTotals:r.stated_totals_json||{},charges:r.charges_json||[],commercialTerms:r.commercial_terms||'',parserVersion:r.parser_version,extractionMethod:r.extraction_method,warnings:(r.warnings_json||[]).filter(w=>!['MISSING_PRICE','MISSING_CURRENCY','MISSING_QUANTITY','MISSING_UOM','LINE_TOTAL_MISMATCH','DOCUMENT_TOTAL_MISMATCH','SUBTOTAL_MISMATCH','TOTAL_MISMATCH','EXPIRY_DATE_REVIEW','EXPIRY_BEFORE_ISSUE','MISSING_CHARGE','INVALID_DISCOUNT','NEGATIVE_TOTAL','MISSING_DESCRIPTION','UNQUOTED_PRICING','UNPRICED_REQUEST'].includes(w.code)&&w.message!=='Source row requires confirmation'),lines:data.lines.map(x=>({...r.extracted_details_json?.templateLines?.[x.source_order],id:x.id,isAlternative:Boolean(x.is_alternative),sourceOrder:x.source_order,supplierLineNumber:x.supplier_line_number,clientItemNumber:x.client_item_number,description:x.description,impaCode:x.impa_code,makerReference:x.maker_reference,quantity:x.quantity,uom:x.uom,currency:x.currency,unitPrice:x.unit_price,statedLineTotal:x.stated_line_total,lineDiscount:x.line_discount,leadTime:x.lead_time,availability:x.availability,sourcePage:x.source_page,sourceSheet:x.source_sheet,sourceCells:x.source_cells,sourceEvidence:x.source_evidence,reviewStatus:x.review_status,reviewConfirmed:x.review_confirmed??x.review_status!=='needs_review'})),dateReview:r.date_review_json||null,reviewProtocolVersion:'date_review_json' in r?2:0,resolvedWarnings:(r.resolved_warnings_json||[]).map(({code,sourceOrder,message,action,reason})=>({code,sourceOrder,...(message?{message}:{}),...(action?{action}:{}),...(reason?{reason}:{})})),revisionId:r.id,revisionNumber:r.revision_number,sourceKind:r.extraction_method==='manual-entry'?'manual':r.extraction_method==='pasted-text-entry'?'pasted':undefined};};

export function directQuotationDraft(sourceKind, supplierName=''){
 return {sourceKind,supplierName,lines:[],charges:[],warnings:[],resolvedWarnings:[],statedTotals:{},printedTotals:{},
  quotationDate:'',expiryDate:'',supplierQuotationReference:'',defaultCurrency:'',commercialTerms:'',
  reviewProtocolVersion:2,supportsExtractedDetails:true,parserVersion:'direct-quotation-v1'};
}

export function addQuotationRow(draft,manual=Boolean(draft.sourceKind)){
 const used=[...draft.lines,...(draft.deletedRows||[]).map(entry=>entry.row)].map(row=>row.sourceOrder);
 const row=emptyQuotationRow(Math.max(0,...used)+1,manual);
 return {...draft,lines:[...draft.lines,row]};
}

const identifier=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,'');
const description=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function suggestQuotationRfqItem(offer,items){
 const matches=(value,predicate)=>value?items.filter(predicate):[];
 const refs=item=>[item.makerReference,item.manufacturerReference,item.partNumber,item.impaCode].map(identifier);
 const offered=identifier(offer.makerReference||offer.supplierPartNumber),old=identifier(offer.replacesMakerReference||offer.replacesSupplierPartNumber);
 const reference=String(offer.clientItemNumber||'');
 const tiers=[
  [matches(reference,item=>String(item.clientItemNumber)===reference),'item number'],
  [matches(offered,item=>refs(item).includes(offered)),'offered reference'],
  [matches(old,item=>refs(item).includes(old)),'original reference'],
  [matches(description(offer.description),item=>description(item.description)===description(offer.description)),'description'],
 ];
 const [candidates,basis]=tiers.find(([candidates])=>candidates.length)||[[]];
 return candidates.length===1?{item:candidates[0],basis}:null;
}

export const replacesRequestedPart=(offer,item)=>Boolean(item&&identifier(offer.replacesMakerReference||offer.replacesSupplierPartNumber)&&
 identifier(offer.replacesMakerReference||offer.replacesSupplierPartNumber)===identifier(item.makerReference||item.manufacturerReference||item.partNumber));

export function confirmedEmailOffer(draft,item,copyQuantity=false){
 const offer=draft.unlinkedOffer;
 if(!offer?.supplierPartNumber||!offer.sourceEvidence)return draft;
 if(draft.lines.some(row=>row.sourceEvidence?.split(' ')[0]===offer.sourceEvidence.split(' ')[0]))return {...draft,unlinkedOffer:null};
 const evidence=[offer.sourceEvidence,item&&'Product identified from RFQ item '+item.clientItemNumber,
  copyQuantity&&item&&'Quantity confirmed from RFQ item '+item.clientItemNumber].filter(Boolean).join(' | ').slice(0,600);
 const row=emptyQuotationRow(Math.max(0,...draft.lines.map(entry=>entry.sourceOrder))+1);
 return {...draft,unlinkedOffer:null,lines:[...draft.lines,{...row,description:item?.description||'',
  makerReference:offer.supplierPartNumber,replacesMakerReference:offer.replacesSupplierPartNumber,isAlternative:replacesRequestedPart(offer,item),
  clientItemNumber:item?String(item.clientItemNumber):null,quantity:offer.quantity??(copyQuantity&&item?String(item.quantity):null),
  uom:offer.unit||null,unitPrice:offer.unitPrice,currency:offer.currency,sourceEvidence:evidence,
  sourceCells:offer.sourceCells||[],sourcePage:offer.sourcePage||null}]};
}
