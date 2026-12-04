import {quotation,requisitionItems} from './documents.js';

// Three invented suppliers: A omits two items and reverses the order, B quotes 25 in a workbook, C quotes all 40.
export function supplierQuotations() {
  const options = (letter, currency) => ({supplier: `Synthetic Supplier ${letter} (DEMO)`, reference: `SYN-${letter}-1`, currency});
  return [
    quotation(requisitionItems.filter(item => !['7', '19'].includes(item.number)).reverse(), options('A', 'USD')),
    quotation(requisitionItems.slice(0, 25), options('B', 'EUR')),
    quotation(requisitionItems, options('C', 'JPY')),
  ];
}
