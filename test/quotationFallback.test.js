import {mergeQuotationReview,missedRows} from '../src/services/mergeQuotationReview.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {completedTemplateProblem,conversionFailure,fallbackState,hasBuyerEdits,analysedDraft,conversionHelp,worthAnalysing} from '../src/services/quotationFallback.js';
import {activeWarnings,financialDifferences,warningResolution} from '../src/services/quotationReviewState.js';
import {classifySummaryLabel} from '../src/services/summaryLabels.js';
import {extractSupplierQuotation} from '../src/workers/quotationNormalize.js';

const row={sourceOrder:1,description:'Widget',quantity:'4',uom:'EACH',unitPrice:'42.14',statedLineTotal:'168.56',reviewStatus:'validated',sourceEvidence:'row'};
const draft=changes=>({filename:'quote.pdf',extractionMethod:'column-table-v1',defaultCurrency:'AUD',statedTotals:{AUD:'185.42'},printedTotals:{subtotal:'168.56'},
 charges:[{kind:'tax',amount:'16.86',currency:'AUD'}],warnings:[],lines:[row],...changes});

test('a complete conversion that adds up needs no fallback',()=>{
 assert.equal(fallbackState({sourceName:'quote.pdf',failure:'',draft:draft()}),null);
});

test('failures, empty results and uncertain money offer the fallback',()=>{
 const failed=fallbackState({sourceName:'quote.pdf',failure:conversionFailure({code:'ECONNABORTED',message:'timeout of 115000ms exceeded'}),draft:draft({filename:'other.pdf'})});
 assert.equal(failed.failed,true);assert.match(failed.reasons[0],/too long/);assert.match(failed.reasons[1],/not from quote\.pdf/);
 assert.match(fallbackState({sourceName:'quote.pdf',draft:draft({lines:[]})}).title,/No products/);
 assert.match(fallbackState({sourceName:'quote.pdf',draft:draft({defaultCurrency:''})}).reasons.join(),/currency/i);
 const wrongTax=draft({charges:[{kind:'tax',amount:'168.56',currency:'AUD'}],statedTotals:{AUD:'337.12'}});
 assert.ok(financialDifferences(wrongTax).some(item=>item.code==='TAX_AMOUNT_REVIEW'));
 assert.match(fallbackState({sourceName:'quote.pdf',draft:wrongTax}).reasons.join(),/amounts need checking/);
 assert.match(fallbackState({sourceName:'scan.jpg',draft:draft({filename:'scan.jpg'})}).reasons.join(),/cannot save/);
});

test('service errors are explained without hiding useful server messages',()=>{
 assert.match(conversionFailure({response:{status:502,data:{message:'Hosted Python extraction failed'}}}),/error or an incomplete response/);
 assert.match(conversionFailure({message:'Network Error'}),/could not reach/);
 assert.equal(conversionFailure({response:{status:422,data:{message:'Choose another file'}}}),'Choose another file');
 assert.match(conversionFailure(Error('Backend PDF extraction returned an incomplete response')),/incomplete/);
});

test('only a filled import template is accepted as the completed upload',()=>{
 assert.match(completedTemplateProblem({extractionMethod:'column-table-v1',lines:[row]},'x.xlsx'),/not a completed/);
 assert.match(completedTemplateProblem({extractionMethod:'nexaport-workbook-v1',lines:[]},'x.xlsx'),/no products/);
 assert.equal(completedTemplateProblem({extractionMethod:'nexaport-workbook-v1',lines:[row]},'x.xlsx'),'');
 assert.equal(hasBuyerEdits(draft()),false);assert.equal(hasBuyerEdits(draft({lines:[{...row,reviewStatus:'corrected'}]})),true);
});

test('the browser reader never takes an excluding-tax total as tax',()=>{
 assert.equal(classifySummaryLabel('TOTAL EX GST'),'subtotal');
 const cells=values=>({type:'spreadsheet_row',text:values.join(' | '),location:{sheetName:'S',rowIndex:cells.row=(cells.row||0)+1},
  metadata:{cells:values.map((value,index)=>({address:String.fromCharCode(65+index)+cells.row,displayedValue:value,empty:!value}))}});
 const parsed=extractSupplierQuotation({fileType:'xlsx',extractionMethod:'csv',blocks:[cells(['Description','Qty','UOM','Unit Price','Line Total']),
  cells(['Widget','4','EACH','42.14','168.56']),{type:'paragraph',text:'TOTAL EX GST AUD 168.56'}]});
 assert.deepEqual((parsed.charges||[]).filter(charge=>charge.kind==='tax'),[]);
});

