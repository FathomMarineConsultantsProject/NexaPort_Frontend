import { memo, useRef, useState } from 'react';
import api from '../api/axiosClient.js';

const shown = value => value == null || value === '' ? 'Not supplied' : value;
const totals = values => Object.entries(values || {}).filter(([, amount]) => amount != null)
  .map(([label, amount]) => label + ': ' + amount).join(' · ') || 'Not supplied';
const reference = offer => [offer.filename, offer.sourcePage ? 'page ' + offer.sourcePage : offer.sourceSheet,
  offer.supplier_line_number ? 'item ' + offer.supplier_line_number : 'row ' + (offer.sourceRow == null ? offer.source_order : offer.sourceRow + 1),
  offer.sourceCells?.join(', ')].filter(Boolean).join(' · ');

function OfferRow({ offer, items, save, busy, canApproveAlternatives, decisionError, renderDownload }) {
  function match(event) {
    const value = event.target.value;
    if (value) save(offer.id, { action: 'match', itemId: value === 'extra' ? null : value });
  }
  const suggested = items.find(item => item.id === offer.match.suggestedItemId);
  const selected = items.find(item => item.id === offer.itemId);
  const eligibleItems = items.filter(item => offer.issuedItemIds?.includes(item.id));
  const value = offer.linkStatus === 'extra' ? 'extra' :
    eligibleItems.some(item => item.id === offer.itemId) ? offer.itemId : '';
  const linkLabel = {
    buyer_link: selected && 'Match saved to item ' + selected.clientItemNumber,
    automatic:'Automatic link',
    extra:'Buyer marked extra',
    saved_link_unavailable:'Saved buyer link unavailable for this request',
    unresolved:'Unresolved',
  }[offer.linkStatus] || 'Unresolved';
  const reasons = offer.alternativeApproval ? offer.blockers :
    offer.blockers.filter(reason => reason !== 'Alternative awaiting approval' && !offer.sharedBlockers?.includes(reason));
  return <tr>
    <td><strong>{offer.supplier}</strong><br />{offer.description}
      {offer.alternative && <div>{offer.alternativeApproval ? 'Buyer-approved alternative' : 'Supplier alternative'}</div>}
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
        {offer.fx.quote} {shown(offer.convertedTotal)}
        {offer.convertedQuantity && ' for ' + Number(offer.convertedQuantity) + ' ' + (offer.uom || 'units')}</div>}</td>
    <td>Availability: {shown(offer.availability)}<br />Delivery: {shown(offer.delivery)}</td>
    <td><div aria-live="polite">{linkLabel}{selected && (offer.linkStatus === 'buyer_link' ?
        ' · ' + selected.description : ' · item ' + selected.clientItemNumber + ' · ' + selected.description)}
      {offer.alternative && !offer.alternativeApproval && <div>Alternative awaiting approval</div>}</div>
      {suggested && suggested.id !== offer.itemId && <div>System suggestion · item {suggested.clientItemNumber} · {suggested.description}</div>}
      {!offer.alternativeApproval && offer.match.reason && <small>{offer.match.reason}</small>}
      {offer.catalogueEvidence && <details><summary>Catalogue evidence</summary>
        <div>{offer.catalogueEvidence.product}</div>
        {!!offer.catalogueEvidence.identifiers?.length && <small>{offer.catalogueEvidence.identifiers.map(item => item.display_value).join(', ')}</small>}
      </details>}
      {offer.excluded ? <button type="button" disabled={busy} onClick={() => save(offer.id, { action: 'undo' })}>Undo</button> : <><label className="pilot-comparison-label">Match to requested item
        <select aria-label={'Match to requested item for offer ' + offer.source_order + ' from ' + offer.supplier}
          disabled={busy} value={value} onChange={match}>
          <option value="" disabled>{offer.linkStatus === 'saved_link_unavailable' ? 'Saved link unavailable' : 'Unresolved · choose an item'}</option>
          <option value="extra">Extra / outside the request</option>
          {eligibleItems.map(item => <option key={item.id} value={item.id}>{item.clientItemNumber} · {item.description}</option>)}
        </select>
      </label>
      {canApproveAlternatives && offer.alternative && offer.linkStatus === 'buyer_link' && selected &&
        (offer.alternativeApproval ?
          <button type="button" disabled={busy} onClick={() => save(offer.id, { action: 'undo_alternative', itemId: selected.id })}>Undo approval</button> :
          <button type="button" disabled={busy} onClick={() => save(offer.id, { action: 'approve_alternative', itemId: selected.id })}>
            Approve alternative for item {selected.clientItemNumber}
          </button>)}
      <button type="button" disabled={busy} onClick={() => save(offer.id, { action: 'exclude' })}>Exclude from comparison</button></>}
      {decisionError && <p role="alert">{decisionError}</p>}
    </td>
    <td>{reasons.length ? <ul>{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul> :
      !offer.blockers.length && 'Comparable on the recorded item basis'}
      {offer.alternativeApproval && offer.chargesPending && <div>Review charges or order terms before comparing order totals.</div>}
    </td>
  </tr>;
}

