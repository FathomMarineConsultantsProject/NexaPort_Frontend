// Offer choices that are not yet finalized are kept in this browser, so a reload does not replace them with defaults.
const key=requisitionId=>`np_comparison_progress:${requisitionId}`;
const signature=line=>JSON.stringify([line.quote_id,line.description,line.quantity,line.uom,line.currency,line.unit_price]);
const store=()=>{try{return globalThis.localStorage||null}catch{return null}};

export function snapshotChoices(workspace,overrides){
  const lines=new Map((workspace?.lines||[]).map(line=>[line.id,line]));
  return Object.fromEntries(Object.entries(overrides||{}).filter(([,lineId])=>lines.has(lineId))
    .map(([itemId,lineId])=>[itemId,{lineId,signature:signature(lines.get(lineId)),supplier:lines.get(lineId).supplier_name}]));
}

// A choice survives only while the same offer, unchanged, is still matched to the same item.
export function reviewChoices(choices,workspace){
  const lines=new Map((workspace?.lines||[]).map(line=>[line.id,line]));
  const assigned=new Map((workspace?.matches||[]).filter(match=>match.status==='matched'&&!match.purchasingBlocker).map(match=>[match.quotationLineId,match.requisitionItemId]));
  const kept={},changed=[];
  for(const [itemId,choice] of Object.entries(choices||{})){
    const item=(workspace?.items||[]).find(value=>value.id===itemId);
    if(!item)continue;
    const line=lines.get(choice.lineId);
    if(line&&signature(line)===choice.signature&&assigned.get(line.id)===itemId)kept[itemId]=line.id;
    else changed.push({itemId,itemNumber:item.clientItemNumber,supplier:choice.supplier});
  }
  return {kept,changed};
}

export const changedMessage=changed=>changed.length?changed.map(row=>`Review item ${row.itemNumber}: the offer you chose from ${row.supplier} changed or is no longer matched.`).join(' '):'';

export function readProgress(requisitionId){
  try{return JSON.parse(store()?.getItem(key(requisitionId))||'null')}catch{return null}
}
export function writeProgress(requisitionId,comparisonId,workspace,overrides){
  try{store()?.setItem(key(requisitionId),JSON.stringify({comparisonId:comparisonId||null,choices:snapshotChoices(workspace,overrides)}));return Boolean(store())}catch{return false}
}
export function clearProgress(requisitionId){try{store()?.removeItem(key(requisitionId))}catch{/* storage is unavailable */}}

// Compares a split with the cheapest single supplier in the currency's own printed precision.
export function splitDifference(split,single,currency){
  if(!split?.available)return '';
  if(!single?.available)return 'No single supplier covers every item.';
  const places=(String(split.total).split('.')[1]||'').length,scale=10**places;
  const difference=Math.round(Number(split.total)*scale)-Math.round(Number(single.total)*scale);
  if(!difference)return 'Same total as the cheapest complete supplier.';
  const amount=`${currency} ${(Math.abs(difference)/scale).toFixed(places)}`;
  return difference<0?`Saves ${amount} against the cheapest complete supplier.`:`Costs ${amount} more than the cheapest complete supplier.`;
}
