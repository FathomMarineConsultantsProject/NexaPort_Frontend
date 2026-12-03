import test from 'node:test';
import assert from 'node:assert/strict';
import {changedMessage,reviewChoices,snapshotChoices,splitDifference} from '../src/pages/comparisonProgress.js';

const line=(id,price)=>({id,quote_id:'q'+id,supplier_name:'Supplier '+id,description:'Filter',quantity:'1',uom:'EA',currency:'AUD',unit_price:price});
const workspace=lines=>({items:[{id:'i1',clientItemNumber:'1'}],lines,matches:lines.map(l=>({quotationLineId:l.id,requisitionItemId:'i1',status:'matched'}))});

test('an unchanged choice is restored and a changed or withdrawn one is named',()=>{
  const saved=snapshotChoices(workspace([line('a','40'),line('b','45')]),{i1:'b'});
  assert.deepEqual(reviewChoices(saved,workspace([line('a','40'),line('b','45')])),{kept:{i1:'b'},changed:[]});
  for(const next of [workspace([line('a','40'),line('b','47')]),workspace([line('a','40')]),{...workspace([line('b','45')]),matches:[]}]){
    const result=reviewChoices(saved,next);
    assert.deepEqual(result.kept,{});
    assert.match(changedMessage(result.changed),/Review item 1: the offer you chose from Supplier b/);
  }
});

test('the split states what it saves or costs against the cheapest complete supplier',()=>{
  const total=value=>({available:true,total:value});
  assert.equal(splitDifference(total('105.00'),total('135.00'),'AUD'),'Saves AUD 30.00 against the cheapest complete supplier.');
  assert.equal(splitDifference(total('150.00'),total('140.00'),'AUD'),'Costs AUD 10.00 more than the cheapest complete supplier.');
  assert.equal(splitDifference(total('900'),total('900'),'JPY'),'Same total as the cheapest complete supplier.');
  assert.equal(splitDifference(total('105.00'),undefined,'AUD'),'No single supplier covers every item.');
});
