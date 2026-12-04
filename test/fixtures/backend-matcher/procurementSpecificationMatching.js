const stainlessGrade = /\b(?:stainless\s*steel|s[./\s]*s\.?|aisi)(?:\s*[-:]?\s*)(304|316(?:[ -]*l)?)\b/gi;
export const normalizeStainlessGrade = text => text.replace(stainlessGrade, (_, grade) => `ss${gradeCode(grade)}`);

const gradeCode = grade => grade.toLowerCase().replace(/[ -]/g,'');

const pressureFactors = {bar:100, psi:6.894757293168, kpa:1, mpa:1000};
const pressureNumber = String.raw`[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const pressurePattern = new RegExp(String.raw`(?<![\w.,/+-])(?:(test|hydrostatic|burst)(?:\s+(?:test|pressure|rating))*[\s:=]+)?(${pressureNumber})(?:\s*(?:[-–—]|to)\s*(${pressureNumber}))?\s*(bar|psi|kpa|mpa)\b`, 'g');
function sameValue(key, a, b) {
 if(typeof a!=='number'||typeof b!=='number')return a===b;
 const tolerance = ['pressureRating','testPressure','burstPressure'].includes(key) ? Math.max(Math.abs(a),Math.abs(b))*0.0025 : key==='ratedLoad' ? 0.05 : 0.01;
 return Math.abs(a-b)<=tolerance;
}

const maritimeWords = {
 pncl:'pencil', brsh:'brush', rnd:'round', nyln:'nylon', ndle:'needle', chsl:'chisel', shvl:'shovel',
 cplg:'coupling', pneu:'pneumatic', pnt:'paint', rlr:'roller', hdl:'handle', dck:'deck', lng:'long',
 sprng:'spring', clmp:'clamp', univ:'universal', thd:'thread', mmw:'mm width', lub:'lubricant',
 std:'standard', dr:'door', clsr:'closer', lvr:'lever', tmblr:'tumbler', mrtse:'mortise', lck:'lock',
 wre:'wire', msh:'mesh', spr:'spare', ndles:'needles', chppng:'chipping', hammr:'hammer', shnk:'shank',
 ext:'extension', grndr:'grinder', wtrprf:'waterproof', jkt:'jacket', rchrgbl:'rechargeable',
 hd:'head', lmp:'lamp', sq:'square', sht:'sheet', hse:'hose', blde:'blade', hng:'hung',
 hnd:'hand', bsn:'basin', trp:'trap', plg:'plug', chn:'chain', shwr:'shower', cttn:'cotton',
 wrk:'working', glv:'glove', slp:'slip', dts:'dots', orng:'orange', blk:'black', rbbr:'rubber',
 rnct:'raincoat', sz:'size', slng:'sling', blt:'belt', dshwsh:'dishwashing', liq:'liquid',
 flr:'floor', strppr:'stripper',
};
export const expandMaritimeTerms = text => {
 let expanded=text.replace(/\bw\/\s*/g,'with ')
 .replace(/\b[a-z]+\b/g, word=>Object.hasOwn(maritimeWords,word)?maritimeWords[word]:word);
 expanded=expanded.replace(/\bs\s*\/\s*s\b/g,'stainless steel')
  .replace(/\b(?:m|f)\s+(?=(?:pt|pf|npt|bspt?|bspp)\s*[\d])/g, token=>token.trim()==='m'?'male thread ':'female thread ');
 if(/\bsling\b/.test(expanded))expanded=expanded.replace(/\bpoly\b/g,'polyester');
 if(/\brope\b/.test(expanded))expanded=expanded.replace(/\b(?:pp|polypropylene)\b/g,'polypro').replace(/\bmono\b(?!-filament)/g,'mono-filament').replace(/\b3-?str\b/g,'3strand');
 return expanded;
};

const inchNumber = '(?:\\d+[ -]+\\d+/\\d+|\\d+/\\d+|\\d*\\.\\d+|\\d+)';
function inchValue(text) {
 const match=text.match(/^(?:(\d+)[ -]+)?(\d+)\/(\d+)$/);
 if(!match)return Number(text)*25.4;
 return Number(match[3])>0?(Number(match[1]||0)+Number(match[2])/Number(match[3]))*25.4:null;
}
const inches = new RegExp('(?<![\\d./-])('+inchNumber+')\\s*(?:"|″|inch(?:es)?\\b|in\\b)');
const thread = new RegExp('\\b(bspp|bspt|bsp|nptf|npt|pt|pf|g|r)\\s*[-:]?\\s*('+inchNumber+')(?![\\d./-])(?=\\s|$|["),;])');

const scale={mm:1,cm:10,m:1000,in:25.4,inch:25.4};
const measure=(s,re)=>{const m=s.match(re);return m?{value:Number(m[1])*scale[m[2]],evidence:m[0]}:null};
function parse(field,text){const s=expandMaritimeTerms(String(text).normalize('NFKC').toLowerCase()).replace(/×/g,'x').replace(/\bmetres?\b|(?<=\d)mtrs?\b|\bmtrs?\b/g,'m').replace(/\bmillimetres?\b/g,'mm').replace(/\bcentimetres?\b/g,'cm'),out=[];const add=(name,value,evidence)=>out.push({name,value,sourceField:field,evidence,origin:'document'});
 const size=s.match(/\b(?:mesh\s*[-:]?\s*)?(\d+)\s*x\s*(\d+)\s*(mm)?\b/);if(size)add('planarSize',`${size[1]}x${size[2]}${size[3]||''}`,size[0]);
 const piping = /\b(?:valve|pipe|flange|fitting|gasket|coupling)\b/.test(s);
 const nominalMm = piping && s.match(/\b(?:nominal\s+(?:size|diameter)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*mm|(\d+(?:\.\d+)?)\s*mm\s+nominal\s+(?:size|diameter))\b/);
 const explicitNominal = s.match(/\b(dn|nps)\s*[-:]?\s*(\d+(?:\.\d+)?)\b/);
 const physical = (nominalMm ? s.replace(nominalMm[0], ' ') : s)
  .replace(/(?<=")\s*cir(?:c(?:umference)?)?x(?=\d)/g,' cir length ');
 const dia=measure(physical,/\b(?:diameter|dia|diam|ø)\s*[:.]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inch|in)\b/);if(dia)add('diameter',dia.value,dia.evidence);
 for(const [name,re] of [['width',/\b(?:width|wid)\s*[:.]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)\b/],['height',/\b(?:height|ht)\s*[:.]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)\b/],['thickness',/\b(?:thickness|thk)\s*[:.]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)\b/]]){const m=measure(s,re);if(m)add(name,m.value,m.evidence)}
 const slingDimensions=/\bsling\b/.test(s)&&s.match(/\b(\d+(?:\.\d+)?)\s*mm\s*(?:wide\s*)?x\s*(\d+(?:\.\d+)?)\s*m\b/);
 if(slingDimensions){
  add('width',Number(slingDimensions[1]),slingDimensions[0]);
  add('length',Number(slingDimensions[2])*1000,slingDimensions[0]);
 }
 const reverseWidth=measure(s,/\b(\d+(?:\.\d+)?)\s*(mm|cm|m)\s*(?:wide|width|w)\b/);
 if(reverseWidth&&!out.some(x=>x.name==='width'))add('width',reverseWidth.value,reverseWidth.evidence);
 if(!out.some(x=>x.name==='width')&&/\b(?:roller|deck brush)\b/.test(s)){
  const bare=measure(s,/\b(\d+(?:\.\d+)?)\s*(mm|cm)\b/);
  if(bare)add('width',bare.value,bare.evidence);
 }
 const mass=s.match(/\b(?:(?:maximum|max\.?)\s+)?(?:door\s+weight|(?:rated|safe\s+working|working)\s+load|wll|swl)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(kg(?:s)?|lb(?:s)?|t(?:onnes?)?)\b/);
 const load=mass||(/\bdoor\s+closer\b/.test(s)&&s.match(/\bmax(?:imum)?\.?\s*(\d+(?:\.\d+)?)\s*(kgs?|lbs?)\b/));
 if(load)add('ratedLoad',Number(load[1])*(load[2].startsWith('lb')?.45359237:load[2].startsWith('t')?1000:1),load[0]);
 const material=s.match(/\b(?:galvani[sz]ed\s+steel|stainless\s*steel)\b/);
 if(material)add('materialFamily',material[0].startsWith('galvan')?'galvanized steel':'stainless steel',material[0]);
 else if(s.match(stainlessGrade))add('materialFamily','stainless steel',s.match(stainlessGrade)[0]);
 const gender=s.match(/\b(male|female)\s+(?:pipe\s+)?thread(?:ed)?\b/);
 if(gender)add('threadGender',gender[1],gender[0]);
 const tail=/\b(?:coupling|hose)\b/.test(s)&&s.match(/\b(\d+(?:\.\d+)?)\s*(mm|cm)\s+(?:hose\s+)?(?:tail|end)\b/);
 const connection=s.match(/\b(?:hose\s+(?:tail|end)|(?:male|female)\s+thread(?:ed)?\b)/);
 if(connection||tail)add('couplingEnd',tail||connection[0].startsWith('hose')?'hose':'threaded',(connection||tail)[0]);
 const threadSpec=s.match(thread);
 if(threadSpec&&(threadSpec[1].length>1||/\bthread\b/.test(s))){
  const diameter=inchValue(threadSpec[2]);
  if(diameter!==null&&diameter>0){
   add('threadType',threadSpec[1],threadSpec[0]);
   add('threadSize',diameter,threadSpec[0]);
  }
 }
 const hoseSize=measure(s,/\bhose\s+(?:tail|end)\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)\b/);
 if(hoseSize||tail)add('hoseBore',hoseSize?.value??Number(tail[1])*scale[tail[2]],(hoseSize||{evidence:tail[0]}).evidence);
 const fractional=s.match(inches);
 if(fractional&&!threadSpec){
  const value=inchValue(fractional[1]);
  const suffix=s.slice(fractional.index+fractional[0].length);
  if(Number.isFinite(value)&&value>0)add(/^\s*cir(?:c(?:umference)?)?(?=\b|x)/.test(suffix)?'circumference':'inchSize',value,fractional[0]);
 }
 if(!dia&&/\b(?:pencil.*brush|brush.*pencil|grinder)\b/.test(s)){
  const bare=measure(s,/\b(\d+(?:\.\d+)?)\s*(mm|cm)\b/);
  if(bare&&!/\b(?:wide|width|length)\b/.test(s))add('diameter',bare.value,bare.evidence);
 }
 const reverseDia=measure(physical,/\b(\d+(?:\.\d+)?)\s*(mm|cm|m|inch|in)\s*(?:diameter|dia|diam)\b/);if(reverseDia&&!dia)add('diameter',reverseDia.value,reverseDia.evidence);
 if(explicitNominal)add('nominalSize',`${explicitNominal[1]}:${Number(explicitNominal[2])}`,explicitNominal[0]);
 if(nominalMm)add('nominalSize',`dn:${Number(nominalMm[1]||nominalMm[2])}`,nominalMm[0]);
 for(const m of s.matchAll(pressurePattern)){
  const factor=pressureFactors[m[4]];
  const value=Number(m[2].replaceAll(',',''))*factor;
  const name=m[1]==='burst'?'burstPressure':m[1]?'testPressure':'pressureRating';
  if(m[3]){
   const upper=Number(m[3].replaceAll(',',''))*factor;
   if(Number.isFinite(value)&&Number.isFinite(upper))add(name,`${value} to ${upper} kPa`,m[0]);
  }else if(Number.isFinite(value))add(name,value,m[0]);
 }
 for(const m of s.matchAll(stainlessGrade))add('materialGrade',`SS:${gradeCode(m[1])}`,m[0]);
 for(const m of s.matchAll(/\bcf\s*[- ]?\s*(8m|8)\b/g))add('materialGrade',`CF:${m[1]}`,m[0]);
 const explicitLength=measure(physical,/\b(?:length|l)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inch|in)\b/)
  ||measure(physical,/\b(\d+(?:\.\d+)?)\s*(mm|cm|m|inch|in)\s*(?:length|long)\b/)
  ||(/\brope\b/.test(s)&&measure(physical,/\bcir(?:c(?:umference)?)?\s*x\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)\b/));
 const length=explicitLength||(!out.some(x=>['width','height','thickness','hoseBore'].includes(x.name))&&measure(physical,/\b(\d+(?:\.\d+)?)\s*(mm|cm|m|inch|in)\b/));
 if(!slingDimensions&&length&&(explicitLength||!out.some(x=>x.name==='diameter')&&!size))add('length',length.value,length.evidence);
 for(const [name,re,prefix] of [['voltage',/\b(\d+(?:\.\d+)?)\s*(?:v|volts?)\b/,'V'],['frequency',/\b(\d+(?:\.\d+)?)\s*hz\b/,'Hz'],['current',/\b(\d+(?:\.\d+)?)\s*a\b/,'A'],['power',/\b(\d+(?:\.\d+)?)\s*(?:kw|w)\b/,'power'],['pressureClass',/\b(\d+)\s*(?:lb|lbs|class)\b/,'LB'],['bearingModel',/\bbearing\s*(?:model\s*)?(\d{4,6})\b/,'bearing'],['pipeSchedule',/\b(?:sch|schedule)\s*(\d+)\b/,'schedule']]){const m=s.match(re);if(m)add(name,`${prefix}:${m[1]}`,m[0])}
 for(const [name,re] of [['actuation',/\b(single|double)\s*[- ]?acting\b/],['normalState',/\bnormally\s*(open|closed)\b/],['ladderType',/\b(pilot|embarkation)\s+ladder\b/],['valveFunction',/\b(check|isolation)\s+valve\b/],['connection',/\b(flanged|threaded|welded)\b/],['certification',/\b(solas|med|atex)\b/]]){const m=s.match(re);if(m)add(name,m[1],m[0])}const reversed=s.match(/\bladder\s+(pilot|embarkation)\b/);if(reversed&&!out.some(x=>x.name==='ladderType'))add('ladderType',reversed[1],reversed[0]);return out}
export function extractSpecifications(fields){const attributes={},inconsistencies=[];for(const [field,text] of fields)for(const x of parse(field,text)){const old=attributes[x.name];if(old&&!sameValue(x.name,old.value,x.value))inconsistencies.push({attribute:x.name,left:old,right:x});else if(!old)attributes[x.name]=x}const s=expandMaritimeTerms(fields.map(x=>x[1]).join(' ').toLowerCase());let category=null;for(const [re,name] of [[/\bladder\b/,'ladder'],[/\bvalve\b/,'valve'],[/\bactuator\b/,'actuator'],[/\bbearing\b/,'bearing'],[/\bgauze\b|\bmesh\b/,'mesh'],[/\bmotor\b/,'motor'],[/\bcoupling\b/,'coupling'],[/\bsling\b/,'sling'],[/\brope\b/,'rope'],[/\broller\b/,'roller'],[/\bbrush\b/,'brush']])if(re.test(s)){category=name;break}return {attributes,inconsistencies,category,manufacturer:/\bebro\b/i.test(s)?'EBRO':null,model:s.match(/\beb\s*5[.\s]*1\b/i)?.[0]?.toUpperCase().replace(/\s+/g,' ')||null}}
export function compareSpecifications(left,right,{competing=[]}={}){
 const conflicts=[],missingCritical=[],missingNoncritical=[],shared=[],a=left.specifications||{},b=right.specifications||{};
 if(left.sourceInconsistencies?.length||right.sourceInconsistencies?.length)missingCritical.push('source fields disagree');
 if(left.category&&right.category&&left.category!==right.category)conflicts.push({attribute:'category',requested:left.category,quoted:right.category});
 for(const key of new Set([...Object.keys(a),...Object.keys(b)])){
  if(a[key]&&b[key]){
   const x=a[key].value,y=b[key].value;
   if(sameValue(key,x,y)){shared.push(key);continue;}
   if(['pressureRating','testPressure','burstPressure'].includes(key)&&typeof x!==typeof y)missingCritical.push(key);
   else if(key==='materialGrade'&&x.startsWith('CF:')!==y.startsWith('CF:'))missingCritical.push('material substitution requires review');
   else if(key==='nominalSize'&&x.split(':')[0]!==y.split(':')[0])missingCritical.push('nominal size standards require review');
   else conflicts.push({attribute:key,requested:x,quoted:y});
  }else{
   const variant=competing.some(c=>c!==left&&left.category&&c.category===left.category&&c.specifications?.[key]&&a[key]&&!sameValue(key,c.specifications[key].value,a[key].value)&&(!left.impaCode||!right.impaCode||c.impaCode===left.impaCode));
   const nominalVsDiameter=key==='nominalSize'&&(a.nominalSize&&b.diameter||b.nominalSize&&a.diameter);
   const technicalRequired=a[key]&&['pressureRating','ratedLoad','threadGender','threadType','threadSize','couplingEnd','hoseBore','connection'].includes(key);
   if(variant||nominalVsDiameter||technicalRequired||['actuation','normalState','ladderType','valveFunction'].includes(key))missingCritical.push(key);
   else missingNoncritical.push(key);
  }
 }
 if(left.manufacturer&&right.manufacturer&&left.manufacturer!==right.manufacturer)conflicts.push({attribute:'manufacturer',requested:left.manufacturer,quoted:right.manufacturer});
 if(left.model&&right.model&&left.model!==right.model)conflicts.push({attribute:'model',requested:left.model,quoted:right.model});
 if(left.category==='actuator'&&b.actuation&&!a.actuation)missingCritical.push('actuation');
 return {compatible:!conflicts.length&&!missingCritical.length,shared,conflicts,missingCritical:[...new Set(missingCritical)],missingNoncritical:[...new Set(missingNoncritical)]};
}
