import { memo, useState } from 'react';
import api from '../api/axiosClient.js';

const shown = value => value == null || value === '' ? 'Not supplied' : value;
const totals = values => Object.entries(values || {}).filter(([, amount]) => amount != null)
  .map(([label, amount]) => label + ': ' + amount).join(' · ') || 'Not supplied';
const reference = offer => [offer.filename, offer.sourcePage ? 'page ' + offer.sourcePage : offer.sourceSheet,
  offer.supplier_line_number ? 'item ' + offer.supplier_line_number : 'row ' + (offer.sourceRow == null ? offer.source_order : offer.sourceRow + 1),
  offer.sourceCells?.join(', ')].filter(Boolean).join(' · ');

function OfferRow({ offer, items, revisionId, casePath, onComparison, onError, renderDownload }) {
  const [busy, setBusy] = useState(false);
  async function match(event) {
    const value = event.target.value;
    if (value === '') return;
    setBusy(true);
    try {
      const { data } = await api.patch(casePath + '/comparison/offers/' + offer.id, {
        itemId: value === 'extra' ? null : value, revisionId,
      });
      onComparison(data.data);
    } catch (error) {
      onError(error.response?.data?.message || 'Could not save the match.');
    } finally {
      setBusy(false);
    }
  }
  const suggested = items.find(item => item.id === offer.match.suggestedItemId);
  return <tr>
    <td><strong>{offer.supplier}</strong><br />{offer.description}
      {offer.is_alternative && <div>Supplier alternative</div>}
      <small>{reference(offer)} {renderDownload(offer.sourceId, offer.filename)}</small>
      {offer.sourceEvidence && <details><summary>Source evidence</summary>{offer.sourceEvidence}</details>}
    </td>
    <td>{shown(offer.quantity)}<br />{shown(offer.uom)}{offer.packBasis && <div>{offer.packBasis}</div>}</td>
    <td>{shown(offer.currency)}<br />Unit: {shown(offer.unit_price)}<br />
      Price basis: {shown(offer.priceBasis || offer.uom)}<br />
      Printed total: {shown(offer.stated_line_total)}<br />Calculated total: {shown(offer.calculatedLineTotal)}
      {offer.discount && <div>Line discount: {offer.discount}</div>}
      {offer.taxRate && <div>Printed line tax: {offer.taxRate}</div>}
      {offer.fx && <div>{offer.fx.quote} {shown(offer.convertedUnitPrice)} per unit<br />
        {offer.fx.quote} {shown(offer.convertedTotal)} calculated line total
        <small>{offer.fx.rate} {offer.fx.quote} per {offer.fx.base} · {offer.fx.provider} · {offer.fx.effectiveDate}</small></div>}</td>
    <td>Availability: {shown(offer.availability)}<br />Delivery: {shown(offer.delivery)}</td>
    <td>{offer.reviewed ? 'Buyer decision' : offer.itemId ? 'Automatic match' : offer.match.status}
      {suggested && <div>Suggested item {suggested.clientItemNumber}</div>}
      {offer.match.reason && <small>{offer.match.reason}</small>}
      {offer.catalogueEvidence && <details><summary>Catalogue evidence</summary>
        <div>{offer.catalogueEvidence.product}</div>
        {!!offer.catalogueEvidence.identifiers?.length && <small>{offer.catalogueEvidence.identifiers.map(item => item.display_value).join(', ')}</small>}
      </details>}
      <label className="pilot-comparison-label">Match to item
        <select aria-label={'Match offer ' + offer.source_order + ' from ' + offer.supplier}
          disabled={busy} value={offer.itemId || (offer.reviewed ? 'extra' : '')} onChange={match}>
          <option value="">Choose an item</option><option value="extra">Extra / outside the request</option>
          {items.filter(item => offer.issuedItemIds?.includes(item.id)).map(item => <option key={item.id} value={item.id}>{item.clientItemNumber} · {item.description.slice(0, 80)}</option>)}
        </select>
      </label>
    </td>
    <td>{offer.blockers.length ? <ul>{offer.blockers.map(reason => <li key={reason}>{reason}</li>)}</ul> :
      'Comparable on the recorded item basis'}</td>
  </tr>;
}

