import {toNexaCode} from './procurementProductNormalization.js';
import {compareSpecifications} from './procurementSpecificationMatching.js';

const norm = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const compact = value => norm(value).replace(/\s/g, '');
const itemNumber = value => norm(value).replace(/^(?:(?:rfq|client|request)\s*[:#-]?\s*)?(?:item|line|no)?\s*[:#-]?\s*/, '').replace(/^0+(?=\d)/, '');
const impa = value => {
  const text = String(value ?? '').replace(/^\s*IMPA(?:\s*Code)?\s*[:#-]?\s*/i, '').trim();
  return /^(?:\d[\s-]?){6}$/.test(text) ? text.replace(/\D/g, '') : null;
};
const tokens = value => new Set(norm(value).split(' ').filter(word => word.length > 1 && !['for', 'with', 'and', 'the', 'item', 'impa', 'code'].includes(word)));
const dimensions = value => [...String(value ?? '').toLowerCase().matchAll(/\b\d+\s*[x×]\s*\d+\s*(?:mm|cm|m)?\b/g)].map(match => match[0].replace(/\s/g, '').replace('×', 'x'));
const unit = value => ({ each: 'ea', piece: 'ea', pieces: 'ea', pcs: 'ea', pc: 'ea', unit: 'ea', units: 'ea', set: 'set', sets: 'set', box: 'box', boxes: 'box', pack: 'pack', packs: 'pack' }[norm(value)] || norm(value));
const item = value => ({ ...value.raw_json, ...value.corrections_json, id: value.id, clientItemNumber: value.corrections_json?.clientItemNumber ?? value.client_item_number ?? value.raw_json?.clientItemNumber });

export function proposeMatches(originals, offers) {
  const items = originals.map(item), candidates = new Map();
  const specifications = new Map(originals.map(row=>[row.id,toNexaCode(row,'item')]));
  const itemCodes = [...specifications.values()];
  const alternatives = new Set();
  for (const offer of offers) {
    const offerCode = toNexaCode(offer);
    if (offerCode.alternative) alternatives.add(offer.id);
    const offerImpa = impa(offer.impa_code) || impa(offer.maker_reference);
    const ranked = items.map(target => {
      const targetImpa = impa(target.impaCode) || impa(target.makerReference);
      const number = Boolean(itemNumber(offer.client_item_number) && itemNumber(offer.client_item_number) === itemNumber(target.clientItemNumber));
      const code = Boolean(offerImpa && targetImpa && offerImpa === targetImpa);
      const codeConflict = Boolean(offerImpa && targetImpa && offerImpa !== targetImpa);
      const maker = Boolean(compact(offer.maker_reference) && compact(offer.maker_reference) === compact(target.makerReference));
      const makerConflict = Boolean(!code && !codeConflict && compact(offer.maker_reference) && compact(target.makerReference) && compact(offer.maker_reference) !== compact(target.makerReference) && !offerImpa && !targetImpa);
      const left = tokens(offer.description), right = tokens(target.description);
      const shared = [...left].filter(word => right.has(word)).length;
      const similarity = Math.round(35 * shared / Math.max(1, left.size, right.size));
      const unitCompatible = !offer.uom || !target.uom || unit(offer.uom) === unit(target.uom);
      const offerDimensions = dimensions(offer.description), targetDimensions = dimensions(`${target.description} ${target.drawingPosition || ''}`);
      const specConflict = offerDimensions.length > 0 && targetDimensions.length > 0 && !offerDimensions.some(dimension => targetDimensions.includes(dimension));
      const specs = compareSpecifications(specifications.get(target.id),offerCode,{competing:itemCodes});
      const conflict = specs.conflicts.length>0 || codeConflict || makerConflict || specConflict || !unitCompatible;
      const corroborated = number && (code || maker || similarity >= 18) || !number && code && similarity >= 10 || !number && maker && similarity >= 18;
      const rawScore = (code ? 65 : 0) + (maker ? 55 : 0) + (number ? 42 : 0) + similarity + (unitCompatible ? 5 : 0);
      return { itemId: target.id, score: Math.min(100, rawScore), rawScore, conflict, needsReview:specs.missingCritical.length>0, corroborated,
        diagnostics:{identifier:{impa:code,maker,number},specification:specs}, reason: [code && 'IMPA', maker && 'maker reference', number && 'client item number', similarity >= 15 && 'description', !unitCompatible && 'unit differs', codeConflict && 'IMPA conflicts', makerConflict && 'maker reference conflicts', specConflict && 'dimensions conflict', specs.conflicts.length&&`Specification conflict: ${specs.conflicts.map(x=>x.attribute).join(', ')}`, specs.missingCritical.length&&`Missing critical: ${specs.missingCritical.join(', ')}`].filter(Boolean).join(', ') || 'No verified evidence' };
    }).sort((a, b) => b.rawScore - a.rawScore);
    candidates.set(offer.id, ranked);
  }
  const strong = new Map();
  for (const [offerId, rank] of candidates) {
    const [best, second] = rank;
    const offer = offers.find(row => row.id === offerId),numberId = items.find(target => itemNumber(offer?.client_item_number) && itemNumber(offer.client_item_number) === itemNumber(target.clientItemNumber))?.id;
    if (!alternatives.has(offerId) && best && !best.needsReview && best.rawScore >= 64 && best.corroborated && !best.conflict && (!numberId || best.itemId === numberId) && (!second || best.rawScore - second.rawScore >= 18)) strong.set(offerId, best.itemId);
  }
  const counts = new Map();
  for (const offer of offers) {
    const id = strong.get(offer.id);
    if (id) { const key = `${offer.revision_id}:${id}`; counts.set(key, (counts.get(key) || 0) + 1); }
  }
  return offers.map(offer => {
    const rank = candidates.get(offer.id), best = rank[0], accepted = strong.get(offer.id) && counts.get(`${offer.revision_id}:${strong.get(offer.id)}`) === 1;
    const numberId=items.find(target=>itemNumber(offer.client_item_number)&&itemNumber(offer.client_item_number)===itemNumber(target.clientItemNumber))?.id,identityConflict=Boolean(numberId&&best&&numberId!==best.itemId);
    return { quotationRevisionId: offer.revision_id, quotationLineId: offer.id, requisitionItemId: accepted ? best.itemId : null, suggestedItemId: best?.itemId || null, status: alternatives.has(offer.id) ? 'alternative' : accepted ? 'matched' : best?.conflict||identityConflict ? 'conflict' : best?.score ? 'uncertain' : 'extra', method: accepted ? 'automatic' : 'review', reason: alternatives.has(offer.id)?'Supplier marked alternative':identityConflict?'Client item number conflicts with other evidence':best?.reason || 'No candidate', score: best?.score || 0, candidates: rank.slice(0, 3) };
  });
}
