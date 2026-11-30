import test from 'node:test';
import assert from 'node:assert/strict';
import {addQuotationRow,directQuotationDraft} from '../src/services/quotationEntry.js';
import {structuredQuotationPayload} from '../src/services/structuredQuotationPayload.js';
import {rowValidationErrors} from '../src/services/quotationReviewState.js';

test('file-free entry serializes only reviewed quotation fields and the source kind',()=>{
 const draft=addQuotationRow(directQuotationDraft('pasted'));
 draft.clipboard='Full clipboard is transient';
 draft.rawAiResponse={private:'never persisted'};
 const payload=structuredQuotationPayload(draft,{supplierName:'Supplier',requestKey:'key',finalize:false});
 assert.equal(payload.sourceKind,'pasted');
 for(const field of ['filename','sha256','byteSize','mimeType','clipboard','rawAiResponse'])assert.ok(!(field in payload),field);
 assert.equal(payload.lines[0].sourceEvidence,'Manual quotation product');
});

test('manually quoted prices can reconcile without inventing a printed extension',()=>{
 const draft=addQuotationRow(directQuotationDraft('manual'));
 const priced={...draft.lines[0],description:'Valve',quantity:'2',uom:'EA',unitPrice:'12.50',currency:'AUD'};
 assert.deepEqual(rowValidationErrors(priced,'AUD'),[]);
 assert.match(rowValidationErrors({...priced,statedLineTotal:'5'},'AUD').join(' '),/does not reconcile/);
 assert.match(rowValidationErrors({...priced,unitPrice:''},'AUD').join(' '),/valid unit price/);
});
