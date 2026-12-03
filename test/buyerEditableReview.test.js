import test from 'node:test';
import assert from 'node:assert/strict';
import {acknowledgeDifference,bindWarnings,deleteQuotationRow,invalidDraftValue,restoreQuotationRow,setDocumentCurrency} from '../src/services/quotationEditing.js';
import {activeWarnings,financialDifferences,financialIssues,rowValidationErrors,warningResolution} from '../src/services/quotationReviewState.js';
import {structuredQuotationPayload} from '../src/services/structuredQuotationPayload.js';
import {addQuotationRow,storedQuotationDraft} from '../src/services/quotationEntry.js';
import {matchingCurrencies} from '../src/services/currencies.js';
import {addLine,combineWithPrevious,deleteLine,moveToCharge,restoreLine,setCurrency,toModel,toPayload,isDirty} from '../src/services/conversionEditing.js';

const row=(sourceOrder,extra={})=>({sourceOrder,supplierLineNumber:String(sourceOrder),description:'Starter '+sourceOrder,quantity:'1',uom:'PCS',
  currency:'USD',unitPrice:'810',statedLineTotal:'810',sourceCells:[],sourceEvidence:'Page 1',reviewStatus:'validated',reviewConfirmed:true,...extra});
// The shape saved by the earlier faulty import: a phantom third row plus warnings, one naming only a template cell.
const faulty=()=>({supplierName:'Example Supplier',defaultCurrency:'USD',statedTotals:{USD:'1274'},printedTotals:{total:'1274'},charges:[],resolvedWarnings:[],
  extractionMethod:'nexaport-workbook-v1',rfqReference:'R-1',
  lines:[row(1),row(2,{unitPrice:'464',statedLineTotal:'464',quoteStatus:'Alternative'}),
    row(3,{description:'',quantity:'2',uom:null,unitPrice:null,statedLineTotal:null,quoteStatus:'Unquoted',reviewStatus:'needs_review',reviewConfirmed:false})],
  warnings:[
    {code:'LINE_REVIEW',sourceOrder:3,message:'Page 1: Item 3: description is missing.'},
    {code:'SOURCE_REVIEW',sourceOrder:3,message:'quote.pdf · Page 1: Item 3 has a missing or invalid description, quantity, unit, price, or currency.'},
    {code:'SOURCE_REVIEW',sourceOrder:null,message:'Supplier Quotation!F12: Description is required.'},
    {code:'FINANCIAL_REVIEW',sourceOrder:null,message:'Printed subtotal or grand total is missing or cannot be reconciled.'},
  ]});

test('deleting the phantom row clears its item and cell warnings through save and reload; undo restores them',()=>{
  const open=bindWarnings(faulty());
  assert.equal(open.warnings.find(w=>/!F12/.test(w.message)).sourceOrder,3);
  assert.ok(activeWarnings(open).length>=3);
  const deleted=deleteQuotationRow(faulty(),3);
  assert.deepEqual(activeWarnings(deleted),[]);
  assert.deepEqual(financialIssues(deleted),[]);
  assert.ok(deleted.lines.every(line=>!rowValidationErrors(line,'USD').length&&line.reviewConfirmed));
  const payload=structuredQuotationPayload(deleted,{requestKey:'k',supplierName:'Example Supplier',finalize:false});
  assert.deepEqual(payload.warnings,[]);
  const reloaded=bindWarnings(storedQuotationDraft({quote:{id:'q',supplier_name:'Example Supplier'},revisions:[{id:'r',revision_number:2,
    default_currency:'USD',stated_totals_json:payload.statedTotals,warnings_json:[...payload.warnings,{code:'SOURCE_REVIEW',sourceOrder:1,message:'Source row requires confirmation'}],charges_json:[],resolved_warnings_json:[]}],
    lines:payload.lines.map(l=>({source_order:l.sourceOrder,description:l.description,quantity:l.quantity,uom:l.uom,currency:l.currency,
      unit_price:l.unitPrice,stated_line_total:l.statedLineTotal,review_status:l.reviewStatus,review_confirmed:true}))}));
  assert.deepEqual(activeWarnings(reloaded),[]);
  const restored=restoreQuotationRow(deleted);
  assert.deepEqual(restored.lines.map(l=>l.sourceOrder),[1,2,3]);
  assert.equal(restored.warnings.filter(w=>w.sourceOrder===3).length,3);
  assert.equal(addQuotationRow(deleted).lines.at(-1).sourceOrder,4,'a new row never inherits a deleted identity');
});

test('resolving a missing value points at the field instead of inventing it',()=>{
  const draft=bindWarnings(faulty());
  const resolution=warningResolution(draft.warnings[0],draft);
  assert.equal(resolution.resolved,false);
  assert.equal(resolution.sourceOrder,3);
});

