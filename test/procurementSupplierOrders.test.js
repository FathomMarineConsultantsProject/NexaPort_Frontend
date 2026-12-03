import test from 'node:test';
import assert from 'node:assert/strict';
import {orderFailure,supplierOrderState} from '../src/pages/supplierOrders.js';

const accepted={id:'q2',revision_number:2,status:'issued',client_accepted_at:'2026-12-03T14:45:46Z'};
const order={id:'o',client_quote_revision_id:'q2'};

test('a saved acceptance of the issued revision is ready to generate',()=>{
  const state=supplierOrderState({revisions:[accepted],canPrepare:true});
  assert.deepEqual([state.label,state.canGenerate,state.issued.id],['Ready to generate supplier orders',true,'q2']);
  const viewer=supplierOrderState({revisions:[accepted],canPrepare:false});
  assert.equal(viewer.canGenerate,false);assert.match(viewer.message,/administrator or Procurement user/);
});

test('saved drafts replace the generate action',()=>{
  const state=supplierOrderState({revisions:[accepted],orders:[order],canPrepare:true});
  assert.deepEqual([state.label,state.canGenerate,state.current.length],['1 supplier order saved',false,1]);
});

test('a newer draft does not hide the accepted issued revision',()=>{
  const state=supplierOrderState({revisions:[{id:'q3',revision_number:3,status:'draft'},accepted],canPrepare:true});
  assert.equal(state.canGenerate,true);assert.equal(state.issued.id,'q2');
});

test('acceptance of an older revision is explained and never carried over',()=>{
  const state=supplierOrderState({revisions:[{id:'q3',revision_number:3,status:'issued'},accepted],orders:[order],canPrepare:true});
  assert.deepEqual([state.label,state.canGenerate,state.current.length],['Acceptance needed for the current revision',false,0]);
  assert.match(state.message,/Revision 2 was accepted.*revision 3 is now the issued quotation/);
  assert.equal(supplierOrderState({revisions:[{...accepted,client_accepted_at:null}]}).label,'Awaiting client acceptance');
});

test('a failed order lookup is not shown as awaiting acceptance',()=>{
  const state=supplierOrderState({revisions:[accepted],ordersError:'Request failed.',canPrepare:true});
  assert.deepEqual([state.label,state.canGenerate],['Saved supplier orders could not be loaded',true]);
});

test('failures say what blocked generation',()=>{
  assert.match(orderFailure({response:{data:{message:'Supplier A: the freight charge needs an amount in USD'}}}),/Supplier A.*USD\. No supplier orders were saved/);
  assert.match(orderFailure(new Error('Network Error')),/never duplicated/);
});
