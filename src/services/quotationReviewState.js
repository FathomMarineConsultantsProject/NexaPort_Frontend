export const money=x=>{const s=String(x??'');if(!/^\d+(?:\.\d{1,4})?$/.test(s))return null;const [a,b='']=s.split('.');return BigInt(a)*10000n+BigInt(b.padEnd(4,'0'))};
export const fmt=x=>`${x/10000n}.${String(x%10000n).padStart(4,'0')}`;
const hasPricing=r=>Boolean(r.unitPrice||r.statedLineTotal||(r.lineDiscount&&money(r.lineDiscount)!==0n));
export const nonOfferStatus = status => status==='Unquoted'||status==='No Bid';
export const lineNeedsAttention=(row,currency)=>nonOfferStatus(row.quoteStatus)?hasPricing(row):row.reviewStatus==='needs_review'||row.reviewConfirmed===false||!canConfirmRow(row,currency);

const directPriceSource=row=>row.sourceEvidence==='Manual quotation product'||/^PT[0-9a-f]{20}:T\d+\b/.test(row.sourceEvidence||'');
export function calculatedLineTotal(row){
 const quantity=money(row.quantity),price=money(row.unitPrice),discount=money(row.lineDiscount||'0');
 if(quantity===null||quantity<=0n||price===null||discount===null)return null;
 const net=(quantity*price+5000n)/10000n-discount;
 return net<0n?null:fmt(net);
}
export function confirmCalculatedQuotation(draft){
 if(!draft)return draft;
 let changed=false;
 const lines=draft.lines.map(row=>{
  if(row.reviewConfirmed===true||!directPriceSource(row)||row.statedLineTotal||calculatedLineTotal(row)===null||
     !canConfirmRow(row,draft.defaultCurrency)||draft.warnings?.some(w=>w.sourceOrder===row.sourceOrder&&!['MISSING_FIELD','LINE_REVIEW'].includes(w.code)))return row;
  changed=true;
  return {...row,reviewStatus:'validated',reviewConfirmed:true};
 });
 return changed?{...draft,lines}:draft;
}
export function rowValidationErrors(row, defaultCurrency) {
 const errors=[];
 const quantity=money(row.quantity), price=money(row.unitPrice), total=money(row.statedLineTotal);
 const discount=money(row.lineDiscount);
 if(!row.description?.trim())errors.push('Description is missing');
 if(nonOfferStatus(row.quoteStatus))return hasPricing(row)?[...errors,'Remove pricing or change the quote status']:errors;
 const manuallyEntered=row.sourceEvidence==='Manual quotation product';
 const priced=manuallyEntered||hasPricing(row)||row.quoteStatus==='Quoted'||row.quoteStatus==='Alternative';
 if(priced&&!row.uom?.trim()&&row.reviewConfirmed!==true)errors.push('Unit is missing');
 if(priced&&!/^[A-Z]{3}$/.test(row.currency||defaultCurrency||''))errors.push('Select a currency');
 if(quantity===null||quantity<=0n||!/^\d+(?:\.\d{1,3})?$/.test(row.quantity||''))errors.push('Quantity must be positive with at most three decimal places');
 if(priced&&price===null)errors.push('Enter a valid unit price');
 const unprintedText=directPriceSource(row);
 if(priced&&total===null&&(!(manuallyEntered||unprintedText)||Boolean(row.statedLineTotal)))errors.push('Enter the printed line total');
 if(row.lineDiscount && discount===null)errors.push('Enter a valid discount');
 if(quantity!==null&&price!==null){
  const gross=(quantity*price+5000n)/10000n;
  if((discount||0n)>gross)errors.push('Discount exceeds the line price');
  else if(total!==null){
   const calculated=gross-(discount||0n);
   const difference=calculated>total?calculated-total:total-calculated;
   if(difference>(quantity*50n+5000n)/10000n)errors.push('Printed line total does not reconcile with quantity, price and discount');
  }
 }
 return errors;
}
export const canConfirmRow=(row,currency)=>!rowValidationErrors(row,currency).length;
export function totals(draft){const sums={};for(const r of draft?.lines||[]){if(nonOfferStatus(r.quoteStatus))continue;const p=money(r.unitPrice),q=money(r.quantity),c=r.currency||draft.defaultCurrency;if(p===null||q===null||!c)continue;const calculated=(p*q+5000n)/10000n-(money(r.lineDiscount)||0n),printed=money(r.statedLineTotal),difference=printed===null?0n:(calculated>printed?calculated-printed:printed-calculated),line=printed!==null&&difference<=(q*50n+5000n)/10000n?printed:calculated;sums[c]=(sums[c]||0n)+line;}for(const ch of draft?.charges||[]){const a=money(ch.amount),c=ch.currency||draft.defaultCurrency;if(a===null||!c)continue;sums[c]=(sums[c]||0n)+(ch.kind==='discount'?-a:a);}return Object.fromEntries(Object.entries(sums).map(([c,v])=>[c,fmt(v)]));}
export const isFinancialWarning=code=>/^(?:TAX_AMOUNT_REVIEW|LINE_TOTAL_MISMATCH|DOCUMENT_TOTAL_MISMATCH|SUBTOTAL_MISMATCH|TOTAL_MISMATCH|PRINTED_TAX_BREAKDOWN_MISMATCH|INVALID_DISCOUNT|NEGATIVE_TOTAL|MISSING_CHARGE|CHARGE_CLASSIFICATION_UNSUPPORTED)$/.test(code||'');
export const isAdvisorySourceWarning=warning=>
  ['SOURCE_REVIEW','FIELD_SOURCE_REVIEW','PRODUCT_EVIDENCE_REVIEW','SUPPLIER_ROLE_REVIEW','UNNUMBERED_TABLE_REVIEW','UNLABELLED_DESCRIPTION_REVIEW'].includes(warning?.code)&&
  !/\b(?:required|missing|invalid|must be|differs|conflict|unquoted|no.bid)\b/i.test(warning.message||'');
