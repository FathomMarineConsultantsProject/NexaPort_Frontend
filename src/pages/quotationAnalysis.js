const sourceSignature = workspace => JSON.stringify({
  items: workspace.items.map(item => [item.id,item.description,item.makerReference,item.impaCode,item.quantity,item.uom,item.specifications,item.notes,item.drawingPosition]),
  quotations: workspace.quotes.map(quote => [quote.quote_id, quote.revision_id]),
  lines: workspace.lines.map(line => [line.id, line.revision_id]),
});

export const ignoredMatch = match => match.status==='uncertain'&&match.reason?.startsWith('Ignored for now:');
export const needsMatchReview = match => !['matched','extra','alternative'].includes(match.status)&&!ignoredMatch(match);

export function reviewMatches(matches, linesById, supplierId, showAllSuppliers) {
  if (!supplierId||showAllSuppliers) return matches;
  return matches.filter(match=>linesById.get(match.quotationLineId)?.quote_id===supplierId);
}

export function assignedItemsForOffer(matches, offer, lines=[]) {
  // An approved alternative sits beside the genuine offer, so it does not occupy the item.
  const alternatives=new Set(lines.filter(line=>line.is_alternative).map(line=>line.id));
  return new Set(matches.filter(match=>match.quotationRevisionId===offer.quotationRevisionId&&!alternatives.has(match.quotationLineId)
    &&match.quotationLineId!==offer.quotationLineId&&match.status==='matched'&&match.requisitionItemId)
    .map(match=>match.requisitionItemId));
}

export function availableMatchItems(items, assigned, selection) {
  return items.filter(item=>item.id===selection||!assigned.has(item.id));
}

const normalized = value => String(value??'').normalize('NFKC').toLowerCase().trim();

