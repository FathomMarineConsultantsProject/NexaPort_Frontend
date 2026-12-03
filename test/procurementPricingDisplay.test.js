import test from 'node:test';
import assert from 'node:assert/strict';
import {loadFailure,policyMessage,rateRow,validMarkup,validRate,withRate} from '../src/pages/pricingDisplay.js';
import {analyzeQuotationComparison} from '../src/pages/quotationAnalysis.js';

const usd={base:'USD',quote:'AUD',rate:'1.587301587302',effectiveDate:new Date().toISOString().slice(0,10),stale:false,override:false,
  pair:{currency:'USD',publishedRate:'0.660000000000',deduction:'0.030000000000',defaultRate:'0.630000000000',effectiveRate:'0.630000000000'}};

test('an exchange-rate row reads as 1 AUD in the foreign currency',()=>{
  const row=rateRow(usd);
  assert.deepEqual([row.published,row.deduction,row.used,row.example,row.editLabel,row.status],
    ['1 AUD = 0.66 USD','0.03 USD per AUD','1 AUD = 0.63 USD','USD 63 = AUD 100','1 AUD buys ___ USD','Automatic rate']);
  assert.equal(rateRow(withRate(usd,'0.64')).used,'1 AUD = 0.64 USD');
  assert.equal(rateRow(withRate(usd,'0.64')).status,'Manual rate');
  const reverse=rateRow({...usd,base:'AUD',quote:'USD',rate:'0.630000000000'});
  assert.deepEqual([reverse.used,reverse.editLabel],['1 AUD = 0.63 USD','1 AUD buys ___ USD']);
  const yen=rateRow({...usd,base:'JPY',pair:{...usd.pair,currency:'JPY',publishedRate:'106.680000000000',effectiveRate:'106.650000000000'}});
  assert.equal(yen.example,'JPY 10665 = AUD 100');
});

test('blocked, older and non-AUD rates are described without inventing a deduction',()=>{
  const blocked=rateRow({...usd,rate:null,blocked:true,pair:{...usd.pair,publishedRate:'0.020000000000',effectiveRate:null,defaultRate:null}});
  assert.equal(blocked.blocked,true);assert.match(blocked.used,/No rate/);
  const old=rateRow({base:'USD',quote:'AUD',rate:'1.515151515152',effectiveDate:'2026-01-05'});
  assert.deepEqual([old.used,old.published],['1 AUD = 0.66 USD','Not recorded']);assert.match(old.deduction,/before the 0.03/);
  const other=rateRow({base:'USD',quote:'EUR',rate:'0.920000000000',effectiveDate:'2026-01-05'});
  assert.deepEqual([other.used,other.deduction],['1 USD = 0.92 EUR','None for this currency pair']);
});

test('input checks and pricing messages',()=>{
  assert.deepEqual(['0.64','0','-1','','1e3','.5'].map(validRate),[true,false,false,false,false,false]);
  assert.deepEqual(['0','15','500','500.1','-1','15.00001'].map(validMarkup),[true,true,true,false,false,false]);
  assert.match(policyMessage({policy:null}),/No organization pricing policy/);
  assert.match(loadFailure({response:{status:403}}),/permission/);
  assert.match(loadFailure({response:{status:503,data:{code:'POLICY_LOOKUP_FAILED'}}}),/could not be loaded/);
});

test('reanalysis keeps an administrator rate and refreshes a rate saved before the deduction',async()=>{
  const workspace={items:[{id:'i'}],quotes:[{quote_id:'q',revision_id:'r'}],lines:[{id:'l',revision_id:'r'}],matchRevision:'m',
    matches:[{quotationLineId:'l',quotationRevisionId:'r',requisitionItemId:'i',status:'matched'}]};
  let fetched=0,used;
  const api={getComparison:async()=>structuredClone(workspace),getComparisonRates:async()=>{fetched++;return [usd]},previewComparison:async(_id,body)=>{used=body.rates;return {}}};
  const input={requisitionId:'r',currency:'AUD',requestKeyFor:()=>'key',onProgress:()=>{}};
  const previous={data:structuredClone(workspace),matches:workspace.matches};
  const manual={...withRate(usd,'0.64'),effectiveDate:'2026-01-05'};
  await analyzeQuotationComparison({...input,previous,cachedRates:[manual]},api);
  assert.equal(fetched,0);assert.equal(used[0].pair.effectiveRate,'0.64');
  await analyzeQuotationComparison({...input,cachedRates:[manual]},api);
  assert.equal(fetched,1);assert.equal(used[0].pair.effectiveRate,'0.64');
  await analyzeQuotationComparison({...input,previous,cachedRates:[{base:'USD',quote:'AUD',rate:'1.515151515152',effectiveDate:usd.effectiveDate}]},api);
  assert.equal(fetched,2);assert.equal(used[0].pair.effectiveRate,'0.630000000000');
});