// Notes the buyer settles by comparing with the original; missing values are blocked by their own checks.
const CHECKED_BY_BUYER=['SOURCE_NOTE','AI_ADDED_ROW','UNCONFIRMED_AMOUNT','ADDITIONAL_CHARGE_NOTE','OCR_REVIEW','LEGACY_DOC_REVIEW'];
// Pages or rows the reader never saw cannot be settled by looking at what was read; the buyer completes them in the import template.
const NEVER_READ=['OCR_PAGE_UNREAD','UNREAD_PRODUCT_ROWS'];
export function warningResolution(warning,draft){
 const rows=warning.sourceOrder!=null?draft.lines.filter(row=>row.sourceOrder===warning.sourceOrder):draft.lines;
 const message=warning.message||'';
 // A doubt recorded in a completed import template is cleared by the buyer after checking it.
 // Missing fields and amounts that disagree are still blocked by their own checks.
 if(NEVER_READ.includes(warning.code))return {resolved:false,detail:'Part of this document was not read, so the products below may be incomplete. Use the import template or the AI prompt with the original document, then upload the completed template. Save draft keeps what was read.'};
 if(CHECKED_BY_BUYER.includes(warning.code))return {resolved:true,action:'acknowledged'};
 if(warning.field&&rows.length===1){
  const row=rows[0],field=({description:'description',quantity:'quantity',unit:'uom',uom:'uom',
    'unit price':'unitPrice',unitPrice:'unitPrice','line total':'statedLineTotal',lineTotal:'statedLineTotal',
    currency:'currency'})[warning.field]||warning.field;
  const value=field==='currency'?(row.currency||draft.defaultCurrency):row[field];
  const valid=field==='quantity'?money(value)!==null&&money(value)>0n:
    ['unitPrice','statedLineTotal'].includes(field)?money(value)!==null:Boolean(String(value??'').trim());
  if(valid&&!/differs|mismatch|invalid/i.test(message))return {resolved:true,action:'revalidated'};
  const arithmetic=financialIssues(draft).find(issue=>issue.startsWith(`Line ${row.sourceOrder}:`));
  if(valid&&!arithmetic&&!rowValidationErrors(row,draft.defaultCurrency).length)return {resolved:true,action:'revalidated'};
  return {resolved:false,sourceOrder:row.sourceOrder,field,
    detail:arithmetic||rowValidationErrors(row,draft.defaultCurrency).join('; ')||message};
 }
 if(/\bmissing product field\b/i.test(message)||warning.field){
  for(const row of rows){
   const errors=rowValidationErrors(row,draft.defaultCurrency);
   const field=warning.field || (errors.some(error=>/unit price/i.test(error))?'unitPrice':
    errors.some(error=>/quantity/i.test(error))?'quantity':errors.some(error=>/description/i.test(error))?'description':
    errors.some(error=>/currency/i.test(error))?'currency':errors.some(error=>/line total/i.test(error))?'statedLineTotal':null);
   if(errors.length||row.reviewConfirmed!==true)return {resolved:false,sourceOrder:row.sourceOrder,field:field||'description',
     detail:errors.join('; ')||'Confirm this product against its source'};
  }
  return {resolved:rows.length>0,action:'revalidated'};
 }
 if(warning.sourceOrder!=null&&/requires confirmation/i.test(message)){
  const row=rows[0];
  return row?.reviewConfirmed===true?{resolved:true,action:'revalidated'}:
    {resolved:false,sourceOrder:warning.sourceOrder,field:'description',detail:'Confirm this product against its source'};
 }
 if(isAdvisorySourceWarning(warning))return {resolved:true,action:'acknowledged'};
 if(warning.sourceOrder!=null){
  const row=rows[0],errors=row?rowValidationErrors(row,draft.defaultCurrency):[];
  if(row&&!errors.length&&row.reviewConfirmed===true)return {resolved:true,action:'revalidated'};
  return {resolved:false,sourceOrder:warning.sourceOrder,field:warning.field||'unitPrice',detail:errors.join('; ')||message};
 }
 const headerField=/Quotation Reference is required|quotation reference is missing/i.test(message)?'supplierQuotationReference':
  /Against RFQ is required/i.test(message)?'rfqReference':
  /currency.*(?:required|missing|invalid)/i.test(message)?'defaultCurrency':
  /supplier name.*(?:required|missing)/i.test(message)?'supplierName':null;
 if(headerField)return {resolved:false,field:headerField,detail:message};
 return {resolved:false,detail:message};
}
const requiredTemplateFieldPresent=(warning,draft)=>{
  if(warning.code!=='SOURCE_REVIEW')return false;
  const message=warning.message||'';
  if(/Supplier Quotation!F2: Quotation Reference is required/i.test(message))return Boolean(draft.supplierQuotationReference?.trim());
  if(/Supplier Quotation!B3: Against RFQ is required/i.test(message))return Boolean(draft.rfqReference?.trim());
  const item=message.match(/\bItem (\d+): (?:description|quantity|line total|unit price|line discount)\b/i);
  if(item){
    const row=draft.lines?.find(line=>String(line.supplierLineNumber||line.sourceOrder)===item[1]);
    return Boolean(row&&!rowValidationErrors(row,draft.defaultCurrency).length);
  }
  if(/Printed (?:subtotal|grand total).*differs/i.test(message)){
    if(draft.lines?.some(row=>rowValidationErrors(row,draft.defaultCurrency).length)||financialIssues(draft).length)return false;
    return subtotalReachable(draft);
  }
  if(warning.sourceOrder!=null&&/\bhas a missing or invalid\b/i.test(message)){
    const row=draft.lines?.find(line=>line.sourceOrder===warning.sourceOrder);
    return Boolean(row&&!rowValidationErrors(row,draft.defaultCurrency).length);
  }
  if(/currency is required/i.test(message))return /^[A-Z]{3}$/.test(draft.defaultCurrency||'');
  const cell=message.match(/Supplier Quotation!([FGHJKL])(\d+):/i);
  // Only the importer's own field checks clear themselves; other notes about a cell stay for review.
  if(!cell||!/\b(?:is required|must be)\b/i.test(message))return false;
  const row=draft.lines?.find(line=>line.sourceOrder===Number(cell[2])-9);
  const value=row&&({F:row.description,G:row.quantity,H:row.uom,J:row.unitPrice,
    K:row.lineDiscount,L:row.statedLineTotal})[cell[1].toUpperCase()];
  const confirmedAbsent=cell[1].toUpperCase()==='H'&&row?.reviewConfirmed===true;
  return Boolean((confirmedAbsent||value!=null&&String(value).trim()!=='')&&row&&!rowValidationErrors(row,draft.defaultCurrency).length);
};
export function financialDifferences(draft){
 if(!draft)return [];
 const found=[];
 const accepted=item=>item.accept&&(draft.resolvedWarnings||[]).some(w=>w.action==='acknowledged'&&w.code===item.code&&w.message===item.accept);
 for(const row of draft.lines||[]){
  if(nonOfferStatus(row.quoteStatus))continue;
  const p=money(row.unitPrice),q=money(row.quantity),printed=money(row.statedLineTotal);
  if(p===null||q===null||printed===null)continue;
  const calculated=(p*q+5000n)/10000n-(money(row.lineDiscount)||0n),difference=calculated>printed?calculated-printed:printed-calculated;
  if(difference>(q*50n+5000n)/10000n)found.push({code:'LINE_TOTAL_MISMATCH',sourceOrder:row.sourceOrder,field:'statedLineTotal',
   accept:`Accepted difference: line ${row.sourceOrder} printed ${fmt(printed)}; calculated ${fmt(calculated)}`,
   message:`Line ${row.sourceOrder}: printed ${row.currency||draft.defaultCurrency||''} ${fmt(printed)}; calculated ${fmt(calculated)}; difference ${fmt(difference)}. Check quantity, unit price, discount and line total.`});
 }
 for(const [index,charge] of (draft.charges||[]).entries())if(money(charge.amount)===null)found.push({code:'MISSING_CHARGE',chargeIndex:index,field:'amount',
  message:`Charge ${index+1} (${charge.kind}) has no amount. Enter the printed amount or remove the unsupported charge.`});
 // A tax as large as the goods it applies to is usually a total excluding tax entered as the tax.
 const goods={},tax={};
 for(const row of draft.lines||[]){
  if(nonOfferStatus(row.quoteStatus))continue;
  const c=row.currency||draft.defaultCurrency,amount=money(row.statedLineTotal)??money(calculatedLineTotal(row));
  if(c&&amount!==null)goods[c]=(goods[c]||0n)+amount;
 }
 for(const charge of draft.charges||[]){
  const c=charge.currency||draft.defaultCurrency,amount=money(charge.amount);
  if(charge.kind==='tax'&&c&&amount!==null)tax[c]=(tax[c]||0n)+amount;
 }
 for(const [c,amount] of Object.entries(tax))if(goods[c]>0n&&amount>=goods[c]){
  const message=`${c} tax ${fmt(amount)} is not less than the products total ${fmt(goods[c])}`;
  found.push({code:'TAX_AMOUNT_REVIEW',sourceOrder:null,currency:c,field:'amount',accept:'Accepted difference: '+message,
   message:message+'. Check that a total excluding tax was not entered as the tax.'});
 }
 const calculated=totals(draft);
 // A printed total may include or leave out the alternative offers listed beside the main ones.
 const withoutAlternatives=totals({...draft,lines:(draft.lines||[]).filter(row=>!row.isAlternative)});
 for(const [currency,printed] of Object.entries(draft.statedTotals||{})){
  if(printed==null||printed===''||[calculated[currency],withoutAlternatives[currency]].some(value=>value!=null&&money(printed)===money(value)))continue;
  const comparable=money(printed)!==null&&calculated[currency]!=null;
  found.push({code:'DOCUMENT_TOTAL_MISMATCH',sourceOrder:null,currency,field:'statedTotal',
   ...(comparable?{accept:`Accepted difference: total ${currency} printed ${fmt(money(printed))}; calculated ${calculated[currency]}`}:{}),
   message:`Printed ${currency} total ${printed}; calculated ${calculated[currency]||'unavailable'}. Check item totals, freight, tax and discounts.`});
 }
 return found.filter(item=>!accepted(item));
}
export const financialIssues=draft=>financialDifferences(draft).map(item=>item.message);
// A printed subtotal may include charges listed inside the item table.
function subtotalReachable(draft){
 const target=money(draft.printedTotals?.subtotal);
 if(!draft.printedTotals?.subtotal)return true;
 let sums=new Set([(draft.lines||[]).filter(row=>!nonOfferStatus(row.quoteStatus))
  .reduce((sum,row)=>sum+(money(row.statedLineTotal)??money(calculatedLineTotal(row))??0n),0n)]);
 for(const charge of (draft.charges||[]).filter(c=>!['tax','discount'].includes(c.kind)).slice(0,12)){
  const value=money(charge.amount);
  if(value!==null)sums=new Set([...sums,...[...sums].map(sum=>sum+value)]);
 }
 return target!==null&&sums.has(target);
}
export function activeWarnings(draft,supplierName=draft?.supplierName,attachedRequisitionId=null){
 if(!draft)return [];
 const printedRfqMismatch=(draft.warnings||[]).some(w=>
  /(?:RFQ|REQUISITION).*?(?:MISMATCH|CONFLICT)|(?:MISMATCH|CONFLICT).*?(?:RFQ|REQUISITION)/i.test(w.code||'')||
  /\b(?:RFQ|requisition)\b.{0,80}\b(?:mismatch|differs|conflict)\b|\b(?:mismatch|differs|conflict)\b.{0,80}\b(?:RFQ|requisition)\b/i.test(w.message||''));
 return (draft.warnings||[]).filter(w=>{
   if(attachedRequisitionId&&!printedRfqMismatch&&/Against RFQ is required/i.test(w.message||''))return false;
   if(requiredTemplateFieldPresent(w,draft))return false;
   if(supplierName?.trim()&&/Supplier Quotation!B2: Supplier is required/i.test(w.message||''))return false;
  if(w.code==='MISSING_TOTAL')return !draft.sourceKind&&!draft.printedTotals?.total&&!draft.statedTotals?.[draft.defaultCurrency];
  if(w.code==='FINANCIAL_REVIEW')return financialIssues(draft).length>0;
  if(w.code==='UNPRICED_CHARGE')return (draft.charges||[]).some(charge=>money(charge.amount)===null);
  if(w.code==='LINE_REVIEW'&&w.sourceOrder!=null){
   const row=draft.lines?.find(r=>r.sourceOrder===w.sourceOrder);
   return Boolean(row&&rowValidationErrors(row,draft.defaultCurrency).length);
  }
  if(w.code==='MISSING_UOM')return Boolean(draft.lines?.find(r=>r.sourceOrder===w.sourceOrder&&hasPricing(r)&&!r.uom?.trim()&&r.reviewConfirmed!==true));
  if(['AI_FALLBACK_UNAVAILABLE','AI_RATE_LIMITED','PASTE_EMAIL_CONTENTS','PASTE_RECOVERY_PARTIAL','PASTE_RECOVERY_UNAVAILABLE'].includes(w.code))return false;
  if(['NO_SELECTABLE_TEXT','NO_QUOTATION_LINES'].includes(w.code))return !draft.lines?.length;
  if(w.code!=='MISSING_FIELD')return true;
  const label=(w.message||'').toLowerCase();
  if(w.sourceOrder!=null){
   const row=draft.lines?.find(r=>r.sourceOrder===w.sourceOrder);
   if(!row)return false;
   const fields=[['printed line total','statedLineTotal'],['unit price','unitPrice'],['quantity','quantity'],['description','description'],['currency','currency'],['unit','uom']];
   const field=fields.find(([name])=>label.startsWith(name));
   if(field&&field[1]==='uom')return false;
   return field?!(row[field[1]]||(field[1]==='currency'&&draft.defaultCurrency)):true;
  }
  if(label.includes('supplier name'))return !supplierName?.trim();
  if(label.includes('quotation reference'))return !draft.supplierQuotationReference?.trim();
  if(label.includes('currency'))return !draft.defaultCurrency?.trim();
  return true;
 });
}
