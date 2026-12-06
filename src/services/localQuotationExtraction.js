const cleanAmount=value=>{const text=String(value??'').trim();return /^\d+(?:\.\d+)?$|^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text)?text.replaceAll(',',''):null};
// Some readers print a discount with its minus sign; the screen and the saved record hold it as a positive deduction.
const chargeAmount=charge=>cleanAmount(charge.kind==='discount'?String(charge.amount??'').trim().replace(/^[-−]\s*/,''):charge.amount);
const warning=entry=>({code:entry.code||'SOURCE_REVIEW',message:entry.message||entry.reason||entry.code||'Check source',sourceOrder:entry.line||null,stableLineId:entry.stableLineId||null,field:entry.field||null,sourcePage:entry.page||null,sourceSheet:entry.sourceSheet||null,sourceCells:entry.sourceCell?[entry.sourceCell]:[],sourceEvidence:entry.evidence==null?null:String(entry.evidence).slice(0,300)});

export function validateBackendExtractionResponse(result){
 if(!result||typeof result!=='object'||Array.isArray(result)||!Array.isArray(result.lines)||!Array.isArray(result.warnings)||!Number.isInteger(result.pageCount)||!result.statedTotals||typeof result.statedTotals!=='object'||Array.isArray(result.statedTotals))throw Error('Backend PDF extraction returned an incomplete response. No quotation rows were saved.');
 for(const row of result.lines){if(!row||!Number.isInteger(row.lineNumber)||!Number.isInteger(row.sourcePage)||typeof row.sourceEvidence!=='string')throw Error(`Backend PDF extraction returned an incomplete product line${row?.lineNumber?` ${row.lineNumber}`:''}. No quotation was saved.`)}
 return result;
}

