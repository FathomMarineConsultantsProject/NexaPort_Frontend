import test from 'node:test';
import assert from 'node:assert/strict';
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
