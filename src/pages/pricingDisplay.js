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

export function rateRow(record) {
  const aud=isAudPair(record);
  const from=aud?'AUD':record.base,to=aud?(record.base==='AUD'?record.quote:record.base):record.quote;
  const quoted=value=>value?`1 ${from} = ${trimRate(value)} ${to}`:'Not available';
  const status=record.override?'Manual rate':'Automatic rate';
  const base={key:record.base,from,to,aud,status,date:record.effectiveDate||null,stale:Boolean(record.stale),editLabel:`1 ${from} buys ___ ${to}`};
  // A comparison saved before the AUD rule stored only the supplier-to-AUD multiplier.
  const legacy=aud&&!record.pair;
  const used=legacy?(record.rate?(record.base==='AUD'?record.rate:inverse(record.rate)):null):aud?record.pair.effectiveRate:record.rate;
  const published=legacy?null:aud?record.pair.publishedRate:record.override?null:record.rate;
  const hundred=used&&aud?exampleAmount(Number(used)*100):null;
  return {...base,legacy,value:used?trimRate(used):'',
    published:legacy?'Not recorded':published?quoted(published):'Not available',
    deduction:legacy?'None: saved before the 0.03 deduction':aud?`0.03 ${to} per AUD`:'None for this currency pair',
    used:used?quoted(used):'No rate: the default rate is not positive',
    example:!used?'Not available':aud?`${to} ${hundred} = AUD 100`:`${from} 100 = ${to} ${exampleAmount(Number(used)*100)}`,
    blocked:!used};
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
