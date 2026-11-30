import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeQuotationComparison,assignedItemsForOffer,availableMatchItems,needsMatchReview,reviewMatches,searchMatchItems} from '../src/pages/quotationAnalysis.js';

const workspace=()=>({items:[{id:'item-1'}],quotes:[{quote_id:'supplier',revision_id:'finalized-revision'}],lines:[{id:'line-1',revision_id:'finalized-revision'}],matches:[{quotationRevisionId:'finalized-revision',quotationLineId:'line-1',requisitionItemId:'item-1',status:'matched',method:'automatic',reason:'IMPA and item number',score:100}],matchRevision:null});
test('one analysis persists safe matches once, fetches FX, and previews after refresh',async()=>{
 let current=workspace(),saves=0,rateCalls=0,previews=0;const stages=[];
 const api={getComparison:async()=>structuredClone(current),saveComparisonMatches:async(_id,body)=>{saves++;assert.equal(body.decisions[0].status,'matched');current.matchRevision='saved-match-revision'},getComparisonRates:async()=>{rateCalls++;return [{base:'EUR',quote:'AUD',rate:'1.7'}]},previewComparison:async(_id,body)=>{previews++;assert.equal(current.matchRevision,'saved-match-revision');assert.equal(body.rates[0].base,'EUR');assert.deepEqual(body.overrides,{'item-1':'line-1'});return {strategies:{single:[],split:{available:false}}}}};
 const input={requisitionId:'local-requisition',currency:'AUD',overrides:{'item-1':'line-1'},requestKeyFor:()=> 'stable-request-key',onProgress:stage=>stages.push(stage)};
 const first=await analyzeQuotationComparison(input,api);
 assert.equal(first.workspace.matchRevision,'saved-match-revision');assert.equal(saves,1);
 await analyzeQuotationComparison({...input,previous:{data:first.workspace,matches:first.matches}},api);
 assert.equal(saves,1);assert.equal(rateCalls,2);assert.equal(previews,2);
 assert.deepEqual(stages.slice(0,4),['Loading finalized quotations','Saving confirmed matches','Refreshing exchange rates','Calculating purchasing strategies']);
});

test('manual correction survives reanalysis and stale source is rejected',async()=>{
 let current=workspace(),saved;
 current.matchRevision='prior-match-revision';current.matches[0]={...current.matches[0],status:'uncertain',requisitionItemId:null,method:'review'};
 const previous=structuredClone(current),edited={...previous.matches[0],status:'matched',requisitionItemId:'item-1',method:'manual',reviewed:true};
 const api={getComparison:async()=>structuredClone(current),saveComparisonMatches:async(_id,body)=>{saved=body.decisions[0];current.matchRevision='corrected-revision';current.matches[0]=edited},getComparisonRates:async()=>[],previewComparison:async()=>({allocations:[]})};
 const input={requisitionId:'local-requisition',currency:'AUD',previous:{data:previous,matches:[edited]},dirtyIds:['line-1'],requestKeyFor:()=> 'stable-key',onProgress:()=>{}};
 const result=await analyzeQuotationComparison(input,api);
 assert.equal(saved.requisitionItemId,'item-1');assert.equal(saved.reviewed,true);assert.equal(result.workspace.matchRevision,'corrected-revision');
 current.quotes[0].revision_id='new-finalized-revision';
 await assert.rejects(analyzeQuotationComparison(input,api),/Quotation or match decisions changed/);
});

test('no finalized supplier quotation gives an actionable error',async()=>{
 await assert.rejects(analyzeQuotationComparison({requisitionId:'r',currency:'AUD',requestKeyFor:()=> 'key',onProgress:()=>{}},{getComparison:async()=>({...workspace(),quotes:[]})}),/Finalize at least one supplier quotation/);
});

test('review defaults to the preferred supplier and can show all',()=>{
 const rows=[{quotationLineId:'preferred',status:'matched'},{quotationLineId:'other',status:'conflict'}];
 const lines=new Map([['preferred',{quote_id:'a'}],['other',{quote_id:'b'}]]);
 assert.deepEqual(reviewMatches(rows,lines,'a',false).filter(needsMatchReview),[]);
 assert.deepEqual(reviewMatches(rows,lines,'a',true).filter(needsMatchReview),[rows[1]]);
 assert.deepEqual(reviewMatches(rows,lines,'',false),rows);
});