test('doubts recorded in a completed template stay visible until the buyer clears them',()=>{
 const notes=[{code:'SOURCE_NOTE',sourceOrder:1,message:'Supplier Quotation!F10: Description read from a poor scan'},
  {code:'SOURCE_NOTE',sourceOrder:null,message:'Supplier Quotation!B5: Currency symbol missing'},
  {code:'SOURCE_REVIEW',sourceOrder:1,message:'Supplier Quotation!L10: Supplier subtotal looks different'},
  {code:'SOURCE_REVIEW',sourceOrder:1,message:'Supplier Quotation!G10: Qty must be a positive number.'}];
 const imported=draft({extractionMethod:'nexaport-workbook-v1',warnings:notes});
 assert.deepEqual(activeWarnings(imported),notes.slice(0,3),'only the satisfied field check clears itself');
 assert.deepEqual(warningResolution(notes[1],imported),{resolved:true,action:'acknowledged'});
});

test('an amount the AI could not confirm stays out of the figures but reaches the buyer',()=>{
 const notice={code:'UNCONFIRMED_AMOUNT',message:'The AI read a freight amount of AUD 40.00 that Nexaport could not confirm.'};
 const baseline=draft({lines:[],charges:[],printedTotals:{},statedTotals:{},warnings:[]});
 const merged=mergeQuotationReview(baseline,draft({charges:[],printedTotals:{},warnings:[notice]}));
 assert.deepEqual(merged.warnings,[notice]);assert.deepEqual(merged.charges,[]);
 assert.equal(activeWarnings(merged).length,1);
 assert.equal(activeWarnings({...merged,resolvedWarnings:[]}).length,1);
 assert.equal(warningResolution(notice,merged).action,'acknowledged');
 assert.equal(mergeQuotationReview(merged,draft({warnings:[notice]})).warnings.length,1);
});

test('a failed read is analysed once; rejected files and timeouts are not',()=>{
 assert.equal(worthAnalysing({response:{status:422,data:{code:'NO_QUOTATION_LINES'}}},'pdf'),true);
 assert.equal(worthAnalysing({response:{status:422,data:{code:'INVALID_NEXAPORT_WORKBOOK'}}},'xlsx'),false);
 assert.equal(worthAnalysing({response:{status:413,data:{}}},'pdf'),false);
 assert.equal(worthAnalysing({code:'ECONNABORTED'},'pdf'),false);
 assert.equal(worthAnalysing({response:{status:422,data:{}}},'eml'),false);
});

test('an analysed quotation replaces an empty reading of the same file',()=>{
 const draft=analysedDraft({lines:[],filename:'a.pdf',sha256:'x',supplierName:'',quoteId:null,quotationDate:''},
  {lines:[{sourceOrder:1}],supplierName:'Example',quotationDate:'2026-12-04',warnings:[{code:'SOURCE_REVIEW'}]});
 assert.equal(draft.filename,'a.pdf');
 assert.equal(draft.supplierName,'Example');
 assert.equal(draft.quotationDate,'2026-12-04');
 assert.equal(draft.warnings.length,1);
});

test('rows missed by a partial reading are added only when every row read is accounted for',()=>{
 const read={sourceOrder:1,description:'Gate valve',quantity:'2',unitPrice:'100'};
 const more={sourceOrder:2,description:'Seal kit',quantity:'1',unitPrice:'50',sourceEvidence:'row'};
 const added=missedRows({lines:[read]},{lines:[{...read},more]});
 assert.deepEqual(added.map(row=>[row.sourceOrder,row.description,row.reviewConfirmed]),[[2,'Seal kit',false]]);
 assert.deepEqual(missedRows({lines:[read]},{lines:[{...read,unitPrice:'99'},more]}),[]);
 const merged=mergeQuotationReview({lines:[read],warnings:[],charges:[]},{lines:[{...read},more],charges:[]});
 assert.equal(merged.lines.length,2);
 assert.ok(merged.warnings.some(warning=>warning.code==='AI_ADDED_ROW'));
});

test('the converter offers recovery only when the backend supports it',()=>{
 const record={supportsQuotationRecovery:true,filename:'a.pdf',turns:[{reply:'No readable product rows were found.'}],draft:null};
 assert.equal(conversionHelp(record,'quotation').failed,true);
 assert.equal(conversionHelp({...record,supportsQuotationRecovery:undefined},'quotation'),null);
 assert.equal(conversionHelp(record,'request'),null);
 assert.equal(conversionHelp({...record,draft:{target:'quotation',aiPending:true,lines:[{}],blockers:[]}},'quotation').failed,false);
 assert.equal(conversionHelp({...record,draft:{target:'quotation',lines:[{}],blockers:[]}},'quotation'),null);
});

test('unread pages open the fallback and name how many were missed',()=>{
 const draft={filename:'scan.pdf',lines:[{...row}],defaultCurrency:'AUD',charges:[],
  warnings:[{code:'OCR_PAGE_UNREAD',message:'Page 3 was not read.'},{code:'OCR_PAGE_UNREAD',message:'Page 4 was not read.'}]};
 const state=fallbackState({sourceName:'scan.pdf',failure:'',draft});
 assert.equal(state.attention,true);
 assert.ok(state.reasons.some(reason=>/2 pages were not read/.test(reason)&&/cannot be finalized/.test(reason)));
});
