const sourceSignature = workspace => JSON.stringify({
  items: workspace.items.map(item => item.id),
  quotations: workspace.quotes.map(quote => [quote.quote_id, quote.revision_id]),
  lines: workspace.lines.map(line => [line.id, line.revision_id]),
});

export const ignoredMatch = match => match.status==='uncertain'&&match.reason?.startsWith('Ignored for now:');
export const needsMatchReview = match => !['matched','extra','alternative'].includes(match.status)&&!ignoredMatch(match);

export function reviewMatches(matches, linesById, supplierId, showAllSuppliers) {
  if (!supplierId||showAllSuppliers) return matches;
  return matches.filter(match=>linesById.get(match.quotationLineId)?.quote_id===supplierId);
}

export function assignedItemsForOffer(matches, offer) {
  return new Set(matches.filter(match=>match.quotationRevisionId===offer.quotationRevisionId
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
    const codes=[item.impaCode,item.impa,item.makerReference,item.manufacturerReference,item.partNumber];
    const text=[item.clientItemNumber,item.description,...codes].map(normalized).join(' ');
    const identifiers=codes.map(compact);
    return terms.every(term=>text.includes(term)||Boolean(compact(term)&&identifiers.some(code=>code.includes(compact(term)))));
  });
}

export async function analyzeQuotationComparison({requisitionId,currency,previous=null,dirtyIds=[],overrides={},selection=null,requestKeyFor,onProgress},api){
  onProgress('Loading finalized quotations');
  const loaded=await api.getComparison(requisitionId);
  if(!loaded.quotes.length)throw new Error('Finalize at least one supplier quotation before comparing prices.');
  const sameSource=previous?.data&&sourceSignature(previous.data)===sourceSignature(loaded);
  if(dirtyIds.length&&(!sameSource||previous.data.matchRevision!==loaded.matchRevision))throw new Error('Quotation or match decisions changed. Reload the comparison before saving your corrections.');
  const edits=new Map(sameSource?previous.matches.filter(match=>dirtyIds.includes(match.quotationLineId)).map(match=>[match.quotationLineId,match]):[]);
  const decisions=loaded.matches.map(match=>{
    const edit=edits.get(match.quotationLineId);
    const current=edit?{...match,requisitionItemId:edit.requisitionItemId,status:edit.status,reason:edit.reason,reviewed:true,method:'manual'}:match;
    return {quotationRevisionId:current.quotationRevisionId,quotationLineId:current.quotationLineId,requisitionItemId:current.requisitionItemId,status:current.status,reason:current.reason,reviewed:!!current.reviewed||current.method==='manual'};
  });
  let workspace=loaded;
  if(!loaded.matchRevision||edits.size){
    onProgress('Saving safe matches');
    const fingerprint=JSON.stringify({source:sourceSignature(loaded),decisions});
    await api.saveComparisonMatches(requisitionId,{requestKey:requestKeyFor(fingerprint),decisions});
    workspace=await api.getComparison(requisitionId);
    if(!workspace.matchRevision)throw new Error('Saved matches are stale. Analyze the latest quotation revisions again.');
    for(const edit of edits.values()){
      const saved=workspace.matches.find(match=>match.quotationLineId===edit.quotationLineId);
      if(!saved||saved.requisitionItemId!==edit.requisitionItemId||saved.status!==edit.status||saved.reason!==edit.reason||!saved.reviewed)
        throw new Error('A manual match correction did not persist. Reload before continuing.');
    }
  }
  const validItems=new Set(workspace.items.map(item=>item.id));
  const assignments=new Map(workspace.matches.filter(match=>match.status==='matched'&&!match.purchasingBlocker).map(match=>[match.quotationLineId,match.requisitionItemId]));
  const validOverrides=Object.fromEntries(Object.entries(overrides).filter(([itemId,lineId])=>validItems.has(itemId)&&assignments.get(lineId)===itemId));
  onProgress('Refreshing published FX rates');
  const rates=await api.getComparisonRates(requisitionId,currency);
  onProgress('Calculating purchasing strategies');
  const preview=await api.previewComparison(requisitionId,{targetCurrency:currency,rates,overrides:validOverrides,...(selection?{selection}:{})});
  return {workspace,matches:workspace.matches,rates,preview,overrides:validOverrides};
}
