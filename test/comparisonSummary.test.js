import test from 'node:test';
import assert from 'node:assert/strict';
import {chargeName,formatCents,formatMoney,offerFigures,recommendation,selectionSummary,supplierColumn} from '../src/pages/comparisonSummary.js';

const ITEMS=[['i1','Gate valve DN50','2'],['i2','Pump seal kit','3'],['i3','Spiral wound gasket DN100','10'],['i4','Deep groove bearing 6208','4']];
const cost=(price,qty)=>(Math.round(Number(price)*Number(qty)*100)/100).toFixed(2);
const offer=(quoteId,item,qty,price,extra={})=>({lineId:`${quoteId}-${item}`,quoteId,itemId:item,quantity:String(qty),uom:'EA',
  originalCurrency:'AUD',originalUnitPrice:price,convertedCost:extra.cost??cost(price,Math.min(qty,Number(ITEMS.find(i=>i[0]===item)[2]))),eligible:true,state:'ready',alternative:false,...extra});
const allocations=offers=>ITEMS.map(([id,,qty])=>({itemId:id,requiredQuantity:qty,offers:offers.filter(o=>o.itemId===id)}));
const quote=(id,name,charges,printed)=>({quote_id:id,supplier_name:name,charges_json:charges,printed_totals:printed?{AUD:printed}:{}});
const lineOf=o=>({id:o.lineId,quote_id:o.quoteId,unit_price:o.originalUnitPrice,quantity:o.quantity});
const charge=(kind,amount)=>({kind,amount,currency:'AUD'});

// The 4-product, 3-supplier example from the production check.
const A=[offer('A','i1',2,'100'),offer('A','i2',3,'45.50'),offer('A','i3',10,'8.25')];
const B=[offer('B','i1',2,'95'),offer('B','i2',3,'48'),offer('B','i3',10,'8'),offer('B','i4',4,'20')];
const C=[offer('C','i1',2,'90'),offer('C','i3',10,'7.50'),offer('C','i4',4,'19')];
const quotes=[quote('A','Supplier A',[charge('discount','19.00'),charge('freight','40.00'),charge('tax','44.00')],'484.00'),
  quote('B','Supplier B',[charge('freight','25.00'),charge('tax','51.90')],'570.90'),
  quote('C','Supplier C',[charge('freight','20.00'),charge('tax','35.10')],'386.10')];
const all=[...A,...B,...C],lines=all.map(lineOf),alloc=allocations(all);
const names=id=>ITEMS.find(i=>i[0]===id)[1];
const columns=()=>quotes.map(q=>supplierColumn({quote:q,lines,allocations:alloc,currency:'AUD',itemName:names}));

test('each supplier column totals its goods, discount, freight and tax once',()=>{
  const [a,b,c]=columns();
  assert.deepEqual([b.goods,b.freight,b.tax,b.discount,b.total],[49400,2500,5190,0,57090]);
  assert.equal(b.complete,true);assert.equal(b.verified,true);assert.equal(b.printedDiffers,false);
  // A and C each leave one product out: no total is given, so an incomplete offer cannot look cheapest.
  assert.equal(a.complete,false);assert.equal(a.total,null);assert.equal(a.goods,41900);assert.equal(a.discount,1900);
  assert.deepEqual(a.missing.map(row=>[row.name,row.reason]),[['Deep groove bearing 6208','Not quoted']]);
  assert.equal(c.total,null);assert.deepEqual(c.missing.map(row=>row.name),['Pump seal kit']);
});

test('a complete supplier whose charges are known is recommended, with the reason and the incomplete suppliers',()=>{
  const result=recommendation(columns(),'AUD');
  assert.equal(result.kind,'supplier');assert.equal(result.supplier,'Supplier B');assert.equal(result.total,57090);
  assert.match(result.reason,/every item at the required quantity/);
  assert.equal(result.notes.length,2);assert.match(result.notes[0],/Supplier A is incomplete.*Deep groove bearing 6208 \(not quoted\)/);
});

test('a mixed selection applies tax and discount only to a supplier bought in full',()=>{
  const chosen=new Set(['C-i1','C-i3','C-i4','A-i2']);
  const mix=['A','C'].map(id=>supplierColumn({quote:quotes.find(q=>q.quote_id===id),lines,allocations:alloc,currency:'AUD',chosen,itemName:names}));
  const [a,c]=mix;
  assert.equal(c.verified,true);assert.equal(c.total,38610);
  assert.equal(a.verified,false);assert.equal(a.goods,13650);assert.equal(a.total,17650);
  assert.deepEqual(a.held,['discount AUD 19.00','GST / tax AUD 44.00']);
  const summary=selectionSummary(mix,'AUD');
  assert.equal(summary.total,56260);assert.equal(summary.confirmed,false);
  assert.deepEqual(summary.held,['Supplier A: discount AUD 19.00','Supplier A: GST / tax AUD 44.00']);
  assert.deepEqual(summary.assumed,['Supplier A: freight AUD 40.00']);
});

test('nothing is recommended when every complete supplier has unconfirmed charges, and the reason is given',()=>{
  const open=quotes.map(q=>q.quote_id==='B'?{...q,charges_json:[charge('freight','25.00'),{kind:'tax',amount:null,currency:'AUD'}]}:q);
  const cols=open.map(q=>supplierColumn({quote:q,lines,allocations:alloc,currency:'AUD',itemName:names}));
  const result=recommendation(cols,'AUD');
  assert.equal(result.kind,'unconfirmed');assert.match(result.blockers[0],/Supplier B.*charges need confirming/);assert.equal(result.best,undefined);
  assert.equal(cols.find(c=>c.supplier==='Supplier B').verified,false);
});