export function normalizeLocalQuotation(result){
 validateBackendExtractionResponse(result);
 const supportedCurrencies=[...new Set([...result.lines.filter(row=>row.unitPrice!=null||row.lineTotal!=null).map(row=>row.currency),...(result.charges||[]).filter(charge=>charge.amount!=null).map(charge=>charge.currency)].filter(value=>/^[A-Z]{3}$/.test(value||'')))];
 const currency=result.currency||(supportedCurrencies.length===1?supportedCurrencies[0]:null);
 const lines=result.lines.map((row,index)=>({sourceOrder:index+1,stableLineId:row.stableLineId,quoteStatus:row.quoteStatus,packBasis:row.packBasis,
  alternativeNotes:row.alternativeNotes,supplierNotes:(row.supplierNotes||[row.buyerReference&&'Buyer part no: '+row.buyerReference,row.notes].filter(Boolean).join('\n')).slice(0,2000)||null,isAlternative:row.isAlternative,
  supplierLineNumber:row.supplierLineId||(result.extractionMethod==='pasted-text-ai-v1'?null:String(row.lineNumber)),clientItemNumber:row.clientItemNumber??(result.itemNumbersReferToRfq?String(row.lineNumber):null),description:row.description||'',impaCode:row.impaCode||null,makerReference:row.supplierPartNumber||row.mpn||row.manufacturerReference||null,replacesMakerReference:row.replacesSupplierPartNumber||null,quantity:cleanAmount(row.quantity),uom:row.unit||null,currency:/^[A-Z]{3}$/.test(row.currency||"")?row.currency:null,unitPrice:cleanAmount(row.unitPrice),statedLineTotal:cleanAmount(row.lineTotal),lineDiscount:cleanAmount(row.lineDiscount),leadTime:row.deliveryTime||null,availability:null,sourcePage:row.sourcePage,sourceSheet:row.sourceSheet||null,sourceCells:row.sourceCells||[],sourceEvidence:row.sourceEvidence,reviewStatus:result.valid&&row.description&&row.quantity&&row.unit&&row.unitPrice&&row.lineTotal?'validated':'needs_review',...(result.reviewProtocolVersion===2?{reviewConfirmed:Boolean(result.valid&&row.description&&row.quantity&&row.unit&&row.unitPrice&&row.lineTotal)}:{})}));
 const textEntry=['email-source-v1','pasted-text-ai-v1'].includes(result.extractionMethod);
 const lineGaps=result.lines.flatMap((row,index)=>[['description','Description'],['quantity','Quantity'],['unit','Unit'],...(row.unitPrice||row.lineTotal?[['unitPrice','Unit price'],...(!textEntry?[['lineTotal','Printed line total']]:[])]:[])].filter(([key])=>!row[key]).map(([,label])=>({code:'MISSING_FIELD',message:`${label} is missing on supplier line ${row.lineNumber}`,sourceOrder:index+1,sourcePage:row.sourcePage,sourceSheet:null,sourceCells:[],sourceEvidence:row.sourceEvidence})));
 const identification=result.documentDetails?.document_identification;
 const company=result.documentDetails?.company_information;
 const maritime=result.documentDetails?.maritime_and_delivery_information;
 const structuredMetadata={
  documentType:result.documentType||identification?.doc_type||null,
  buyerName:result.buyerName||company?.client_candidates?.[0]||null,
  issuerName:result.issuerName||null,
  imoNumber:result.imoNumber||maritime?.imo_number||null,
  purchaseOrderReference:result.purchaseOrderReference||null,
  customerReference:result.customerReference||null,
  requisitionReference:result.requisitionReference||identification?.requisition_number||null,
  deliveryInstructions:result.deliveryInstructions||null,
  requestedDelivery:maritime?.lead_time||null,
  destinationPort:maritime?.destination_port||null,
  paymentTerms:result.paymentTerms||result.documentDetails?.financial_information?.payment_terms||null,
  incoterms:result.incoterms,taxBasis:result.taxBasis,
  totalEvidence:result.totalEvidence||{},
  metadataEvidence:result.metadataEvidence||{},
  unlinkedOffer:result.unlinkedOffer||null,
  referenceEvidence:result.referenceEvidence||{},
  supportsExtractedDetails:result.supportsExtractedDetails===true,
 };
 const totals=result.statedTotals||{};
 const printedTotals=Object.fromEntries(Object.entries(totals).map(([key,value])=>[key,cleanAmount(value)]).filter(([,value])=>value!==null));
 const charges=(Array.isArray(result.charges)&&result.charges.length?result.charges.map(charge=>({kind:charge.kind,printedKind:charge.printedKind||charge.kind,buyerOverride:charge.buyerOverride===true,amount:chargeAmount(charge),currency:charge.currency||currency,sourcePage:charge.sourcePage||result.pageCount,sourceSheet:null,sourceCells:charge.sourceCells||[],sourceEvidence:charge.sourceEvidence||null})):[['shipping','freight'],['gst','tax']].filter(([key])=>totals[key]!=null).map(([key,kind])=>({kind,printedKind:kind,buyerOverride:false,amount:cleanAmount(totals[key]),currency,sourcePage:result.pageCount,sourceSheet:null,sourceCells:[],sourceEvidence:`Page ${result.pageCount}: ${key.toUpperCase()} ${currency} ${totals[key]}`})));
 const anyPricing=result.lines.some(row=>row.unitPrice||row.lineTotal)||(result.charges||[]).some(charge=>charge.amount)||totals.total!=null;
 const missing=[['supplierName','Supplier name'],...(anyPricing?[['currency','Currency']]:[])].filter(([key])=>!(key==='currency'?currency:result[key])).map(([,label])=>({code:'MISSING_FIELD',message:`${label} is missing; check the quotation header`,sourceOrder:null,sourcePage:1,sourceSheet:null,sourceCells:[],sourceEvidence:'Quotation header, page 1'}));
 if(!textEntry&&anyPricing&&cleanAmount(totals.total)===null)missing.push({code:'MISSING_TOTAL',message:'Printed grand total is missing; check the totals section',sourceOrder:null,sourcePage:result.pageCount,sourceSheet:null,sourceCells:[],sourceEvidence:`Totals section, page ${result.pageCount}`});
 return {...structuredMetadata,layoutFingerprint:result.layoutFingerprint||null,layoutMapping:result.layoutMapping||null,rfqReference:result.rfqReference||null,vesselName:result.vesselName||null,shipReference:result.shipReference||null,deliveryDate:result.deliveryDate||null,documentDetails:result.documentDetails||null,financialReconciliation:result.financialReconciliation||null,unclassifiedContent:result.unclassifiedContent||[],aiAttempts:result.aiAttempts||[],supplierName:result.supplierName||'',supplierQuotationReference:result.quotationReference||'',quotationDate:result.quotationDate||'',expiryDate:result.expiryDate||'',defaultCurrency:currency||'',statedTotals:currency&&printedTotals.total?{[currency]:printedTotals.total}: {},printedTotals,charges,commercialTerms:(result.commercialTerms||'').slice(0,3000),dateReview:result.dateReview||null,reviewProtocolVersion:result.reviewProtocolVersion||0,resolvedWarnings:[],lines,warnings:[...result.warnings.map(entry=>({...entry,line:result.aiUsage?entry.line:result.lines.findIndex(row=>row.lineNumber===entry.line&&(!entry.page||row.sourcePage===entry.page))+1||null})).filter(w=>!['SUBTOTAL_MISMATCH','TOTAL_MISMATCH','DOCUMENT_TOTAL_MISMATCH','LINE_TOTAL_MISMATCH','EXPIRY_DATE_REVIEW','EXPIRY_BEFORE_ISSUE'].includes(w.code)).map(warning),...lineGaps,...missing],parserVersion:'backend-pymupdf-v1',extractionMethod:result.extractionMethod||'pymupdf-coordinates'};
}
