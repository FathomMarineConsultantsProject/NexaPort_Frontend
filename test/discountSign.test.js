import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeLocalQuotation} from '../src/services/localQuotationExtraction.js';

const result=charges=>({pageCount:1,warnings:[],statedTotals:{total:'90.00'},currency:'AUD',charges,
 lines:[{lineNumber:1,sourcePage:1,sourceEvidence:'row',description:'Valve',quantity:'1',unit:'EA',unitPrice:'100.00',lineTotal:'100.00'}]});

test('a discount printed with a minus sign stays on the review screen as a deduction',()=>{
 const [discount]=normalizeLocalQuotation(result([{kind:'discount',amount:'-10.00',currency:'AUD'}])).charges;
 assert.equal(discount.amount,'10.00');
});

test('other negative charges are not silently made positive',()=>{
 const [freight]=normalizeLocalQuotation(result([{kind:'freight',amount:'-10.00',currency:'AUD'}])).charges;
 assert.equal(freight.amount,null);
});
