import {useState} from 'react';
import {availableMatchItems,assignedItemsForOffer,coversQuantity,offerLabel,printedTotals,supplierHeadline,trimNumber} from './quotationAnalysis';

const itemName=item=>[item?.clientItemNumber&&'Item '+item.clientItemNumber,item?.description].filter(Boolean).join(' · ');
// The product name without the specification that follows it.
const shortName=text=>String(text||'').split(/[,;(]|\bmodel\b/i)[0].trim()||text;
const quotedPrice=line=>line?.unit_price?(line.currency||'')+' '+trimNumber(line.unit_price)+' per '+(line.uom||'unit'):'No price';

// The decisions available for one entry of the supplier review.
export function ReviewPanel({entry,workspace,matches,busy,onSave,Picker,renderEditor}){
 const match=matches.find(row=>row.quotationLineId===entry.lineId),line=workspace.lines.find(row=>row.id===entry.lineId);
 const [itemId,setItemId]=useState(match?.requisitionItemId||entry.itemId||match?.suggestedItemId||null);
 const [status,setStatus]=useState(''),[checked,setChecked]=useState('');
 const item=workspace.items.find(row=>row.id===itemId),original=workspace.items.find(row=>row.id===entry.itemId);
 if(!match||!line)return <div className="supplier-review-panel"><p>{original?itemName(original)+' has no offer from this supplier.':'No offer to review.'}</p>{renderEditor?.(null,original)}</div>;
 const alternative=match.status==='alternative'||line.is_alternative===true;
 const taken=Boolean(itemId&&!alternative&&assignedItemsForOffer(matches,match,workspace.lines).has(itemId));
 // Linking a product that conflicts with the evidence needs an explicit acknowledgement first.
 const conflicting=Boolean(itemId&&(match.status==='conflict'&&itemId===(match.requisitionItemId||match.suggestedItemId||entry.itemId)||match.candidates?.find(row=>row.itemId===itemId)?.conflict));
 const save=async(change)=>{setStatus('saving');setStatus(await onSave(match,change)?'saved':'')};
 const link={status:alternative?'alternative':'matched',requisitionItemId:itemId,unitConfirmed:false,
  reason:conflicting?'Conflict reviewed and item selected by buyer':itemId===match.requisitionItemId&&match.status==='matched'?match.reason:'Item selected by buyer'};
 const unit=entry.state==='confirm_unit',approval=entry.state==='alternative_approval';
 const needsPicker=['check_match','choose_item','conflict'].includes(entry.state);
 return <div className="supplier-review-panel">
  <p><strong>Quoted</strong> {line.description} · {trimNumber(line.quantity)} {line.uom} · {quotedPrice(line)}</p>
  {entry.matched&&entry.explanation&&<p className="supplier-review-tick">✓ {shortName(original?.description)} {/^Matched /.test(entry.explanation)?entry.explanation.replace(/^M/,'m'):'· '+entry.explanation}</p>}
  {entry.detail&&<p>{entry.detail}</p>}
  {unit&&<button type="button" className="intake-primary" disabled={busy} onClick={()=>save({status:'matched',requisitionItemId:match.requisitionItemId,unitConfirmed:true,reason:match.reason})}>
   Yes, 1 {line.uom||'quoted unit'} supplies 1 {original?.uom||'requested unit'}</button>}
  {approval&&<button type="button" className="intake-primary" disabled={busy} onClick={()=>save({status:'matched',requisitionItemId:match.requisitionItemId,unitConfirmed:false,reason:'Alternative approved by buyer'})}>Approve this alternative</button>}
  {needsPicker&&<div className="supplier-review-pick">
   <span>Original item</span>
   <Picker line={line} items={alternative?workspace.items:availableMatchItems(workspace.items,assignedItemsForOffer(matches,match,workspace.lines),itemId)} value={itemId} onChange={value=>{setItemId(value);setStatus('');setChecked('')}} disabled={busy}/>
   {conflicting&&<label className="supplier-review-check"><input type="checkbox" checked={checked===itemId} disabled={busy} onChange={event=>setChecked(event.target.checked?itemId:'')}/> I checked the difference and this offer supplies the requested item</label>}
   <button type="button" className="intake-primary" disabled={busy||!itemId||taken||conflicting&&checked!==itemId} onClick={()=>save(link)}>{match.soleItem&&itemId===match.suggestedItemId?'Confirm this item':'Save selection'}</button>
   {taken&&<small>Another offer in this quotation already covers that item.</small>}
   {item&&<small>{itemName(item)} · {trimNumber(item.quantity)} {item.uom}</small>}
  </div>}
  {['price_missing','pack','partial','discount','conflict'].includes(entry.state)&&<p><a href="#received-quotations">Open the received quotation</a> to correct it.</p>}
  {['price_missing','pack','discount'].includes(entry.state)&&renderEditor?.(match,original)}
  <div className="comparison-review-controls">
   <button type="button" disabled={busy} onClick={()=>save({status:'uncertain',requisitionItemId:match.requisitionItemId||null,unitConfirmed:false,reason:'Excluded from purchasing selection'})}>Do not use this offer</button>
   {status==='saving'&&<small role="status">Saving…</small>}{status==='saved'&&<small role="status">Saved</small>}
  </div>
 </div>;
}

export default function SupplierReview({review,single,openKey,onToggle,panel}){
 const attention=review.filter(row=>row.entries.length);
 if(single&&!attention.length)return null;
 return <section className="supplier-review" aria-labelledby="supplier-review-title">
  <h3 id="supplier-review-title">Supplier review</h3>
  {review.map(row=><div className="supplier-review-supplier" key={row.quoteId}>
   <p className="supplier-review-headline"><strong>{row.supplier}</strong> — {supplierHeadline(row)}</p>
   {row.entries.length>0&&<ul>{row.entries.map(entry=>{
    const key=row.quoteId+':'+(entry.lineId||entry.itemId);
    const expandable=Boolean(entry.lineId),open=openKey===key||single&&expandable&&row.entries.length===1;
    return <li key={key}>
     <div className="supplier-review-entry">
      <span>{entry.matched&&<b aria-label="Product matched">✓ </b>}{entry.itemNumber?'Item '+entry.itemNumber+' · ':''}{entry.description} — <em>{entry.message}</em></span>
      {expandable&&<button type="button" aria-expanded={open} onClick={()=>onToggle(open?'':key)}>Review</button>}
     </div>
     {entry.state==='confirm_unit'&&entry.detail&&!open&&<small>{entry.detail}</small>}
     {open&&panel(entry)}
    </li>;
   })}</ul>}
  </div>)}
 </section>;
}

export function PriceTable({workspace,preview,currency,single,busy,onChoose,onReview}){
 const review=workspace.review||[];
 return <div className="comparison-price-sheet"><div className="comparison-price-head"><h3>{single?workspace.quotes[0].supplier_name+' prices':'Prices by supplier'}</h3>
  <p>Choose the offer to buy. Supplier charges are added once to the total.</p></div>
  <div className="intake-table-wrap"><table className={single?'comparison-single':undefined}>
   <thead><tr><th>Original item</th>{workspace.quotes.map(quote=><th key={quote.quote_id}>{quote.supplier_name}{printedTotals(quote).map(total=><small key={total}>Printed quotation total {total}</small>)}</th>)}</tr></thead>
   <tbody>{preview.allocations.map(allocation=>{
    const item=workspace.items.find(row=>row.id===allocation.itemId);
    return <tr key={allocation.itemId}>
     <td><strong>{item?.clientItemNumber} · {item?.description}</strong><small>Requested {trimNumber(allocation.requiredQuantity)} {item?.uom}</small></td>
     {workspace.quotes.map(quote=>{
      const offers=(allocation.offers||[]).filter(offer=>offer.quoteId===quote.quote_id);
      const pending=review.find(row=>row.quoteId===quote.quote_id)?.entries.find(entry=>entry.itemId===allocation.itemId);
      return <td key={quote.quote_id} data-supplier={quote.supplier_name}>
       {offers.map(offer=>{
        const selectable=offer.eligible&&coversQuantity(offer,allocation),selected=allocation.selectedLineId===offer.lineId;
        return <label key={offer.lineId} className={'comparison-offer'+(selected?' selected':'')}>
         <input type="radio" name={'offer-'+allocation.itemId} aria-label={offerLabel(offer,item)} checked={selected} disabled={busy||!selectable} onChange={()=>onChoose(allocation.itemId,offer.lineId)}/>
         <span><strong>{offer.originalCurrency} {trimNumber(offer.originalUnitPrice)||'—'} <small>per {offer.uom||'unit'}</small></strong>
          <small>{offer.alternative?'Optional alternative':'Offer'} · {offer.description}</small>
          {offer.matched&&<small className={offer.alternative?undefined:'supplier-review-tick'}>{offer.alternative?'':'✓ '}{offer.explanation}</small>}
          {offer.convertedCost&&offer.originalCurrency!==currency&&<small>{currency} {offer.convertedCost} for {trimNumber(allocation.requiredQuantity)}</small>}
          {offer.state!=='ready'&&<small className="comparison-offer-state">{offer.message} <button type="button" onClick={event=>{event.preventDefault();onReview(quote.quote_id,offer.lineId)}}>Review</button></small>}
          {offer.leadTime&&<small>Lead time {offer.leadTime}</small>}
         </span>
        </label>;
       })}
       {!offers.length&&<span className="comparison-price-state">{pending?.message||'Not selected'}{pending?.lineId&&<> <button type="button" onClick={()=>onReview(quote.quote_id,pending.lineId)}>Review</button></>}</span>}
      </td>;
     })}
    </tr>;
   })}</tbody>
  </table></div>
 </div>;
}
