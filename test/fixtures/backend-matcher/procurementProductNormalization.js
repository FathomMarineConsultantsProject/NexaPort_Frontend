import {extractSpecifications,normalizeStainlessGrade,expandMaritimeTerms} from './procurementSpecificationMatching.js';
export const NEXACODE_VERSION = 1;
const words={metres:'m',metre:'m',mtrs:'m',mtr:'m',millimetres:'mm',millimetre:'mm',centimetres:'cm',centimetre:'cm',volts:'v',volt:'v',kilograms:'kg',kilogram:'kg',dia:'diameter',pieces:'piece',pcs:'piece',pc:'piece',coils:'coil',cases:'case',pairs:'pair',bottles:'bottle'};
export function normalizeProductText(value){return normalizeStainlessGrade(expandMaritimeTerms(String(value??'').normalize('NFKC').toLowerCase())).replace(/×/g,'x').replace(/[^a-z0-9./-]+/g,' ').split(/\s+/).filter(Boolean).map(w=>words[w]||w).join(' ')}
export function productTokens(value){return new Set(normalizeProductText(value).split(/\s+/).filter(w=>w.length>1&&!['the','and','with','for','as','per','complete','length'].includes(w)).map(w=>/^[a-z]{4,}s$/.test(w)?w.slice(0,-1):w))}
export function canonicalUom(value){const x=normalizeProductText(value);return {ea:'ea',each:'ea',piece:'ea',unit:'ea',units:'ea',set:'set',sets:'set',pack:'pack',packs:'pack',box:'box',boxes:'box','c/l':'coil','c/s':'case',pr:'pair',btl:'bottle'}[x]||x||null}
const impa=value=>{const s=String(value??'').replace(/^\s*IMPA(?:\s*Code)?\s*[:#-]?\s*/i,'').trim();return /^(?:\d[\s-]?){6}$/.test(s)?s.replace(/\D/g,''):null};
function supplierCataloguePrefix(description,reference){
 const explicit=description.match(/^\s*(?:supplier|vendor|catalog(?:ue)?)\s+(?:code|ref(?:erence)?|sku)\s*[:#]?\s+([A-Z0-9./-]+)(?:\s*[:|]\s*|\s+[-–—]\s+|\s+)([\s\S]+)$/i);
 if(explicit&&/[a-z]{3,}/i.test(explicit[2]))return {code:explicit[1],description:explicit[2].trim(),explicit:true};
 const implicit=description.match(/^\s*([A-Z]{2,}[A-Z0-9]*[-./]?\d[A-Z0-9./-]*)(?:[ \t]*\r?\n[ \t]*|[ \t]*[:|][ \t]*|[ \t]+[-–—][ \t]+|[ \t]{2,})([\s\S]+)$/);
 if(!implicit||!/[a-z]{3,}/i.test(implicit[2]))return null;
 const [,code,words]=implicit;
 if(code.toLowerCase()===String(reference||'').toLowerCase()||/^(?:DN|PN|NPS|SS|AISI|ASTM|ISO|IMPA|IP|SCH|ANSI)\d/i.test(code))return null;
 return {code,description:words.trim(),explicit:false};
}
export function toNexaCode(row,kind='offer'){
 const raw=kind==='item'?{...(row.raw_json||{}),...(row.corrections_json||{}),...row}:row,description=String(raw.description??'');
 const fields=[['description',description],['drawing',raw.drawingPosition??raw.drawing??''],['drawingReference',raw.drawingReference??''],['notes',raw.technicalNotes??raw.notes??raw.lead_time??'']].filter(([,v])=>String(v).trim());
 const reference=raw.makerReference??raw.maker_reference??null;
 const catalogue=kind==='offer'?supplierCataloguePrefix(description,reference):null;
 const spec=extractSpecifications(fields);
 const makerReference=catalogue?.explicit&&String(reference??'').toLowerCase()===catalogue.code.toLowerCase()?null:reference;
 const matchingDescription=catalogue?.description||description;
 const manufacturer=(raw.identifierBasis==='pilot-v1'&&String(raw.manufacturer||'').trim().toUpperCase())||spec.manufacturer;
 return {version:NEXACODE_VERSION,kind,originalDescription:description,matchingDescription,normalizedDescription:normalizeProductText(matchingDescription),category:spec.category,manufacturer,model:spec.model,partNumber:makerReference,impaCode:impa(raw.impaCode??raw.impa_code),clientItemReference:raw.clientItemNumber??raw.client_item_number??null,drawing:raw.drawingPosition??raw.drawing??null,drawingReference:raw.drawingReference??null,technicalNotes:raw.technicalNotes??raw.notes??null,specifications:spec.attributes,sourceInconsistencies:spec.inconsistencies,quantity:raw.quantity??null,originalUom:raw.uom??null,canonicalUom:canonicalUom(raw.uom),unitPrice:raw.unitPrice??raw.unit_price??null,currency:raw.currency??null,source:{page:raw.sourcePage??raw.source_page??null,sheet:raw.sourceSheet??raw.source_sheet??null,cells:raw.sourceCells??raw.source_cells??[],evidence:raw.sourceEvidence??raw.source_evidence??null,warnings:raw.warnings??null},reviewStatus:raw.reviewStatus??raw.review_status??null,alternative:raw.isAlternative===true||raw.is_alternative===true};
}