test('a cheaper complete supplier with unconfirmed charges stops the recommendation of a dearer verified one',()=>{
  const cheap=[offer('D','i1',2,'50'),offer('D','i2',3,'20'),offer('D','i3',10,'5'),offer('D','i4',4,'10')];
  const withD=[...all,...cheap],q=[...quotes,quote('D','Supplier D',[{kind:'freight',amount:null,currency:'AUD'}])];
  const cols=q.map(x=>supplierColumn({quote:x,lines:withD.map(lineOf),allocations:allocations(withD),currency:'AUD',itemName:names}));
  const result=recommendation(cols,'AUD');
  assert.equal(result.kind,'unconfirmed');assert.match(result.blockers[0],/Supplier D covers every item and may cost less/);assert.equal(result.best.supplier,'Supplier B');
});

test('an insufficient quantity is stated, not priced, and keeps the supplier incomplete',()=>{
  const short=[offer('S','i1',1,'10',{cost:'10.00'}),offer('S','i2',3,'5'),offer('S','i3',10,'1'),offer('S','i4',4,'1')];
  const column=supplierColumn({quote:quote('S','Supplier S',[]),lines:short.map(lineOf),allocations:allocations(short),currency:'AUD',itemName:names});
  assert.equal(column.complete,false);assert.equal(column.total,null);
  assert.equal(column.missing[0].reason,'Only 1 of 2 EA offered');assert.match(recommendation([column],'AUD').notes[0],/only 1 of 2 EA offered/);
  assert.equal(recommendation([column],'AUD').kind,'none');
});

test('a price that is missing or needs confirmation is described by its state and never read as zero',()=>{
  const pending=[offer('P','i1',2,null,{eligible:false,state:'price_missing',message:'Price missing',convertedCost:null}),offer('P','i2',3,'5'),offer('P','i3',10,'1'),offer('P','i4',4,'1')];
  const column=supplierColumn({quote:quote('P','Supplier P',[]),lines:pending.filter(o=>o.originalUnitPrice).map(lineOf),allocations:allocations(pending),currency:'AUD',itemName:names});
  assert.equal(column.complete,false);assert.equal(column.total,null);
  assert.deepEqual(column.missing.map(row=>row.reason),['Price missing']);
  assert.equal(formatMoney('AUD',null),'—');
});

test('line totals state how they were calculated',()=>{
  const figures=offerFigures(A[0],alloc[0],'AUD');
  assert.deepEqual([figures.offeredText,figures.unitPrice,figures.lineTotal,figures.basis],['2 EA','AUD 100.00','AUD 200.00','2 × AUD 100.00']);
  const converted=offerFigures({...A[0],originalCurrency:'USD',convertedCost:'310.00'},alloc[0],'AUD');
  assert.equal(converted.basis,'Converted to AUD for 2');
});

test('a printed total that differs from the calculated total is flagged',()=>{
  const column=supplierColumn({quote:{...quotes[1],printed_totals:{AUD:'560.00'}},lines,allocations:alloc,currency:'AUD',itemName:names});
  assert.equal(column.printedDiffers,true);assert.equal(column.printed,56000);assert.equal(column.total,57090);
});

test('a 100-product comparison adds up exactly and names the single recommended supplier',()=>{
  const count=100,many=Array.from({length:count},(_,i)=>({id:`p${i+1}`,qty:1+i%5}));
  const build=(id,markup)=>many.map(({id:item,qty})=>({lineId:`${id}-${item}`,quoteId:id,itemId:item,quantity:String(qty),uom:'EA',originalCurrency:'AUD',
    originalUnitPrice:(10+markup).toFixed(2),convertedCost:cost(10+markup,qty),eligible:true,state:'ready',alternative:false}));
  const X=build('X',0),Y=build('Y',1),Z=build('Z',0).slice(0,99);
  const everything=[...X,...Y,...Z],alloc100=many.map(({id,qty})=>({itemId:id,requiredQuantity:String(qty),offers:everything.filter(o=>o.itemId===id)}));
  const qs=[quote('X','Supplier X',[charge('freight','60.00'),charge('tax','1821.00')]),quote('Y','Supplier Y',[charge('freight','50.00')]),quote('Z','Supplier Z',[])];
  const cols=qs.map(q=>supplierColumn({quote:q,lines:everything.map(lineOf),allocations:alloc100,currency:'AUD'}));
  const goodsX=many.reduce((n,{qty})=>n+qty*1000,0)/100*1;
  assert.equal(cols[0].goods,many.reduce((n,{qty})=>n+qty*1000,0));
  assert.equal(cols[0].total,cols[0].goods+6000+182100);
  assert.equal(cols[2].complete,false);assert.equal(cols[2].missing.length,1);
  const result=recommendation(cols,'AUD');
  assert.equal(result.kind,'supplier');assert.equal(result.supplier,'Supplier Y'); // lowest total: Y goods + 50 freight
  assert.ok(goodsX>0);
});

test('plain wording and consistent formatting',()=>{
  assert.equal(chargeName('tax'),'GST / tax');assert.equal(chargeName('discount'),'Discount');
  assert.equal(formatCents('AUD',123456),'AUD 1,234.56');assert.equal(formatMoney('AUD','7.5'),'AUD 7.50');
});
