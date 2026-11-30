import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmedEmailOffer,suggestQuotationRfqItem} from '../src/services/quotationEntry.js';
import {mergePastedQuotation,mergePastedRequisition} from '../src/services/pastedProcurementRecovery.js';

const incoming=(lineNumber,supplierLineId,description,quantity,sourceId)=>({
 lineNumber,supplierLineId,description,quantity,unit:'EA',sourcePage:1,sourceCells:[sourceId],
 sourceEvidence:'Pasted text '+sourceId+': '+description+' '+quantity+' EA',
});
const response=lines=>({pageCount:1,lines,warnings:[],charges:[],statedTotals:{},extractionMethod:'pasted-text-ai-v1'});

test('quote recovery keeps confirmed rows and original file while preserving separately numbered repeats',()=>{
 const original={sourceOrder:1,supplierLineNumber:'10',description:'Valve',quantity:'2',uom:'EA',reviewConfirmed:true};
 const baseline={filename:'original.pdf',sha256:'a'.repeat(64),lines:[original],warnings:[],charges:[]};
 const updated=mergePastedQuotation(baseline,response([
  incoming(1,'10','Valve','77','T1'),incoming(2,'11','Valve','3','T2'),incoming(2,'11','Valve','3','T2'),
 ]));
 assert.equal(updated.filename,baseline.filename);
 assert.equal(updated.sha256,baseline.sha256);
 assert.equal(updated.lines.length,2);
 assert.strictEqual(updated.lines[0],original);
 assert.equal(updated.lines[1].supplierLineNumber,'11');
 assert.equal(updated.lines[1].sourcePage,null);
 assert.equal(updated.lines[1].reviewConfirmed,false);
});

test('requisition recovery adds only sourced quantities and keeps manual edits',()=>{
 const original={id:'manual-row',clientItemNumber:'1',description:'Valve',quantity:'1',reviewStatus:'verified',sourceOrder:1};
 const baseline={sourceType:'pdf',items:[original],warnings:[],details:{clientCompany:'Verified buyer'}};
 const update=mergePastedRequisition(baseline,{...response([incoming(1,'1','Valve','4','T1'),incoming(2,'2','Strainer','2','T2')]),
  buyerName:'Different buyer',metadataEvidence:{buyerName:'Buyer: Different buyer'}});
 assert.equal(update.details.clientCompany,'Verified buyer');
 assert.strictEqual(update.items[0],original);
 assert.equal(update.items[1].description,'Strainer');
 assert.equal(update.items[1].sourceMethod,'text');
 assert.equal(update.items[1].reviewStatus,'needs_review');
});

test('same pasted source survives a shifted reference and preserves unnumbered repetitions',()=>{
 const row=(number, description, reference, anchor=number)=>({
  ...incoming(number,null,description,'2','T'+anchor),supplierPartNumber:reference,
  sourceEvidence:`PT${'a'.repeat(20)}:T${anchor} Pasted Valve AB-15 2 EA`,
 });
 const first=mergePastedQuotation({lines:[],warnings:[],charges:[]},response([
  row(1,'Valve AB-15',null), row(2,'Valve AB-15',null),
 ]));
 const baseline={...first,lines:[
  {...first.lines[0],description:'Manually edited',reviewStatus:'corrected',reviewConfirmed:true},
  first.lines[1],
 ]};
 const next=mergePastedQuotation(baseline,response([
  row(1,'Valve','AB-15'), row(2,'Valve','AB-15',3),
 ]));
 assert.equal(next.lines.length,2);
 assert.strictEqual(next.lines[0],baseline.lines[0]);
 assert.equal(next.lines[1].makerReference,'AB-15');
 assert.equal(mergePastedQuotation(next,response([row(1,'Valve','AB-15'),row(2,'Valve','AB-15',3)])).lines.length,2);
});