function PilotQuoteComparison({ comparison, casePath, onComparison, onError, renderDownload }) {
  const { items, offers, quotes, revisionId } = comparison;
  const linked = new Map();
  for (const offer of offers) {
    if (!linked.has(offer.itemId)) linked.set(offer.itemId, []);
    linked.get(offer.itemId).push(offer);
  }
  function table(rows) {
    return <div className="pilot-comparison-scroll"><table>
      <thead><tr><th>Supplier and offer</th><th>Quantity / unit</th><th>Price</th>
        <th>Availability / delivery</th><th>Request link</th><th>Compatibility and cost limits</th></tr></thead>
      <tbody>{rows.map(offer => <OfferRow key={offer.id} {...{
        offer, items, revisionId, casePath, onComparison, onError, renderDownload,
      }} />)}</tbody>
    </table></div>;
  }
  return <section className="pilot-comparison" aria-label="Saved quotation comparison">
    <h3>Quotation comparison{comparison.target && ' in ' + comparison.target}</h3>
    {comparison.orderWinner ? <p>
      {comparison.orderWinner.suppliers.join(' and ')} {comparison.orderWinner.suppliers.length > 1 ? 'tie at' : 'has the lowest comparable order total at'}{' '}
      {comparison.target} {comparison.orderWinner.amount}, including recorded charges.
    </p> : <p>A whole-order winner is unavailable. Review coverage, rates, and charges below.</p>}
    {!!comparison.orderTotals?.length && <ul>{comparison.orderTotals.map((row, index) =>
      <li key={index}>{row.supplier || 'Unidentified supplier'} · {row.error || comparison.target + ' ' + row.total}</li>)}</ul>}
    <p>Ask in chat for a price difference by item number. A corrected link does not establish technical compatibility.</p>
    <details>
      <summary>Quotation totals, charges, and extraction notes</summary>
      <ul>{quotes.map(quote => <li key={quote.id}>
        <strong>{quote.supplier || quote.filename}</strong>{' '}{renderDownload(quote.sourceId, quote.filename)}
        {quote.error && <p role="status">{quote.error}</p>}
        {quote.issuedRfq && <div>Request: {quote.issuedRfq}</div>}
        {quote.quotationReference && <div>Quotation reference: {quote.quotationReference}</div>}
        {quote.printed && <div>Printed totals: {totals(quote.printed)}</div>}
        {quote.calculatedSubtotal && <div>Calculated line subtotal: {totals(quote.calculatedSubtotal)}
          {quote.unpriced ? ' (' + quote.unpriced + ' lines not included)' : ''}</div>}
        {quote.calculatedGrandTotal && <div>Calculated grand total: {totals(quote.calculatedGrandTotal)}</div>}
        {!!quote.charges?.length && <ul>{quote.charges.map((charge, index) =>
          <li key={index}>{charge.kind}: {shown(charge.currency)} {shown(charge.amount)}
            {charge.sourcePage ? ' · page ' + charge.sourcePage : ''}{charge.sourceEvidence ? ' · ' + charge.sourceEvidence : ''}</li>)}</ul>}
        {!!quote.warnings?.length && <ul>{quote.warnings.map((warning, index) => <li key={index}>{warning.message}</li>)}</ul>}
      </li>)}</ul>
    </details>
    {items.map(item => <section key={item.id}>
      <h4>Item {item.clientItemNumber} · {item.description}</h4>
      <p>Requested {item.quantity} {item.uom} · {item.sourceReference}{item.unissued && ' · No RFQ issued for this line'}</p>
      {comparison.cheapest?.[item.id] && <p>
        {comparison.cheapest[item.id].compared > 1 ? 'Lowest comparable offer' : 'Only comparable offer'}{' · '}
        {comparison.cheapest[item.id].suppliers.join(' and ')} · {comparison.target} {comparison.cheapest[item.id].amount}
      </p>}
      {linked.has(item.id) ? table(linked.get(item.id)) : <p>No linked offer for this item.</p>}
    </section>)}
    {!!linked.get(null)?.length && <section><h4>Unmatched, extras, and alternatives</h4>{table(linked.get(null))}</section>}
  </section>;
}

export default memo(PilotQuoteComparison);
