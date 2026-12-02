const DETAIL_FIELDS = {
  documentType: 'Document type', buyerName: 'Buyer', issuerName: 'Issuer', vesselName: 'Vessel',
  imoNumber: 'IMO', shipReference: 'Ship reference', deliveryDate: 'Delivery date',
  purchaseOrderReference: 'Purchase order reference', requisitionReference: 'Requisition reference',
  customerReference: 'Customer reference',
  issuerContact: 'Issuer contact', buyerContact: 'Buyer contact', deliveryInstructions: 'Delivery instructions',
  requestedDelivery: 'Requested delivery', destinationPort: 'Destination port', paymentTerms: 'Payment terms',
  incoterms:'Incoterms', taxBasis:'Tax basis',
};
const TOTAL_FIELDS = {
  subtotal: 'Printed subtotal', gst: 'Printed GST', tax: 'Printed tax', includedTax: 'Tax included in printed total',
  shipping: 'Printed freight', handling: 'Printed handling', discount: 'Printed discount', total: 'Printed total',
};

export function extractedDetailsForSave(draft) {
  const details = {};
  for (const key of Object.keys(DETAIL_FIELDS)) {
    if (typeof draft[key] === 'string' && draft[key].trim()) details[key] = draft[key].trim().slice(0, 500);
  }
  for (const [field, limit] of [['printedTotals', 30], ['totalEvidence', 300]]) {
    details[field] = Object.fromEntries(Object.entries(draft[field] || {})
      .filter(([key, value]) => key in TOTAL_FIELDS && typeof value === 'string' && value.length <= limit));
  }
  const templateLines = (draft.lines || []).filter(row => row.stableLineId || row.quoteStatus || row.packBasis || row.alternativeNotes || row.supplierNotes || row.buyerNotes);
  if (templateLines.length) details.templateLines = Object.fromEntries(templateLines.map(row => [
    row.sourceOrder,{stableLineId:row.stableLineId,quoteStatus:row.quoteStatus,
      packBasis:row.packBasis,alternativeNotes:row.alternativeNotes,
      supplierNotes:row.supplierNotes,buyerNotes:row.buyerNotes},
  ]));
  return details;
}

export function visibleDocumentDetails(draft) {
  return [...Object.entries(DETAIL_FIELDS).map(([key, label]) => [label, draft[key]]),
    ...Object.entries(TOTAL_FIELDS).map(([key, label]) => [label, draft.printedTotals?.[key]])]
    .filter(([, value]) => value != null && value !== '');
}
