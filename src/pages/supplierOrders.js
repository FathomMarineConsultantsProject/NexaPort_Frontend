// What the supplier purchase order panel shows, from the saved quotation revisions and orders.
const when = value => new Date(value).toLocaleString();

export function supplierOrderState({revisions=[],orders=[],ordersError='',canPrepare=false,testMode=false}) {
  const issued=revisions.find(row=>row.status==='issued');
  const current=issued?orders.filter(order=>order.client_quote_revision_id===issued.id):[];
  const older=revisions.find(row=>row.client_accepted_at&&row.id!==issued?.id);
  const state=(label,message,canGenerate=false)=>({issued,current,label,message,canGenerate});
  if (current.length) return state(`${current.length} supplier order${current.length===1?'':'s'} saved`,`Saved for accepted quotation revision ${issued.revision_number}.`);
  if (!issued) return state('Awaiting issued quotation','Issue the client quotation and record the client’s acceptance first.');
  if (!issued.client_accepted_at) return older
    ?state('Acceptance needed for the current revision',`Revision ${older.revision_number} was accepted on ${when(older.client_accepted_at)}, but revision ${issued.revision_number} is now the issued quotation. Acceptance is not carried over. Record it for revision ${issued.revision_number} only if the client accepted that revision.`)
    :state('Awaiting client acceptance',`Record the client’s acceptance of issued revision ${issued.revision_number} first.`);
  const accepted=`Quotation revision ${issued.revision_number} was accepted on ${when(issued.client_accepted_at)}.`;
  if (testMode) return state('Unavailable in local test mode',accepted);
  if (ordersError) return state('Saved supplier orders could not be loaded',`${accepted} ${ordersError} Retry; generating again reuses any saved drafts.`,canPrepare);
  if (!canPrepare) return state('Ready to generate supplier orders',`${accepted} An administrator or Procurement user must generate them.`);
  return state('Ready to generate supplier orders',accepted,true);
}

export function orderFailure(error) {
  const response=error?.response;
  if (!response) return 'The server did not answer. Your acceptance is saved. Try again: any drafts already saved are reused, never duplicated.';
  const message=response.data?.message||'Supplier orders could not be generated';
  return `${message.replace(/\.?$/,'.')} No supplier orders were saved, and your acceptance is unchanged.`;
}