test('choosing a currency fills blank and inherited values, keeps mixed ones and restores the printed total',()=>{
  const draft={defaultCurrency:'',statedTotals:{},printedTotals:{total:'40.74'},lines:[row(1,{currency:null}),row(2,{currency:'EUR'})],
    charges:[{kind:'freight',amount:'15',currency:null}]};
  const chosen=setDocumentCurrency(draft,'AUD');
  assert.deepEqual(chosen.lines.map(l=>l.currency),['AUD','EUR']);
  assert.equal(chosen.charges[0].currency,'AUD');
  assert.deepEqual(chosen.statedTotals,{AUD:'40.74'});
  const changed=setDocumentCurrency(chosen,'NZD');
  assert.deepEqual(changed.lines.map(l=>l.currency),['NZD','EUR']);
  assert.deepEqual(changed.statedTotals,{NZD:'40.74'});
  assert.deepEqual(matchingCurrencies('dinar').map(([code])=>code),['KWD','BHD']);
});

test('a printed difference blocks until accepted, and the acceptance lapses when values change',()=>{
  const draft={defaultCurrency:'USD',statedTotals:{USD:'900'},lines:[row(1)],charges:[],resolvedWarnings:[]};
  const [difference]=financialDifferences(draft);
  assert.equal(difference.code,'DOCUMENT_TOTAL_MISMATCH');
  const accepted=acknowledgeDifference(draft,difference);
  assert.deepEqual(financialIssues(accepted),[]);
  assert.equal(financialIssues({...accepted,statedTotals:{USD:'950'}}).length,1);
});

test('incomplete values save, and a malformed one names its field',()=>{
  assert.equal(invalidDraftValue({lines:[row(1,{description:'',unitPrice:null,quantity:null})],charges:[],statedTotals:{}}),null);
  assert.equal(invalidDraftValue({lines:[row(1,{unitPrice:'$5'})],charges:[],statedTotals:{}}).label,'Unit price 1');
});

const converted=()=>({target:'quotation',fields:{supplierName:'S',currency:null},printedTotals:{total:'37.04'},warnings:[],lines:[
  {stableLineId:'a',item:'1',description:'DN25',quantity:'4',uom:'EA',unitPrice:'5.51',lineTotal:'22.04',quoteStatus:'Quoted'},
  {stableLineId:'b',item:'2',description:'Nipple pipe',quantity:'1',quoteStatus:'Unquoted'},
  {stableLineId:'c',item:'3',description:'Freight Cost',quantity:'1',unitPrice:'15',lineTotal:'15',quoteStatus:'Quoted'}],charges:[]});

test('converter edits combine split rows and move charges without counting twice, and restore exactly',()=>{
  const start=toModel(converted());
  assert.equal(isDirty(start,converted()),false);
  const combined=combineWithPrevious(start,'b');
  assert.equal(combined.lines[0].description,'DN25 Nipple pipe');
  assert.deepEqual(toPayload(combined).lines[0].mergedFrom,['b']);
  assert.equal(restoreLine(combined,'b').lines[0].description,'DN25');
  assert.equal(restoreLine(combined,'b').lines.length,3);
  const moved=moveToCharge(combined,'c');
  assert.deepEqual([moved.lines.length,moved.charges.length,moved.charges[0].kind,moved.charges[0].amount],[1,1,'freight','15']);
  const back=restoreLine(moved,'c');
  assert.deepEqual([back.lines.length,back.charges.length],[2,0]);
  assert.equal(isDirty(restoreLine(deleteLine(start,'a'),'a'),converted()),false);
  assert.equal(addLine(start).lines.at(-1).item,'4');
  const priced=setCurrency(start,'AUD');
  assert.equal(toPayload(priced).fields.currency,'AUD');
  assert.equal(toPayload(priced).lines[0].currency,null,'blank rows keep inheriting the document currency');
});

test('correcting a value clears both the template-cell notice and its item notice', () => {
  const warnings=[{code:'SOURCE_REVIEW',sourceOrder:null,message:'Supplier Quotation!B2: Supplier is required.'},
    {code:'SOURCE_REVIEW',sourceOrder:1,message:'Supplier Quotation!H10: UOM is required.'},
    {code:'SOURCE_REVIEW',sourceOrder:null,message:'Supplier Quotation!B5: Currency is required.'}];
  const draft={defaultCurrency:'',charges:[],statedTotals:{},warnings,lines:[row(1,{uom:null,currency:null,reviewConfirmed:false})]};
  assert.equal(activeWarnings(draft,'').length,3);
  const fixed={...setDocumentCurrency(draft,'AUD')};
  fixed.lines=[{...fixed.lines[0],reviewConfirmed:true,reviewStatus:'corrected'}];
  assert.deepEqual(activeWarnings(fixed,'Typed Supplier'),[]);
});

test('a printed total may include or leave out an alternative offer',()=>{
  const draft={defaultCurrency:'USD',statedTotals:{USD:'900'},charges:[],resolvedWarnings:[],lines:[
    {sourceOrder:1,description:'Valve',quantity:'1',unitPrice:'900',statedLineTotal:'900',currency:'USD'},
    {sourceOrder:2,description:'Optional kit',quantity:'1',unitPrice:'90',statedLineTotal:'90',currency:'USD',isAlternative:true}]};
  assert.deepEqual(financialIssues(draft),[]);
  assert.deepEqual(financialIssues({...draft,statedTotals:{USD:'990'}}),[]);
  assert.equal(financialIssues({...draft,statedTotals:{USD:'950'}}).length,1);
});
