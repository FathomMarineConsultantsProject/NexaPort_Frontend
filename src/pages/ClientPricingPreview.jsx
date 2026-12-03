import {pricingRows,trimRate} from './pricingDisplay';

// Internal working figures. None of the supplier columns reach the client document.
export default function ClientPricingPreview({title,pricing,snapshot,markupPercent}){
 const currency=snapshot.currency,rows=pricingRows(pricing);
 return <section className="client-pricing" aria-label={title}><h3>{title}</h3>
  <p>Internal view · markup {trimRate(markupPercent)}% on product cost. The client quotation shows only client prices, charges and totals.</p>
  <div className="intake-table-wrap"><table><thead><tr><th>Item</th><th>Supplier unit price</th><th>Cost per unit ({currency})</th><th>Quantity</th><th>Markup amount</th><th>Client unit price</th><th>Line total</th></tr></thead>
   <tbody>{rows.map(row=><tr key={row.key}><td>{row.item}</td><td>{row.original}<small>{row.supplier}{row.discounted&&' · '+row.discounted}</small></td><td>{row.cost}</td><td>{row.quantity}</td><td>{row.markup}</td><td>{row.price}</td><td>{row.total}</td></tr>)}</tbody></table></div>
  <dl className="client-pricing-totals">
   {pricing?.productCost&&<div><dt>Product cost</dt><dd>{currency} {pricing.productCost}</dd></div>}
   {pricing?.markupAmount&&<div><dt>Product markup</dt><dd>{currency} {pricing.markupAmount}</dd></div>}
   <div><dt>Client product total</dt><dd>{currency} {snapshot.subtotal}</dd></div>
   {(snapshot.charges||[]).map((charge,index)=><div key={charge.label+index}><dt>{charge.label}</dt><dd>{currency} {charge.amount}</dd></div>)}
   {!(snapshot.charges||[]).some(charge=>charge.label==='Tax')&&<div><dt>Tax</dt><dd>Not applied</dd></div>}
   <div className="client-pricing-grand"><dt>Quotation total</dt><dd>{currency} {snapshot.total}</dd></div>
  </dl>
 </section>;
}
