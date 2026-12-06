import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewedExportPayload} from '../src/services/quotationExport.js';
import {mergeQuotationReview} from '../src/services/mergeQuotationReview.js';
import {activeWarnings,financialIssues,warningResolution} from '../src/services/quotationReviewState.js';

test('the export payload carries the reviewed header, products and unpriced charges',()=>{
 const draft={filename:'q.pdf',rfqReference:'RFQ-1',defaultCurrency:'AUD',vesselName:'MV Test',printedTotals:{subtotal:'20'},
  lines:[{sourceOrder:1,description:'Gasket',quantity:'2',unitPrice:'10',statedLineTotal:'20'}],
  charges:[{kind:'freight',amount:null,sourceEvidence:'Freight: TBA',sourcePage:1}],warnings:[]};
 const payload=reviewedExportPayload(draft,' Acme ');
 assert.equal(payload.supplierName,'Acme');
 assert.equal(payload.sourceRfqReference,'RFQ-1');
 assert.equal(payload.extractedDetails.printedTotals.subtotal,'20');
 assert.equal(payload.charges[0].amount,null);
});

test('a charge the review could not price is added empty and blocks completion',()=>{
 const baseline={lines:[],charges:[{kind:'tax',amount:'5'}],warnings:[]};
 const merged=mergeQuotationReview(baseline,{lines:[],warnings:[],charges:[
  {kind:'freight',amount:null,sourceEvidence:'Freight to follow',sourcePage:1},
  {kind:'tax',amount:null,sourceEvidence:'GST',sourcePage:1}]});
 assert.deepEqual(merged.charges.map(charge=>[charge.kind,charge.amount]),[['tax','5'],['freight',null]]);
 assert.match(financialIssues(merged).join(' '),/freight\) has no amount/);
});

test('reading notes can be settled by the buyer, and an unpriced charge clears once priced',()=>{
 const draft={lines:[],charges:[{kind:'freight',amount:null}],warnings:[{code:'UNPRICED_CHARGE',message:'The quotation says "Freight: TBA".'}]};
 assert.equal(activeWarnings(draft).length,1);
 assert.equal(activeWarnings({...draft,charges:[{kind:'freight',amount:'12'}]}).length,0);
 for(const code of ['OCR_REVIEW','LEGACY_DOC_REVIEW','ADDITIONAL_CHARGE_NOTE'])
  assert.equal(warningResolution({code,message:'Check it.'},draft).resolved,true,code);
});

test('pages or rows the reader never saw cannot be settled by the buyer and keep the fallback offered',()=>{
 const draft={lines:[],charges:[],warnings:[]};
 for(const code of ['OCR_PAGE_UNREAD','UNREAD_PRODUCT_ROWS']){
  const outcome=warningResolution({code,message:'Page 4 was not read.'},draft);
  assert.equal(outcome.resolved,false,code);
  assert.match(outcome.detail,/import template/);
 }
});