export function searchMatchItems(items, query) {
  const terms=normalized(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return items;
  const compact=value=>normalized(value).replace(/[^\p{L}\p{N}]/gu,'');
  return items.filter(item=>{
    const codes=[item.impaCode,item.impa,item.makerReference,item.manufacturerReference,item.partNumber,item.model];
    const text=[item.clientItemNumber,item.description,item.notes,item.drawingPosition,item.component,...codes].map(normalized).join(' ');
    const identifiers=[...codes,item.description,item.notes].map(compact);
    return terms.every(term=>text.includes(term)||Boolean(compact(term)&&identifiers.some(code=>code.includes(compact(term)))));
  });
}

export async function analyzeQuotationComparison({requisitionId,currency,previous=null,dirtyIds=[],overrides={},selection=null,automationAttempts=null,cachedRates=null,requestKeyFor,onPersisted,onProgress},api){
  onProgress('Loading finalized quotations');
  const loaded=await api.getComparison(requisitionId);
  if(!loaded.quotes.length)throw new Error('Finalize at least one supplier quotation before comparing prices.');
  const sameSource=previous?.data&&sourceSignature(previous.data)===sourceSignature(loaded);
  if(dirtyIds.length&&(!sameSource||previous.data.matchRevision!==loaded.matchRevision))throw new Error('Quotation or match decisions changed. Reload the comparison before saving your corrections.');
  const edits=new Map(sameSource?previous.matches.filter(match=>dirtyIds.includes(match.quotationLineId)).map(match=>[match.quotationLineId,match]):[]);
  const decisions=loaded.matches.map(match=>{
    const edit=edits.get(match.quotationLineId);
    const current=edit?{...match,requisitionItemId:edit.requisitionItemId,status:edit.status,reason:edit.reason,unitConfirmed:Boolean(edit.unitConfirmed),reviewed:true,method:'manual'}:match;
    return {quotationRevisionId:current.quotationRevisionId,quotationLineId:current.quotationLineId,requisitionItemId:current.requisitionItemId,status:current.status,reason:current.reason,reviewed:!!current.reviewed||Boolean(current.method?.startsWith('manual')),...(current.unitConfirmed?{unitConfirmed:true}:{})};
  });
  let workspace=loaded,automation=null;
  const supplierId=selection?.onlySupplier?selection.quoteId:null;
  const targetLines=new Set(loaded.lines.filter(line=>!supplierId||line.quote_id===supplierId).map(line=>line.id));
  const signature=sourceSignature(loaded);
  const scopedAttempt=signature+':'+(supplierId||'all');
  const runAutomation=Boolean(automationAttempts&&loaded.matchingMode==='enabled'&&!edits.size&&
    !automationAttempts.has(scopedAttempt)&&!automationAttempts.has(signature+':all')&&
    loaded.matches.some(match=>targetLines.has(match.quotationLineId)&&match.status==='uncertain'&&!match.reviewed));
  if(!loaded.matchRevision||edits.size||runAutomation){
    onProgress(runAutomation?'Resolving unmatched products':'Saving confirmed matches');
    const autoResolve=runAutomation?{supplierId}:null;
    const fingerprint=JSON.stringify({source:signature,decisions,autoResolve});
    const saved=await api.saveComparisonMatches(requisitionId,{requestKey:requestKeyFor(fingerprint),decisions,
      ...(loaded.matchRevision?{expectedMatchRevision:loaded.matchRevision}:{}),...(autoResolve?{autoResolve}:{})});
    if(runAutomation)automationAttempts.add(scopedAttempt);
    automation=saved?.automation||null;
    workspace=await api.getComparison(requisitionId);
    if(!workspace.matchRevision)throw new Error('Saved matches are stale. Analyze the latest quotation revisions again.');
    for(const edit of edits.values()){
      const saved=workspace.matches.find(match=>match.quotationLineId===edit.quotationLineId);
      if(!saved||saved.requisitionItemId!==edit.requisitionItemId||saved.status!==edit.status||saved.reason!==edit.reason||!saved.reviewed||Boolean(saved.unitConfirmed)!==Boolean(edit.unitConfirmed))
        throw new Error('A manual match correction did not persist. Reload before continuing.');
    }
  }
  if(edits.size)onPersisted?.(workspace);
  const validItems=new Set(workspace.items.map(item=>item.id));
  const assignments=new Map(workspace.matches.filter(match=>match.status==='matched'&&!match.purchasingBlocker).map(match=>[match.quotationLineId,match.requisitionItemId]));
  const validOverrides=Object.fromEntries(Object.entries(overrides).filter(([itemId,lineId])=>validItems.has(itemId)&&assignments.get(lineId)===itemId));
  // An AUD pair saved before the default deduction has no pair record and is refreshed by an explicit analysis.
  const current=rate=>rate.quote===currency&&(rate.base===rate.quote||rate.base!=='AUD'&&rate.quote!=='AUD'||Boolean(rate.pair));
  const reusable=sameSource&&cachedRates?.length&&cachedRates.every(rate=>current(rate)&&(rate.override||!rate.stale&&Date.now()-Date.parse(rate.effectiveDate)<4*86400000));
  if(!reusable)onProgress('Refreshing exchange rates');
  let rates=cachedRates;
  if(!reusable){
    // A rate an administrator set for this comparison survives a refresh.
    const manual=new Map((cachedRates||[]).filter(rate=>rate.override&&current(rate)).map(rate=>[rate.base,rate]));
    rates=(await api.getComparisonRates(requisitionId,currency)).map(rate=>manual.get(rate.base)||rate);
  }
  onProgress('Calculating purchasing strategies');
  const preview=await api.previewComparison(requisitionId,{targetCurrency:currency,rates,overrides:validOverrides,...(selection?{selection}:{})});
  return {workspace,matches:workspace.matches,rates,preview,overrides:validOverrides,automation};
}

export const trimNumber = value => String(value??'').replace(/(\.\d*?[1-9])0{1,}$|\.0+$/,'$1').replace(/^(\d+\.\d)$/,'$10');
export const coversQuantity = (offer, allocation) => Number(offer.quantity)>=Number(allocation.requiredQuantity);
export const offerLabel = (offer, item) => `Select ${offer.supplier} ${offer.alternative?'alternative':'offer'} ${offer.originalCurrency} ${trimNumber(offer.originalUnitPrice)} for item ${item?.clientItemNumber}`;
export const printedTotals = quote => Object.entries(quote.printed_totals||{})
  .filter(([currency,amount])=>/^[A-Z]{3}$/.test(currency)&&amount!=null&&amount!=='')
  .map(([currency,amount])=>`${currency} ${Number(amount).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4})}`);

export function supplierHeadline(row) {
  if (!row.entries.length) return row.totalItems===1?'Item ready ✓':`All ${row.totalItems} items ready ✓`;
  return `${row.matched} of ${row.totalItems} ${row.totalItems===1?'item':'items'} matched`;
}
