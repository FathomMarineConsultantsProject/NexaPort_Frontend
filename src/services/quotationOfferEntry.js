import {getComparison,getReceivedQuotation,saveComparisonMatches,saveExtractedQuotation} from '../api/procurementIntakeApi';
import {emptyQuotationRow,storedQuotationDraft} from './quotationEntry';
import {structuredQuotationPayload} from './structuredQuotationPayload';
import {financialIssues,rowValidationErrors} from './quotationReviewState';

export async function saveManualOffer(requisitionId,workspace,match,change,commercial){
 const requestKey=crypto.randomUUID();
 const quote=workspace.quotes.find(q=>q.quote_id===commercial.quoteId);
 if(!quote)throw Error('Choose a finalized supplier quotation.');
 const loaded=await getReceivedQuotation(requisitionId,quote.quote_id);
 const draft=storedQuotationDraft(loaded);
 if(draft?.revisionId!==quote.revision_id)throw Error('Open the supplier quotation and finish any newer draft before continuing.');
 const original=draft.lines.find(row=>row.id===match?.quotationLineId);
 if(match?.quotationLineId&&!original)throw Error('The quoted product changed. Reload the comparison.');
 const order=original?.sourceOrder??Math.max(0,...draft.lines.map(row=>row.sourceOrder))+1;
 const row={...(original||emptyQuotationRow(order,true)),...commercial.fields,sourceOrder:order,reviewConfirmed:false,reviewStatus:'corrected'};
 const item=workspace.items.find(item=>item.id===change.requisitionItemId);
 if(!item)throw Error('Select the original requisition product.');
 row.clientItemNumber=item.clientItemNumber||null;
 const errors=rowValidationErrors(row,draft.defaultCurrency);
 if(errors.length)throw Error(errors.join(' · '));
 row.reviewConfirmed=true;
 const statedTotals={...draft.statedTotals};
 if(commercial.totalCurrency&&commercial.quotationTotal!=='')statedTotals[commercial.totalCurrency]=commercial.quotationTotal;
 const updated={...draft,statedTotals,lines:original?draft.lines.map(old=>old.id===original.id?row:old):[...draft.lines,row]};
 if(commercial.totalCurrency&&commercial.quotationTotal!==''&&commercial.totalCurrency===draft.defaultCurrency){
  updated.printedTotals={...draft.printedTotals,total:commercial.quotationTotal};
 }
 const disagreements=financialIssues(updated);
 if(disagreements.length)throw Error(disagreements.join(' · '));

 const before=await getComparison(requisitionId);
 if(before.matchRevision!==workspace.matchRevision||JSON.stringify(before.quotes.map(q=>q.revision_id))!==JSON.stringify(workspace.quotes.map(q=>q.revision_id)))
  throw Error('Quotations or matches changed. Reload before entering the product.');
 const saved=await saveExtractedQuotation(requisitionId,structuredQuotationPayload(updated,{
  requestKey,supplierName:draft.supplierName,finalize:true,expectedRevisionId:draft.revisionId,
 }),quote.quote_id);
 try{
  const latest=await getComparison(requisitionId);
  const otherRevisions=value=>value.quotes.filter(q=>q.quote_id!==quote.quote_id).map(q=>q.revision_id);
  if(latest.matchRevision||JSON.stringify(otherRevisions(latest))!==JSON.stringify(otherRevisions(before))||
   JSON.stringify(latest.items)!==JSON.stringify(before.items)||
   latest.quotes.find(q=>q.quote_id===quote.quote_id)?.revision_id!==saved.revision.id)
   throw Error('Other quotations or requisition items changed.');
  const revisedLines=latest.lines.filter(line=>line.revision_id===saved.revision.id);
  const lineMap=new Map(before.lines.map(line=>[line.id,line.quote_id===quote.quote_id
   ?revisedLines.find(revision=>revision.source_order===line.source_order)?.id:line.id]));
  const editedLine=revisedLines.find(line=>line.source_order===order);
  if(!editedLine)throw Error('The saved quotation product could not be reopened.');
  const reviewedByNewId=new Map(before.matches.filter(row=>row.reviewed).map(row=>[lineMap.get(row.quotationLineId),row]));
  const decisions=latest.matches.map(proposal=>{
   const previous=reviewedByNewId.get(proposal.quotationLineId);
   const decision=proposal.quotationLineId===editedLine.id?{...change,reviewed:true}:previous||proposal;
   return {quotationLineId:proposal.quotationLineId,quotationRevisionId:proposal.quotationRevisionId,
    requisitionItemId:decision.requisitionItemId,status:decision.status,reason:decision.reason,reviewed:Boolean(decision.reviewed)};
  });
  await saveComparisonMatches(requisitionId,{requestKey:crypto.randomUUID(),decisions});
  return lineMap;
 }catch(error){
  throw Object.assign(Error('The supplier quotation was saved. Reload the comparison to confirm its product assignment. '+(error.response?.data?.message||error.message)),{quotationSaved:true});
 }
}
