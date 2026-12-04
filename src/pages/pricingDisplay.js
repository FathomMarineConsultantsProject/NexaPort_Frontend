// Wording for exchange rates and client pricing. The server does all money calculations.
import {trimNumber} from './quotationAnalysis.js';

export const trimRate = value => String(value??'').replace(/(\.\d*?[1-9])0+$|\.0+$/,'$1');
export const validRate = value => /^\d{1,12}(\.\d{1,12})?$/.test(value)&&/[1-9]/.test(value);
export const validMarkup = value => /^\d{1,3}(\.\d{1,4})?$/.test(value)&&Number(value)<=500;

const isAudPair = record => record.base!==record.quote&&(record.base==='AUD'||record.quote==='AUD');
export const foreignRates = rates => (rates||[]).filter(record=>record.base!==record.quote);

const exampleAmount = value => {
  const rounded=value>=1000?Math.round(value):Math.round(value*10000)/10000;
  return trimRate(rounded.toFixed(value>=1000?0:4));
};
const inverse = value => trimRate((1/Number(value)).toFixed(6));

// At least five decimals, so 0.63 reads as 0.63000; longer rates keep every saved digit.
const shownRate = value => {const [whole,decimals='']=trimRate(value).split('.');return `${whole}.${decimals.padEnd(5,'0')}`};

export function rateRow(record) {
  const aud=isAudPair(record);
  const from=aud?'AUD':record.base,to=aud?(record.base==='AUD'?record.quote:record.base):record.quote;
  const quoted=value=>value?`1 ${from} = ${shownRate(value)} ${to}`:'Not available';
  const status=!record.override?'Automatic rate':aud?'Manual rate · automatic adjustment paused':'Manual rate';
  const source=!record.provider||record.provider==='manual'?'No published source':record.provider;
  const base={key:record.base,from,to,aud,status,source,manual:Boolean(record.override),date:record.effectiveDate||null,stale:Boolean(record.stale),editLabel:`1 ${from} buys ___ ${to}`};
  // A comparison saved before the AUD rule stored only the supplier-to-AUD multiplier.
  const legacy=aud&&!record.pair;
  const used=legacy?(record.rate?(record.base==='AUD'?record.rate:inverse(record.rate)):null):aud?record.pair.effectiveRate:record.rate;
  const published=legacy?null:aud?record.pair.publishedRate:record.override?null:record.rate;
  const hundred=used&&aud?exampleAmount(Number(used)*100):null;
  return {...base,legacy,value:used?trimRate(used):'',
    published:legacy?'Not recorded':published?quoted(published):'Not available',
    adjustment:legacy?'None: saved before the 0.03 deduction':!aud?'None for this currency pair':record.override?'Paused: not applied to a manual rate'
      :`−${shownRate(record.pair.deduction||'0.03')} ${to} per AUD`,
    used:used?quoted(used):'No rate: the default rate is not positive',
    example:!used?'Not available':aud?`${to} ${hundred} = AUD 100`:`${from} 100 = ${to} ${exampleAmount(Number(used)*100)}`,
    blocked:!used};
}

// Why the rates cannot be edited here, or '' when they can. The server enforces the same rules.
export function rateLock({canOverride,revisions,comparisonId,testMode}) {
  const issued=(revisions||[]).filter(row=>comparisonId&&row.status==='issued'&&row.comparison_revision_id===comparisonId);
  const accepted=issued.find(row=>row.client_accepted_at);
  if (accepted) return `Locked: the client accepted quotation revision ${accepted.revision_number} at these saved rates. Accepted prices are never recalculated.`;
  if (issued[0]) return `Locked: quotation revision ${issued[0].revision_number} has been issued at these saved rates.`;
  if (testMode) return 'Rates cannot be edited in local test mode.';
  return canOverride?'':'You do not have permission to edit exchange rates on this requisition.';
}

// Said before saving a rate when a saved, unissued quotation was priced from the same comparison.
export function repriceNote(revisions,comparisonId) {
  const latest=revisions?.[0];
  if (!comparisonId||!latest||latest.status==='issued'||latest.comparison_revision_id!==comparisonId) return '';
  return `Saved quotation revision ${latest.revision_number} (${latest.status}) keeps the old rate. After saving, prepare a revised draft and approve it again before issue.`;
}

// A rate typed before finalization; the server recalculates every figure from it.
export function withRate(record, value) {
  if (record.pair) return {...record,override:true,blocked:undefined,rate:null,pair:{...record.pair,effectiveRate:value}};
  return {...record,override:true,rate:value};
}

export const difference = value => value==null?'':/^-/.test(value)?value:/[1-9]/.test(value)?'+'+value:'no change';

export function pricingRows(pricing) {
  return (pricing?.lines||[]).map(line=>({
    key:line.itemId,item:[line.itemNumber,line.description].filter(Boolean).join(' · '),
    supplier:line.supplierName,
    original:`${line.supplierCurrency} ${trimNumber(line.supplierUnitPrice)}`,
    discounted:line.supplierLineDiscount&&line.netSupplierUnitPrice?`${line.supplierCurrency} ${trimNumber(line.netSupplierUnitPrice)} after discount`:'',
    quantity:`${trimNumber(line.quantity)} ${line.uom||''}`.trim(),
    cost:line.convertedUnitCost,markup:line.markupAmount??'—',price:line.sellingUnitPrice,total:line.lineTotal??'—',
  }));
}

export function policyMessage(workspace) {
  if (!workspace) return '';
  const policy=workspace.policy;
  const freight={exclude:'excluded',pass_through:'passed through',markup:'marked up'};
  if (!policy) return 'No organization pricing policy. Defaults apply: supplier freight passed through, no client tax.';
  return `Organization pricing policy: default markup ${trimRate(policy.markup_percent)}%, supplier freight ${freight[policy.freight_policy]||policy.freight_policy}, ${policy.tax_policy==='rate'?`client tax ${trimRate(policy.tax_percent)}%`:'no client tax'}.`;
}

export function loadFailure(error) {
  const status=error?.response?.status,body=error?.response?.data;
  if (status===403||status===401) return 'You do not have permission to price this requisition. Ask an administrator for procurement access.';
  if (body?.code==='POLICY_LOOKUP_FAILED') return 'The pricing policy could not be loaded, so no price has been calculated. Retry in a moment.';
  return body?.message||error?.message||'Pricing is unavailable';
}
