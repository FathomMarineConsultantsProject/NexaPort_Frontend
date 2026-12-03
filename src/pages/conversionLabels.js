export const fieldLabels = {
  clientReference:'Requisition reference', vesselName:'Vessel', imoNumber:'IMO number', deliveryPort:'Delivery port',
  requiredDeliveryDate:'Required delivery date', deliveryInstructions:'Delivery instructions', documentDate:'Document date',
  clientCompany:'Client company', flag:'Vessel flag', requestCategory:'Request category', priority:'Priority', title:'Request title',
  supplierName:'Supplier', quotationReference:'Quotation reference', rfqReference:'RFQ reference', quotationDate:'Quotation date',
  expiryDate:'Valid until', currency:'Currency', incoterms:'Incoterms', paymentTerms:'Payment terms', taxBasis:'Tax basis',
  buyerName:'Buyer',
};
export const fieldId = (owner,key) => 'cv-field-' + String(owner).replace(/[^A-Za-z0-9_-]/g,'_') + '-' + key;

export function warningTarget(warning,draft) {
  if (warning.stableLineId) return fieldId(warning.stableLineId,warning.field || 'description');
  if (warning.field === 'subtotal' || warning.field === 'total') return fieldId('totals',warning.field);
  if (!draft.lines.length && /product/i.test(warning.message || '')) return fieldId('doc','items');
  return fieldId('doc',warning.field && warning.field in draft.fields ? warning.field : Object.keys(draft.fields)[0]);
}
