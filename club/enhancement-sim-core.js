/* Local enhancement state machine. No DOM, HTTP, storage or real game actions. */
(function(root){
'use strict';
const ABSOLUTE_ATTEMPTS=10000,MAX_BATCH=25,MAX_HISTORY=200,MAX_PRICE=1e15,MAX_TOTAL=Number.MAX_SAFE_INTEGER;
const OVR_BONUS=[0,0,1,2,4,6,8,11,15,17,19,21,24,27];
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const copy=v=>JSON.parse(JSON.stringify(v));
const round=v=>Math.round(v*1e6)/1e6;
class SimulationError extends Error{constructor(code){super(code);this.code=code;}}
const fail=code=>{throw new SimulationError(code);};
function number(v,min,max,code,integer=false){if(!finite(v)||v<min||v>max||integer&&!Number.isSafeInteger(v))fail(code);return v;}
const level=v=>number(v,1,13,'bad_level',true);
const money=v=>number(v,0,MAX_PRICE,'bad_price',true);
const optionalMoney=v=>v==null?null:money(v);
const validSpid=v=>Number.isSafeInteger(v)&&v>=100000&&v<=999999999999;
function effectiveGauge(gauge,eventBoost=0){number(gauge,0,100,'bad_gauge');if(![0,25,35].includes(eventBoost))fail('bad_event');return round(Math.min(100,gauge*(1+eventBoost/100)));}
function normalizeMeta(meta){
 if(!meta||!Array.isArray(meta.success)||meta.success.length<12||!Array.isArray(meta.recovery)||meta.recovery.length<12)fail('meta_missing');
 const success=meta.success.slice(0,12).map(p=>number(p,0,1,'bad_success_table'));
 const recovery=meta.recovery.slice(0,12).map((r,i)=>{if(!Array.isArray(r)||!r.length||r.length>i+1||r.some(p=>!finite(p)||p<0||p>1)||Math.abs(r.reduce((a,b)=>a+b,0)-1)>1e-7)fail('bad_recovery_table');return [...r];});
 return{...copy(meta),success,recovery};
}
function normalizeMaterials(input,targetSpid,currentLevel){
 if(!Array.isArray(input)||input.length>5)fail('bad_materials');
 return input.map((m,i)=>{
  if(!m||typeof m!=='object')fail('bad_materials');
  const spid=m.spid==null?null:m.spid;
  if(spid!==null&&!validSpid(spid))fail('bad_spid');
  if(spid!==null&&validSpid(targetSpid)&&spid%1000000===targetSpid%1000000)fail('same_player_unsupported');
  const grade=level(m.grade??1),ovr=m.ovr==null?null:number(m.ovr,1,400,'bad_ovr');
  if(spid===null&&ovr===null)fail('material_missing');
  const price=optionalMoney(m.price??(Array.isArray(m.bp)?m.bp[grade-1]:null));
  const gauge=m.gauge==null?null:number(m.gauge,0,100,'bad_gauge');
  const gaugeIncludesEvent=m.gaugeIncludesEvent===true,gaugeEventBoost=gaugeIncludesEvent?(m.gaugeEventBoost??0):0;
  if(![0,25,35].includes(gaugeEventBoost))fail('bad_event');
  return{...copy(m),spid,grade,ovr,price,gauge,manual:m.manual===true||spid===null,gaugeIncludesEvent,gaugeEventBoost,
   gaugeLevel:gauge===null?null:level(m.gaugeLevel??currentLevel),slot:i};
 });
}
function materialIdentity(materials){return materials.map(m=>m.spid===null?`ovr:${m.ovr}|${m.grade}`:`spid:${m.spid}|${m.grade}`).sort().join(',');}
function fullMaterialSignature(materials){return JSON.stringify(materials.map(m=>[m.spid,m.grade,m.ovr,m.price,m.gauge,m.gaugeLevel,m.gaugeIncludesEvent,m.gaugeEventBoost]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));}
function materialContribution(m,eventBoost){return m.gaugeIncludesEvent===true?m.gaugeEventBoost===eventBoost?m.gauge:null:m.gauge*(1+eventBoost/100);}
function chooseRecoveryLevel(probabilities,u){
 number(u,0,1,'bad_rng');if(u===1)fail('bad_rng');let total=0;
 for(let i=0;i<probabilities.length;i++){total+=probabilities[i];if(u<total||i===probabilities.length-1)return i+1;}
 fail('bad_recovery_table');
}
function findCheapestCombination(candidates,options={}){
 const minBoost=number(options.minBoost??100,0,100,'bad_min_boost'),eventBoost=options.eventBoost??0;
 if(![0,25,35].includes(eventBoost))fail('bad_event');
 const maxMaterials=number(options.maxMaterials??5,1,5,'bad_material_count',true),maxNodes=number(options.maxNodes??60000,1,60000,'bad_search_limit',true);
 if(!Array.isArray(candidates)||!candidates.length||candidates.length>16)return{complete:false,reason:'candidates_missing',materials:[],nodes:0};
 const valid=[];let incomplete=false;
 for(let i=0;i<candidates.length;i++){
  const m=candidates[i];if(!m||!finite(m.gauge)||m.gauge<0||m.gauge>100||!Number.isSafeInteger(m.price)||m.price<0||m.price>MAX_PRICE||options.level!=null&&m.gaugeLevel!=null&&m.gaugeLevel!==options.level||materialContribution(m,eventBoost)===null){incomplete=true;continue;}
  const quantity=number(m.quantity??1,1,5,'bad_material_count',true);valid.push({...copy(m),quantity,index:i,contribution:materialContribution(m,eventBoost)});
 }
 if(!valid.length)return{complete:false,reason:'candidate_quote_required',materials:[],nodes:0};
 valid.sort((a,b)=>a.price-b.price||b.gauge-a.gauge||a.index-b.index);
 let best=null,nodes=0,bounded=false;const taken=Array(valid.length).fill(0);
 const compare=(a,b)=>a.cost-b.cost||a.count-b.count||a.gauge-b.gauge||a.signature.localeCompare(b.signature);
 function visit(from,count,gauge,cost){
  if(++nodes>maxNodes){bounded=true;return;}
  if(count&&Math.min(100,gauge)+1e-8>=minBoost){const row={cost,count,gauge:round(Math.min(100,gauge/(1+eventBoost/100))),effectiveGauge:round(Math.min(100,gauge)),signature:taken.join(','),materials:valid.flatMap((m,i)=>Array.from({length:taken[i]},()=>({...m,quantity:1})))};if(!best||compare(row,best)<0)best=row;return;}
  if(count===maxMaterials)return;
  for(let i=from;i<valid.length&&!bounded;i++){if(taken[i]>=valid[i].quantity)continue;const next=cost+valid[i].price;if(next>MAX_TOTAL||best&&next>best.cost)continue;taken[i]++;visit(i,count+1,gauge+valid[i].contribution,next);taken[i]--;}
 }
 visit(0,0,0,0);
 if(best){delete best.signature;best.materials=best.materials.map(({index,quantity,contribution,...m})=>m);}
 return{complete:!bounded&&!incomplete,reason:bounded?'search_limit':incomplete?'candidate_quote_required':best?null:'min_boost_unreachable',materials:best?.materials||[],cost:best?.cost??null,gauge:best?.gauge??null,effectiveGauge:best?.effectiveGauge??null,count:best?.count??0,nodes};
}
function createSession(input={},dependencies={}){
 let meta=normalizeMeta(input.meta),rng=dependencies.rng||(()=>{if(root.crypto?.getRandomValues){const n=new Uint32Array(1);root.crypto.getRandomValues(n);return n[0]/4294967296;}return Math.random();}),clock=dependencies.now||Date.now;
 let card=null,currentLevel=1,initialLevel=1,materials=[],eventBoost=0,keepMaterials=true,protection={enabled:false,percent:100,cost:null,assumption:false},gradePrices=Array(13).fill(null);
 let initialValue=null,materialSpent=0,protectionSpent=0,totalAttempts=0,successes=0,failures=0,protectedCount=0,history=[],historyOmitted=0,revision=0,runCounter=0,auto=null;
 const quotes=new Map();
 const quoteKey=(g=currentLevel,event=eventBoost)=>`${g}:${event}`;
 const inputsSignature=()=>JSON.stringify([card?.spid,currentLevel,eventBoost,fullMaterialSignature(materials),protection.enabled,protection.percent,protection.cost,protection.costLevel,protection.assumption,keepMaterials]);
 const token=()=>({revision,generation:runCounter,signature:inputsSignature(),level:currentLevel,targetSpid:card?.spid??null});
 const tokenMatches=t=>!!t&&t.revision===revision&&t.generation===runCounter&&t.signature===inputsSignature()&&t.level===currentLevel&&t.targetSpid===card?.spid;
 function mergePrices(base,value){
  const next=[...base];if(value==null)return next;
  if(!Array.isArray(value)&&(typeof value!=='object'||!value))fail('bad_prices');
  const entries=Array.isArray(value)?value.map((v,i)=>[i+1,v]):Object.entries(value);
  for(const[g,v]of entries){const n=Number(g);level(n);if(v!=null)next[n-1]=money(v);}return next;
 }
 function putPrices(value){gradePrices=mergePrices(gradePrices,value);}
 function cardPrice(g){return gradePrices[g-1]??null;}
 function costs(){const additional=materialSpent+protectionSpent,value=cardPrice(currentLevel);return{material:materialSpent,protection:protectionSpent,additional,initial:initialValue,total:initialValue===null?null:initialValue+additional,cardValue:value,cardValueChange:value===null||initialValue===null?null:value-initialValue,netProfit:value===null||initialValue===null?null:value-initialValue-additional};}
 function stop(reason='user'){
  runCounter++;if(auto)auto={...auto,running:false,waiting:false,reason,endedAt:clock()};return snapshot();
 }
 function quoteForCurrent(){
  const q=quotes.get(quoteKey());if(q&&q.identity===materialIdentity(materials))return q;
  // Explicit per-card gauge entries are a manual model for this exact stage only.
  if(materials.length&&materials.every(m=>(m.manual===true||m.spid===null)&&m.gauge!==null&&m.gaugeLevel===currentLevel&&materialContribution(m,eventBoost)!==null))return{level:currentLevel,event:eventBoost,gauge:Math.min(100,materials.reduce((n,m)=>n+materialContribution(m,eventBoost),0)),includesEvent:true,identity:materialIdentity(materials),manual:true,materialValue:null,protection:null};
  return null;
 }
 function protectionPlan(q){
  const quoted=q?.protection||{},available=quoted.available===true?true:quoted.available===false?false:null;
  const stagePolicy=auto?.running&&Array.isArray(auto.protectionLevels);
  const configured=stagePolicy?{...protection,enabled:currentLevel>=5&&auto.protectionLevels.includes(currentLevel),percent:auto.protectionPercent}:protection;
  const out={...copy(configured),available,verified:false,costVerified:false,cost:null,keepsMaterialsOnProtectedFailure:false,reason:null};
  if(!configured.enabled||configured.percent===0){out.percent=0;out.cost=0;return out;}
  const min=Number.isInteger(quoted.min_grade)?quoted.min_grade:meta.protection?.min_grade??meta.protection_rules?.min_grade??5;
  if(currentLevel<min||currentLevel>=13||available===false){out.reason='protection_unavailable';return out;}
  const exact=quoted.percent===configured.percent&&Number.isSafeInteger(quoted.cost)&&quoted.cost>=0&&quoted.cost<=MAX_PRICE?quoted.cost:null;
  const scaled=Number.isSafeInteger(quoted.cost_full)&&quoted.cost_full>=0&&quoted.cost_full<=MAX_PRICE?quoted.cost_full*configured.percent/100:null;
  const quotedManual=quoted.manual_cost===true&&Number.isSafeInteger(quoted.cost_full)&&quoted.cost_full>=0&&quoted.cost_full<=MAX_PRICE;
  if(stagePolicy&&quotedManual){out.cost=exact??Math.round(scaled);out.assumption=true;out.costLevel=currentLevel;out.reason='manual_protection_assumption';return out;}
  if(configured.assumption&&configured.cost!==null&&configured.costLevel===currentLevel){out.cost=configured.cost;out.reason='manual_protection_assumption';return out;}
  if(quotedManual){out.cost=exact??Math.round(scaled);out.assumption=true;out.costLevel=currentLevel;out.reason='manual_protection_assumption';return out;}
  if(available===true&&quoted.verified===true&&quoted.cost_verified!==false&&(exact!==null||Number.isSafeInteger(scaled))){
   out.cost=exact??scaled;out.verified=true;out.costVerified=true;
   out.keepsMaterialsOnProtectedFailure=quoted.keeps_materials_on_protected_failure===true&&quoted.material_retention_verified===true;return out;
  }
  out.reason='protection_cost_required';return out;
 }
 function plan(){
  if(!card)return{reason:'card_missing'};if(currentLevel>=13)return{reason:'max_level'};if(!materials.length)return{reason:'materials_missing'};
  const q=quoteForCurrent();if(!q||q.gauge===null)return{reason:'quote_required',pendingQuote:{level:currentLevel,eventBoost,signature:inputsSignature()}};
  if(q.includesEvent&&q.event!==eventBoost)return{reason:'quote_required',pendingQuote:{level:currentLevel,eventBoost,signature:inputsSignature()}};
  const gauge=q.includesEvent?q.gauge:effectiveGauge(q.gauge,eventBoost);
  const manualPrices=materials.some(m=>m.manual||m.manualPrice===true),knownPrices=materials.every(m=>m.price!==null);
  const materialCost=!q.manual&&!manualPrices&&q.materialValue!==null?q.materialValue:knownPrices?materials.reduce((n,m)=>n+m.price,0):q.materialValue;
  if(!Number.isSafeInteger(materialCost)||materialCost<0||materialCost>MAX_TOTAL)return{reason:'material_cost_required'};
  const protect=protectionPlan(q);if(protect.enabled&&protect.cost===null)return{reason:protect.reason||'protection_cost_required',gauge,protection:protect};
  return{reason:null,quote:q,gauge,baseGauge:q.includesEvent&&eventBoost!==0?null:q.gauge,probability:meta.success[currentLevel-1]*gauge/100,materialCost,protectionCost:protect.cost,protection:protect};
 }
 function snapshot(){
  const p=plan(),q=quoteForCurrent(),pro=protectionPlan(q);
  const modelAssumptions=[];
  if(q?.manual)modelAssumptions.push('manual_gauge');
  if(eventBoost)modelAssumptions.push(q?.includesEvent?'official_helper_event_comparison':'event_gauge_assumption');
  if(pro.enabled&&pro.assumption)modelAssumptions.push('manual_protection_cost');
  if(keepMaterials)modelAssumptions.push('selected_materials_reused_and_charged_each_attempt');
  const currentOvr=finite(card?.base_ovr)?card.base_ovr+OVR_BONUS[currentLevel]:card?.grade===currentLevel&&finite(card?.ovr)?card.ovr:null;
  const plannedCosts=p.reason===null?{material:p.materialCost,protection:p.protectionCost,total:p.materialCost+p.protectionCost,reason:null}:{material:null,protection:null,total:null,reason:p.reason};
  return copy({version:1,card,currentLevel,currentOvr,initialLevel,materials,eventBoost,keepMaterials,protection:pro,gradePrices,revision,
   gauge:p.baseGauge??q?.gauge??null,effectiveGauge:p.gauge??null,successPercent:finite(p.probability)?round(p.probability*100):currentLevel===13?0:null,
   quoteRequired:p.reason==='quote_required',reason:p.reason,plannedCosts,costs:costs(),counts:{attempts:totalAttempts,successes,failures,protected:protectedCount},history,historyOmitted,
   auto:auto?{...auto,spent:costs().additional-auto.startSpent}:null,assumptions:modelAssumptions,limits:{attempts:ABSOLUTE_ATTEMPTS,batch:MAX_BATCH,history:MAX_HISTORY}});
 }
 function normalizeProtection(value,base=protection,atLevel=currentLevel){
  const p={...base,...value};if(typeof p.enabled!=='boolean')fail('bad_protection');number(p.percent,0,100,'bad_protection');p.cost=optionalMoney(p.cost);p.assumption=p.assumption===true;
  if(p.enabled&&p.percent===0&&p.cost>0)fail('bad_protection_cost');
  const costLevel=p.assumption&&p.cost!==null?level(value.costLevel??(own(value,'cost')?atLevel:p.costLevel??atLevel)):null;
  return{enabled:p.enabled,percent:p.percent,cost:p.cost,costLevel,assumption:p.assumption};
 }
 function configure(patch={}){
  if(!patch||typeof patch!=='object')fail('bad_configuration');
  if(own(patch,'card')&&patch.card?.spid!==card?.spid||own(patch,'level')&&patch.level!==currentLevel)return reset({...configuration(),...patch});
  const nextMaterials=own(patch,'materials')?normalizeMaterials(patch.materials,card?.spid,currentLevel):materials;
  const nextEvent=patch.eventBoost??eventBoost;if(![0,25,35].includes(nextEvent))fail('bad_event');
  const nextProtection=own(patch,'protection')?normalizeProtection(patch.protection):protection;
  if(own(patch,'keepMaterials')&&typeof patch.keepMaterials!=='boolean')fail('bad_keep_materials');
  const materialsChanged=fullMaterialSignature(nextMaterials)!==fullMaterialSignature(materials);
  const nextMeta=own(patch,'meta')?normalizeMeta(patch.meta):meta,nextCard=own(patch,'card')?{...card,...copy(patch.card)}:card;
  let nextPrices=mergePrices(gradePrices,patch.gradePrices);
  if(own(patch,'card')){nextPrices=mergePrices(nextPrices,patch.card.bp);if(patch.card.price!=null&&(patch.card.grade==null||patch.card.grade===currentLevel))nextPrices[currentLevel-1]=money(patch.card.price);}
  stop('inputs_changed');revision++;materials=nextMaterials;eventBoost=nextEvent;protection=nextProtection;keepMaterials=patch.keepMaterials??keepMaterials;
  meta=nextMeta;card=nextCard;gradePrices=nextPrices;
  if(materialsChanged)quotes.clear();
  if(cardPrice(initialLevel)!==null)initialValue=cardPrice(initialLevel);
  if(own(patch,'stageQuotes'))loadStageQuotes(patch.stageQuotes);
  return snapshot();
 }
 function configuration(){return{meta,card,level:currentLevel,materials,eventBoost,keepMaterials,protection,gradePrices};}
 function reset(next={}){
  const nextMeta=normalizeMeta(next.meta??meta),nextCard=own(next,'card')?next.card:card;
  if(!nextCard||!validSpid(nextCard.spid))fail('bad_card');
  const nextLevel=level(next.level??nextCard.grade??1),nextMaterials=normalizeMaterials(next.materials??[],nextCard.spid,nextLevel),nextEvent=next.eventBoost??0;
  if(![0,25,35].includes(nextEvent))fail('bad_event');
  if(next.keepMaterials!=null&&typeof next.keepMaterials!=='boolean')fail('bad_keep_materials');
  const nextProtection=normalizeProtection(next.protection||{},{enabled:false,percent:100,cost:null,assumption:false},nextLevel);
  let nextPrices=mergePrices(Array(13).fill(null),nextCard.bp);nextPrices=mergePrices(nextPrices,next.gradePrices);
  if(nextCard.price!=null&&(nextCard.grade==null||nextCard.grade===nextLevel))nextPrices[nextLevel-1]=money(nextCard.price);
  stop('reset');revision++;meta=nextMeta;card=copy(nextCard);currentLevel=nextLevel;initialLevel=nextLevel;materials=nextMaterials;eventBoost=nextEvent;keepMaterials=next.keepMaterials??true;
  protection=nextProtection;gradePrices=nextPrices;
  initialValue=cardPrice(initialLevel);materialSpent=0;protectionSpent=0;totalAttempts=0;successes=0;failures=0;protectedCount=0;history=[];historyOmitted=0;auto=null;quotes.clear();
  if(next.stageQuotes)loadStageQuotes(next.stageQuotes);return snapshot();
 }
 function acceptQuote(response,expectedLevel,expectedEvent,strict=true){
  if(!response||typeof response!=='object'||response.target_spid!==card.spid||response.current_grade!==expectedLevel)return false;
  const responseMaterials=Array.isArray(response.materials)?response.materials:materials;
  let normalized;try{normalized=normalizeMaterials(responseMaterials,card.spid,expectedLevel);}catch{return false;}
  if(strict&&materialIdentity(normalized)!==materialIdentity(materials))return false;
  const gauge=response.gauge==null?null:response.gauge;if(gauge!==null&&(!finite(gauge)||gauge<0||gauge>100))return false;
  const includesEvent=response.gauge_includes_event===true||response.event?.applied===true;
  const quoteEvent=response.event?.percent??0;
  if(![0,25,35].includes(quoteEvent)||includesEvent&&quoteEvent!==expectedEvent||!includesEvent&&quoteEvent!==0)return false;
  let materialValue;try{materialValue=optionalMoney(response.material_value);}catch{return false;}
  quotes.set(quoteKey(expectedLevel,expectedEvent),{level:expectedLevel,event:quoteEvent,gauge,includesEvent,materialValue,
   identity:materialIdentity(normalized),manual:response.manual===true||response.source==='manual',protection:response.protection?copy(response.protection):null});
  return true;
 }
 function loadStageQuotes(value){
  const entries=Array.isArray(value)?value.filter(q=>q&&typeof q==='object').map(q=>[q.current_grade,q]):Object.entries(value||{});
  for(const[g,q]of entries){const n=Number(g);if(q&&typeof q==='object'&&Number.isInteger(n)&&n>=1&&n<=12)acceptQuote({...q,target_spid:q.target_spid??card.spid,current_grade:q.current_grade??n,materials:q.materials??materials},n,q.event?.percent??eventBoost);}
 }
 function applyQuote(t,response){
  if(!tokenMatches(t))return false;
  let nextCard=card,nextPrices=gradePrices,nextMaterials=materials;
  try{
   const target=response?.target;
   if(target?.spid===card.spid){nextCard={...card,...copy(target)};nextPrices=mergePrices(nextPrices,target.bp);if(target.price!=null)nextPrices[currentLevel-1]=money(target.price);}
   nextPrices=mergePrices(nextPrices,response?.grade_prices);
   if(Array.isArray(response?.materials))nextMaterials=materials.map(m=>{const match=response.materials.find(p=>m.spid!==null?p.spid===m.spid&&(p.grade??1)===m.grade:p.spid==null&&p.ovr===m.ovr&&(p.grade??1)===m.grade);if(!match)return m;return{...m,...(match.name?{name:match.name}:{}),...(match.ovr!=null?{ovr:number(match.ovr,1,400,'bad_ovr')}:{}),...(!m.manual&&m.manualPrice!==true&&match.price!=null?{price:money(match.price)}:{})};});
  }catch{return false;}
  if(!acceptQuote(response,currentLevel,eventBoost))return false;
  card=nextCard;gradePrices=nextPrices;materials=nextMaterials;if(initialValue===null&&cardPrice(initialLevel)!==null)initialValue=cardPrice(initialLevel);
  if(response.stage_quotes)loadStageQuotes(response.stage_quotes);
  if(auto?.running&&auto.waiting)auto={...auto,waiting:false,reason:null};return true;
 }
 function doAttempt(budgetLeft=null){
  if(totalAttempts>=ABSOLUTE_ATTEMPTS)return{ok:false,reason:'absolute_attempt_limit'};
  const p=plan();if(p.reason)return{ok:false,reason:p.reason,pendingQuote:p.pendingQuote};
  const worstCost=p.materialCost+p.protectionCost;
  if(!Number.isSafeInteger(worstCost)||costs().additional+worstCost>MAX_TOTAL||initialValue!==null&&initialValue+costs().additional+worstCost>MAX_TOTAL)return{ok:false,reason:'cost_limit'};
  if(budgetLeft!==null&&worstCost>budgetLeft)return{ok:false,reason:'budget_limit'};
  const attemptRevision=revision,attemptGeneration=runCounter;
  let u;try{u=rng();}catch{return{ok:false,reason:'rng_error'};}if(!finite(u)||u<0||u>=1)return{ok:false,reason:'rng_error'};
  if(revision!==attemptRevision||runCounter!==attemptGeneration)return{ok:false,reason:'cancelled'};
  const from=currentLevel,pct=p.protection.percent/100;let to=from,result;
  if(u<p.probability){to=from+1;result='success';}
  else if(u<p.probability+(1-p.probability)*pct)result='protected';
  else{const denominator=(1-p.probability)*(1-pct);to=chooseRecoveryLevel(meta.recovery[from-1],denominator>0?(u-p.probability-(1-p.probability)*pct)/denominator:0);result='failure';}
  const materialReturned=result==='protected'&&p.protection.keepsMaterialsOnProtectedFailure;
  const materialCost=materialReturned?0:p.materialCost,protectionCost=p.protectionCost;
  materialSpent+=materialCost;protectionSpent+=protectionCost;totalAttempts++;if(result==='success')successes++;else if(result==='protected')protectedCount++;else failures++;
  currentLevel=to;revision++;
  const retained=keepMaterials||materialReturned;
  if(!retained){materials=[];quotes.clear();}
  const entry={id:totalAttempts,at:clock(),from,to,result,gauge:p.gauge,successPercent:round(p.probability*100),eventBoost,
   materialCost,protectionCost,totalCost:materialCost+protectionCost,additionalCost:costs().additional,cardValue:cardPrice(to),netProfit:costs().netProfit,
   materialsRetained:retained,protectionMaterialRetained:materialReturned,manualProtection:p.protection.assumption===true};
  history.push(entry);if(history.length>MAX_HISTORY){history.shift();historyOmitted++;}return{ok:true,attempt:copy(entry)};
 }
 function attempt(){if(auto?.running)stop('manual_attempt');const r=doAttempt();return{...r,state:snapshot()};}
 function startAuto(options={}){
  const targetLevel=level(options.targetLevel??13),minBoost=number(options.minBoost??0,0,100,'bad_min_boost'),maxAttempts=number(options.maxAttempts??1000,1,ABSOLUTE_ATTEMPTS,'bad_attempt_limit',true);
  const budget=options.budget==null?MAX_TOTAL:number(options.budget,0,MAX_TOTAL,'bad_budget',true),strategy=options.strategy??'fixed';
  if(!['fixed','cheapest'].includes(strategy))fail('bad_strategy');
  if(options.candidates!=null&&(!Array.isArray(options.candidates)||!options.candidates.length||options.candidates.length>16))fail('bad_candidates');
  const candidates=options.candidates?options.candidates.map(m=>({...normalizeMaterials([m],card?.spid,currentLevel)[0],quantity:number(m.quantity??1,1,5,'bad_material_count',true)})):null;
  if(options.protectionLevels!=null&&(!Array.isArray(options.protectionLevels)||options.protectionLevels.length>8||options.protectionLevels.some(g=>!Number.isInteger(g)||g<5||g>12)))fail('bad_protection_levels');
  const protectionLevels=options.protectionLevels==null?null:[...new Set(options.protectionLevels)],protectionPercent=number(options.protectionPercent??protection.percent,0,100,'bad_protection');
  stop('restarted');const runId=++runCounter;auto={runId,running:true,waiting:false,reason:null,targetLevel,minBoost,maxAttempts,budget,strategy,
   attempts:0,startSpent:costs().additional,startedAt:clock(),candidates,protectionLevels,protectionPercent};
  if(currentLevel>=targetLevel){auto.running=false;auto.reason='target_reached';return{ok:false,reason:'target_reached',runId,state:snapshot()};}
  return{ok:true,runId,state:snapshot()};
 }
 function applyCandidates(runId,quotedLevel,candidates){
  if(!auto?.running||!auto.waiting||auto.runId!==runId||runCounter!==runId||quotedLevel!==currentLevel||!['candidate_quote_required','candidates_missing','search_limit'].includes(auto.reason))return false;
  if(!Array.isArray(candidates)||!candidates.length||candidates.length>16)return false;
  let next;
  try{next=candidates.map(m=>({...normalizeMaterials([m],card.spid,currentLevel)[0],quantity:number(m.quantity??1,1,5,'bad_material_count',true)}));}
  catch{return false;}
  if(next.some(m=>m.gauge===null||m.gaugeLevel!==currentLevel||m.price===null||materialContribution(m,eventBoost)===null))return false;
  revision++;auto={...auto,candidates:next,waiting:false,reason:null};return true;
 }
 function stepAuto(runId,maxBatch=10){
  if(!auto||runId!==auto.runId||runId!==runCounter)return{running:false,waiting:false,reason:'cancelled',runId,attempts:[],state:snapshot()};
  if(!auto.running)return{running:false,waiting:false,reason:auto.reason,runId,attempts:[],state:snapshot()};
  const batch=number(maxBatch,1,MAX_BATCH,'bad_batch',true),logs=[];
  for(let i=0;i<batch;i++){
   if(runId!==runCounter||!auto.running)break;
   if(currentLevel>=auto.targetLevel){auto.running=false;auto.reason='target_reached';break;}
   if(auto.attempts>=auto.maxAttempts){auto.running=false;auto.reason='attempt_limit';break;}
   if(auto.strategy==='cheapest'){
    const candidates=auto.candidates||materials,recommendation=findCheapestCombination(candidates,{minBoost:auto.minBoost,eventBoost,level:currentLevel});
    if(!recommendation.complete){auto.waiting=true;auto.reason=recommendation.reason||'candidate_quote_required';return{running:true,waiting:true,reason:auto.reason,runId,pendingQuote:{level:currentLevel,eventBoost,signature:inputsSignature()},attempts:logs,state:snapshot()};}
    if(!recommendation.materials.length){auto.running=false;auto.reason=recommendation.reason||'min_boost_unreachable';break;}
    const chosen=normalizeMaterials(recommendation.materials,card.spid,currentLevel);
    const differentIdentity=materialIdentity(chosen)!==materialIdentity(materials),differentValues=fullMaterialSignature(chosen)!==fullMaterialSignature(materials);
    if(differentIdentity||differentValues&&chosen.some(m=>m.manual)){materials=chosen;quotes.clear();revision++;}
    else if(differentValues&&!quotes.has(quoteKey())){materials=chosen;revision++;}
   }
   const p=plan();
   if(p.reason==='quote_required'){auto.waiting=true;auto.reason='quote_required';return{running:true,waiting:true,reason:'quote_required',pendingQuote:p.pendingQuote,runId,attempts:logs,state:snapshot()};}
   if(p.reason==='protection_cost_required'){auto.waiting=true;auto.reason='protection_cost_required';return{running:true,waiting:true,reason:'protection_cost_required',pendingQuote:{level:currentLevel,part:'protection',signature:inputsSignature()},runId,attempts:logs,state:snapshot()};}
   if(p.reason){auto.running=false;auto.reason=p.reason;break;}
   if(p.gauge+1e-8<auto.minBoost){auto.running=false;auto.reason='min_boost';break;}
   const spent=costs().additional-auto.startSpent,r=doAttempt(auto.budget-spent);
   if(!r.ok){auto.running=false;auto.reason=r.reason;break;}
   auto.attempts++;auto.waiting=false;auto.reason=null;logs.push(r.attempt);
  }
  if(auto.running&&currentLevel>=auto.targetLevel){auto.running=false;auto.reason='target_reached';}
  if(auto.running&&auto.attempts>=auto.maxAttempts){auto.running=false;auto.reason='attempt_limit';}
  return{running:auto.running,waiting:auto.waiting,reason:auto.reason,runId,attempts:logs,state:snapshot()};
 }
 reset(input);
 return Object.freeze({getState:snapshot,configure,quoteToken:token,applyQuote,applyCandidates,attempt,startAuto,stepAuto,stop,reset});
}
root.NVEnhancementSimCore=Object.freeze({createSession,effectiveGauge,normalizeMaterials,chooseRecoveryLevel,findCheapestCombination,
 SimulationError,ABSOLUTE_ATTEMPTS,MAX_BATCH,MAX_HISTORY,OVR_BONUS:Object.freeze(OVR_BONUS)});
})(globalThis);