test('a locked row saved before source identities were added is matched by its citation',()=>{
 const row={description:'Manually edited',sourceOrder:1,reviewConfirmed:true,sourceEvidence:'Pasted text T8: Valve AB-15 2 EA'};
 const proposal={...incoming(1,null,'Valve','2','T8'),supplierPartNumber:'AB-15',
  sourceEvidence:`PT${'c'.repeat(20)}:T8 ${row.sourceEvidence}`};
 const next=mergePastedQuotation({lines:[row],warnings:[],charges:[]},response([proposal]));
 assert.deepEqual(next.lines,[row]);
});

test('cited email corrections update an unconfirmed offer and keep freight and commercial details',()=>{
 const existing={sourceOrder:1,description:'Motor coupling',makerReference:'BC-223',sourceEvidence:'PT0123456789abcdefabcd:T1 original estimate'};
 const incoming={lines:[{lineNumber:1,sourcePage:1,description:'Motor coupling',supplierPartNumber:'RC-440',
  replacesSupplierPartNumber:'BC-223',unit:'unit',quantity:null,unitPrice:'20',lineTotal:null,
  sourceEvidence:'PT0123456789abcdefabcd:T1 Correct product code RC-440'}],
  pageCount:1,warnings:[],statedTotals:{},currency:'AUD',extractionMethod:'pasted-text-ai-v1',
  commercialTerms:'GST exclusive. Dispatch is next week.',
  metadataEvidence:{commercialTerms:'Price AUD 20 plus GST per unit. Dispatch is next week.'},
  charges:[{kind:'freight',amount:'40',currency:'AUD',sourcePage:1,sourceCells:['T6','T7'],sourceEvidence:'The freight will be AUD 40 plus GST.'}]};
 const baseline={lines:[existing],warnings:[],charges:[],commercialTerms:'Payment: net 30'};
 const quote=mergePastedQuotation(baseline,incoming);
 assert.equal(quote.lines.length,1);
 assert.equal(quote.lines[0].makerReference,'RC-440');
 assert.equal(quote.lines[0].unitPrice,'20');
 assert.equal(quote.lines[0].quantity,undefined);
 assert.deepEqual(quote.charges.map(c=>[c.kind,c.amount,c.currency]),[['freight','40','AUD']]);
 assert.match(quote.commercialTerms,/net 30[\s\S]*GST exclusive[\s\S]*next week/);
 assert.equal(mergePastedQuotation(quote,incoming).charges.length,1);
 assert.equal(mergePastedQuotation({...baseline,manualCommercialTerms:true,lines:[{...existing,reviewConfirmed:true}]},incoming).lines[0].makerReference,'BC-223');
 assert.equal(mergePastedQuotation({...baseline,manualCommercialTerms:true},incoming).commercialTerms,baseline.commercialTerms);
});

test('unknown quoted description suggests an RFQ item without inventing quantity or treating a replacement as exact',()=>{
 const offer={supplierPartNumber:'XY-222',replacesSupplierPartNumber:'AB-111',quantity:null,
  unit:'unit',unitPrice:'20',currency:'AUD',sourceEvidence:'PT0123456789abcdefabcd:T1 Offered code XY-222'};
 const item={clientItemNumber:'7',makerReference:'AB 111',description:'Pressure gauge',quantity:'4',uom:'ASSY'};
 const response={lines:[],pageCount:1,warnings:[],statedTotals:{},currency:'AUD',unlinkedOffer:offer};
 const draft=mergePastedQuotation({lines:[],charges:[],warnings:[]},response);
 assert.deepEqual(draft.lines,[]);
 const suggestion=suggestQuotationRfqItem(draft.unlinkedOffer,[item]);
 assert.equal(suggestion.basis,'original reference');
 assert.equal(suggestQuotationRfqItem(offer,[item,{...item,clientItemNumber:'9'}]),null);
 const pending=confirmedEmailOffer(draft,item);
 assert.equal(pending.lines[0].quantity,null);
 const confirmed=confirmedEmailOffer(draft,item,true).lines[0];
 assert.equal(confirmed.quantity,'4');
 assert.equal(confirmed.uom,'unit');
 assert.equal(confirmed.isAlternative,true);
 assert.equal(confirmed.makerReference,'XY-222');
 assert.match(confirmed.sourceEvidence,/Quantity confirmed from RFQ/);
});