function FxSnapshot({ comparison }) {
  const { target, rates = {}, rateIssues = {}, offers, quotes } = comparison;
  if (!target) return <p>Choose a target currency for cross-currency comparison.</p>;
  const currencies = [...new Set(offers.map(offer => offer.currency)
    .concat(quotes.flatMap(quote => (quote.charges || []).map(charge => charge.currency))).filter(Boolean))].sort();
  if (!currencies.length) return null;
  return <section aria-label="Rates used for this comparison">
    <h4>Exchange rates used</h4>
    <ul>{currencies.map(base => {
      const rate = rates[base];
      const issue = rateIssues[base];
      if (!rate) return <li key={base}>{base} → {target} · {issue?.reason || 'No authorized rate saved'}
        {issue?.effectiveDate && ' · published ' + issue.effectiveDate}</li>;
      if (rate.rateType === 'identity') return <li key={base}>{base} → {target} · 1 (same currency)</li>;
      return <li key={base}>{base} → {target} · {rate.provider} ·{' '}
        {rate.rateType === 'published reference rate' ? 'Published and used ' : 'Rate used '}{rate.rate}
        {rate.effectiveDate && ' · effective ' + rate.effectiveDate}
        {rate.fetchedAt && ' · retrieved ' + new Date(rate.fetchedAt).toLocaleString()}</li>;
    })}</ul>
  </section>;
}

function PilotQuoteComparison({ comparison, casePath, onComparison, renderDownload }) {
  const { items, offers, quotes, revisionId, canApproveAlternatives } = comparison;
  const [busy, setBusy] = useState(false);
  const [decisionError, setDecisionError] = useState(null);
  const itemEvidence = useRef(null);
  async function save(offerId, decision) {
    setBusy(true);
    setDecisionError(null);
    try {
      const { data } = await api.patch(casePath + '/comparison/offers/' + offerId, { ...decision, revisionId });
      onComparison(data.data);
      if (decision.action === 'approve_alternative' && itemEvidence.current) itemEvidence.current.open = true;
    } catch (error) {
      setDecisionError({ offerId, message: error.response?.data?.message || 'Could not save the offer decision.' });
    } finally {
      setBusy(false);
    }
  }
  const reviewOffers = offers.filter(offer => offer.needsMatchReview);
  const excluded = offers.filter(offer => offer.excluded);
  const linked = new Map();
  for (const offer of offers) {
    if (offer.excluded || !offer.itemId) continue;
    if (!linked.has(offer.itemId)) linked.set(offer.itemId, []);
    linked.get(offer.itemId).push(offer);
  }
  function table(rows) {
    return <div className="pilot-comparison-scroll"><table>
      <thead><tr><th>Supplier and offer</th><th>Quantity / unit</th><th>Price</th>
        <th>Availability / delivery</th><th>Request link</th><th>Compatibility and cost limits</th></tr></thead>
      <tbody>{rows.map(offer => <OfferRow key={offer.id} {...{
        offer, items, save, busy, canApproveAlternatives, renderDownload,
        decisionError: decisionError?.offerId === offer.id ? decisionError.message : null,
      }} />)}</tbody>
    </table></div>;
  }
  return <section className="pilot-comparison" aria-label="Saved quotation comparison">
    <h3>Quotation comparison{comparison.target && ' in ' + comparison.target}</h3>
    <p aria-live="polite">{comparison.orderWinner ?
      'Lowest comparable order: ' + comparison.orderWinner.suppliers.join(' and ') + ' · ' + comparison.target + ' ' + comparison.orderWinner.amount :
      'No whole-order recommendation on the current offers.'}</p>
    <FxSnapshot comparison={comparison} />
    {!!comparison.reviewSummary?.quoteNotes.length && <ul aria-label="Quotation checks">{comparison.reviewSummary.quoteNotes.map(({supplier,notes}) =>
      <li key={supplier}>{supplier} · {notes.join(' · ')}</li>)}</ul>}
    <details>
      <summary>Quotation totals, charges, and extraction notes</summary>
      {!!comparison.excludedSources?.length && <p>Quotation files excluded from this comparison: {comparison.excludedSources.join(', ')}</p>}
      {!!comparison.orderTotals?.length && <ul>{comparison.orderTotals.map((row, index) =>
        <li key={index}>{row.supplier || 'Unidentified supplier'} · {row.error || comparison.target + ' ' + row.total}</li>)}</ul>}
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
    <details ref={itemEvidence}>
      <summary>Item comparison and source evidence</summary>
      {items.map(item => <section key={item.id}>
      <h4>Item {item.clientItemNumber} · {item.description}</h4>
      <p>Requested {item.quantity} {item.uom} · {item.sourceReference}{item.unissued && !comparison.draftBasis && ' · No RFQ issued for this line'}</p>
      {comparison.cheapest?.[item.id] && <p>
        {comparison.cheapest[item.id].compared > 1 ? 'Lowest comparable offer' : 'Only comparable offer'}{' · '}
        {comparison.cheapest[item.id].suppliers.join(' and ')} · {comparison.target} {comparison.cheapest[item.id].amount}
      </p>}
      {linked.has(item.id) ? table(linked.get(item.id)) : <p>No linked offer for this item.</p>}
    </section>)}
    </details>
    <details key={reviewOffers.length > 0 ? 'review' : 'clear'} open>
      <summary>Unmatched, extras, and alternatives ({reviewOffers.length})</summary>
      {reviewOffers.length > 0 ? table(reviewOffers) : <p>No offers need review.</p>}
      {excluded.length > 0 && <section><h4>Excluded from comparison ({excluded.length})</h4>{table(excluded)}</section>}
    </details>
  </section>;
}

export default memo(PilotQuoteComparison);