test('item availability follows local assignments in the same quotation revision',()=>{
 const items=['1','2','3','4'].map(id=>({id}));
 const editing={quotationLineId:'edit',quotationRevisionId:'a',status:'matched',requisitionItemId:'1'};
 const used={quotationLineId:'used',quotationRevisionId:'a',status:'matched',requisitionItemId:'2'};
 const other={...used,quotationLineId:'another',quotationRevisionId:'b',requisitionItemId:'3'};
 const alt={...used,quotationLineId:'alt',status:'alternative',requisitionItemId:'4'};
 const options=rows=>availableMatchItems(items,assignedItemsForOffer(rows,editing),editing.requisitionItemId).map(item=>item.id);
 assert.deepEqual(options([editing,used,other,alt]),['1','3','4']);
 assert.deepEqual(options([editing,{...used,status:'uncertain',requisitionItemId:null},other,alt]),['1','2','3','4']);
 const editingAlt={...alt,requisitionItemId:'2'};
 assert.ok(availableMatchItems(items,assignedItemsForOffer([used,editingAlt],editingAlt),'2').some(item=>item.id==='2'));
});

test('search finds item numbers, description, IMPA and manufacturer references',()=>{
 const item={id:'i',clientItemNumber:'24',description:'Stainless swing check valve',impaCode:'67 39 01',makerReference:'AX-0042'};
 const items=[item,{id:'other',clientItemNumber:'18',description:'Pump'}];
 for(const query of ['24','swing valve','673901','67 39 01','ax0042','AX-0042'])assert.deepEqual(searchMatchItems(items,query),[item],query);
 assert.deepEqual(searchMatchItems(items,'unknown'),[]);
});

test('continuation discards an allocation override when its offer was unassigned',async()=>{
 const initial=workspace();
 initial.matchRevision='saved';
 const cleared={...initial.matches[0],status:'uncertain',requisitionItemId:null,reason:'Manual match cleared'};
 let current=initial,saves=0;
 const api={
  getComparison:async()=>current,
  saveComparisonMatches:async(_id,body)=>{saves++;assert.equal(body.decisions[0].requisitionItemId,null);current={...initial,matchRevision:'saved-2',matches:[{...cleared,reviewed:true}]}},
  getComparisonRates:async()=>[],
  previewComparison:async(_id,body)=>{assert.deepEqual(body.overrides,{});return {allocations:[]}},
 };
 const result=await analyzeQuotationComparison({requisitionId:'r',currency:'AUD',previous:{data:initial,matches:[cleared]},
  dirtyIds:['line-1'],overrides:{'item-1':'line-1'},requestKeyFor:()=> 'key',onProgress:()=>{}},api);
 assert.equal(saves,1);
 assert.equal(result.matches[0].requisitionItemId,null);
});

test('Choose Supplier scopes product recovery and preview, while Analyze & Compare can still review all suppliers',async()=>{
 const current=workspace();
 current.matchingMode='enabled';current.matchRevision='prior';
 current.quotes=[{quote_id:'A',revision_id:'revision-a'},{quote_id:'B',revision_id:'revision-b'}];
 current.lines=[{id:'a',quote_id:'A',revision_id:'revision-a'},{id:'b',quote_id:'B',revision_id:'revision-b'}];
 current.matches=current.lines.map(line=>({status:'uncertain',quotationLineId:line.id,quotationRevisionId:line.revision_id,reviewed:false}));
 const saves=[],previews=[];
 const api={getComparison:async()=>structuredClone(current),saveComparisonMatches:async(_id,body)=>{saves.push(body);return {automation:{accepted:0}}},
  getComparisonRates:async()=>[],previewComparison:async(_id,body)=>{previews.push(body.selection);return {allocations:[]}}};
 const input={requisitionId:'r',currency:'AUD',requestKeyFor:()=> 'key',onProgress:()=>{},automationAttempts:new Set()};
 const selection={strategy:'single',quoteId:'A',onlySupplier:true};
 await analyzeQuotationComparison({...input,selection},api);
 await analyzeQuotationComparison({...input,selection},api);
 await analyzeQuotationComparison(input,api);
 assert.deepEqual(saves.map(save=>save.autoResolve),[{supplierId:'A'},{supplierId:null}]);
 assert.deepEqual(previews,[selection,selection,undefined]);
});
