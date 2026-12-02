import test from 'node:test';
import assert from 'node:assert/strict';
import {warningResolution,rowValidationErrors} from '../src/services/quotationReviewState.js';
import {storedQuotationDraft} from '../src/services/quotationEntry.js';

const quoted=(sourceOrder,unitPrice='0')=>({sourceOrder,description:'Seal',quantity:'2',uom:'EA',
 currency:'JPY',quoteStatus:'Quoted',unitPrice,statedLineTotal:unitPrice==='0'?'0':null,
 lineDiscount:null,reviewStatus:'validated',reviewConfirmed:true});

test('legacy document warning resolves after confirmed rows without a reason',()=>{
 const warning={code:'SOURCE_REVIEW',message:'Saved workbook: Missing product field',sourceOrder:null};
 const draft={defaultCurrency:'JPY',lines:[quoted(1),quoted(2)],warnings:[warning]};
 assert.deepEqual(warningResolution(warning,draft),{resolved:true,action:'revalidated'});
 assert.equal(warningResolution(warning,{...draft,lines:[{...draft.lines[0],reviewConfirmed:false}]}).sourceOrder,1);
});

test('mixed errors keep quoted missing price distinct from zero and unquoted',()=>{
 const warning={code:'LINE_REVIEW',message:'Quantity is missing',sourceOrder:1,field:'quantity'};
 const draft={defaultCurrency:'JPY',lines:[{...quoted(1,null),quantity:'2'},quoted(2),
  {...quoted(3,null),quoteStatus:'Unquoted',statedLineTotal:null}],warnings:[warning]};
 assert.equal(warningResolution(warning,draft).resolved,true);
 assert.ok(rowValidationErrors(draft.lines[0],'JPY').includes('Enter a valid unit price'));
 assert.equal(rowValidationErrors(draft.lines[1],'JPY').length,0);
 assert.equal(rowValidationErrors(draft.lines[2],'JPY').length,0);
});

test('existing-format unfinalized draft retains a source exception on reopen',()=>{
 const warning={code:'SOURCE_REVIEW',message:'Saved workbook: Missing product field',sourceOrder:null};
 const draft=storedQuotationDraft({quote:{id:'q',supplier_name:'Example'},revisions:[{
  id:'r',revision_number:1,status:'draft',extracted_details_json:{templateLines:{1:{quoteStatus:'Quoted'}}},
  warnings_json:[warning],resolved_warnings_json:[],stated_totals_json:{},
  charges_json:[{kind:'delivery',printedKind:'freight',buyerOverride:true,amount:'12',currency:'JPY',sourceEvidence:'Inland Delivery JPY'}],
 }],lines:[{id:'l',source_order:1,description:'Seal',quantity:'2',uom:'EA',currency:'JPY',
  unit_price:'0',stated_line_total:'0',review_status:'validated',review_confirmed:true}]});
 assert.equal(draft.warnings.length,1);
 assert.equal(warningResolution(draft.warnings[0],draft).resolved,true);
 assert.deepEqual([draft.charges[0].kind,draft.charges[0].printedKind,draft.charges[0].buyerOverride],
  ['delivery','freight',true]);
});
