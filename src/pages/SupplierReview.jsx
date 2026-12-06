import {useState} from 'react';
import {availableMatchItems,assignedItemsForOffer,coversQuantity,offerLabel,supplierHeadline,trimNumber} from './quotationAnalysis';
import {columnsFor,formatCents,offerFigures} from './comparisonSummary';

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

export function PriceTable({workspace,preview,currency,single,busy,onChoose,onReview,rates=[],recommendedId=''}){
 const review=workspace.review||[];
 const columns=columnsFor({workspace,preview,currency,rates}),columnOf=id=>columns.find(column=>column.quoteId===id);
 const row=(label,hint,cell,className)=><tr className={'comparison-summary-row'+(className?' '+className:'')}>
  <th scope="row">{label}{hint&&<small>{hint}</small>}</th>{workspace.quotes.map(quote=><td key={quote.quote_id} data-supplier={quote.supplier_name}>{cell(columnOf(quote.quote_id))}</td>)}</tr>;
 const none=<span className="comparison-none">None quoted</span>;
 return <div className="comparison-price-sheet"><div className="comparison-price-head"><h3>{single?workspace.quotes[0].supplier_name+' prices':'Prices by supplier'}</h3>
  <p>Each row is one product you asked for. Each column is one supplier. Unit price is the price of one unit; line total is the price for the quantity you need.</p></div>
  <div className={'intake-table-wrap'+(preview.allocations.length>8?' comparison-scroll':'')}><table className={'comparison-grid'+(single?' comparison-single':'')} style={{'--comparison-suppliers':workspace.quotes.length}}>
   <thead><tr><th scope="col">Product you asked for</th>{workspace.quotes.map(quote=>{
    const column=columnOf(quote.quote_id);
    return <th scope="col" key={quote.quote_id}><span className="comparison-supplier">{quote.supplier_name}</span>
     {column.complete&&column.total!==null&&<span className="comparison-head-total">{column.basis==='whole offer'?'Total':'Estimated total'} <b>{formatCents(currency,column.total)}</b></span>}
     {recommendedId===quote.quote_id&&<span className="comparison-badge recommended">Recommended: lowest complete total</span>}
     {!column.complete&&<span className="comparison-badge incomplete">Incomplete: {column.missing.length} {column.missing.length===1?'product':'products'} not covered</span>}
     {column.complete&&!column.verified&&<span className="comparison-badge attention">Charges need confirming</span>}
    </th>;})}</tr></thead>
   <tbody>{preview.allocations.map(allocation=>{
    const item=workspace.items.find(entry=>entry.id===allocation.itemId);
    return <tr key={allocation.itemId}>
     <th scope="row"><strong>{item?.clientItemNumber} · {item?.description}</strong><small>You need {trimNumber(allocation.requiredQuantity)} {item?.uom}</small></th>
     {workspace.quotes.map(quote=>{
      const offers=(allocation.offers||[]).filter(offer=>offer.quoteId===quote.quote_id);
      const pending=review.find(entry=>entry.quoteId===quote.quote_id)?.entries.find(entry=>entry.itemId===allocation.itemId);
      const state=pending?.message||'Not quoted',declined=/not quoted/i.test(state);
      return <td key={quote.quote_id} data-supplier={quote.supplier_name}>
       {offers.map(offer=>{
        const selectable=offer.eligible&&coversQuantity(offer,allocation),selected=allocation.selectedLineId===offer.lineId,figures=offerFigures(offer,allocation,currency);
        return <label key={offer.lineId} className={'comparison-offer'+(selected?' selected':'')+(selectable?'':' unavailable')}>
         <input type="radio" name={'offer-'+allocation.itemId} aria-label={offerLabel(offer,item)} checked={selected} disabled={busy||!selectable} onChange={()=>onChoose(allocation.itemId,offer.lineId)}/>
         <span className="comparison-offer-body">
          {offer.alternative&&<span className="comparison-badge attention">Optional alternative</span>}
          <span className="comparison-figure price"><i>Unit price</i><strong>{figures.unitPrice} <small>per {offer.uom||'unit'}</small></strong></span>
          <span className="comparison-figure qty"><i>Offered</i><span>{figures.offeredText}</span></span>
          {figures.lineTotal&&<span className="comparison-figure total"><i>Line total</i><strong>{figures.lineTotal}</strong><small>{figures.basis}</small></span>}
          {figures.short>0&&<span className="comparison-badge incomplete">Not enough: {figures.short} {offer.uom||'units'} short</span>}
          {offer.state!=='ready'&&offer.state!=='partial'&&<span className="comparison-badge attention">{offer.message} <button type="button" onClick={event=>{event.preventDefault();onReview(quote.quote_id,offer.lineId)}}>Review</button></span>}
          <small>{offer.description}</small>
          {offer.matched&&<small className={offer.alternative?undefined:'supplier-review-tick'}>{offer.alternative?'':'✓ '}{offer.explanation}</small>}
          {offer.leadTime&&<small>Lead time {offer.leadTime}</small>}
         </span>
        </label>;
       })}
       {!offers.length&&<span className={'comparison-badge '+(declined?'incomplete':'attention')}>{state}{pending?.lineId&&<> <button type="button" onClick={()=>onReview(quote.quote_id,pending.lineId)}>Review</button></>}</span>}
      </td>;
     })}
    </tr>;
   })}</tbody>
   <tbody className="comparison-summary">
    <tr className="comparison-summary-title"><th colSpan={workspace.quotes.length+1} scope="colgroup">Supplier totals if you buy everything from one supplier</th></tr>
    {row('Items subtotal',null,column=>column.goods===null?'—':<>{formatCents(currency,column.goods)}{!column.complete&&<small>Only the items quoted</small>}</>)}
    {row('Discount',null,column=>column.discount?<>− {formatCents(currency,column.discount)}</>:none)}
    {row('Freight and other charges',null,column=>column.freight?formatCents(currency,column.freight):none)}
    {row('GST / tax',null,column=>column.tax?formatCents(currency,column.tax):none)}
    {row('Calculated total','Items − discount + freight + GST',column=>column.total===null
      ?<span className="comparison-badge incomplete">Not comparable: missing {column.missing.map(entry=>entry.name).join(', ')}</span>
      :<><strong>{formatCents(currency,column.total)}</strong>{column.basis==='estimate'&&<small>Estimate: tax and discount not applied</small>}{column.unknown.length>0&&<small>A charge amount is missing: confirm it</small>}</>,'comparison-total-row')}
    {row('Printed on the quotation','As shown by the supplier',column=>column.printed===null?'—':<>{formatCents(currency,column.printed)}{column.printedDiffers&&<small className="comparison-differs">Differs from the calculated total: confirm</small>}</>)}
   </tbody>
  </table></div>
 </div>;
}
