/* NV enhancement simulator. Styling follows the requested reference; game rules come from the official adapter. */
(function(root){
'use strict';
const finite=n=>typeof n==='number'&&Number.isFinite(n),array=v=>Array.isArray(v)?v:[];
const BONUS=[0,0,1,2,4,6,8,11,15,17,19,21,24,27];
const decimal=v=>v===''||v==null?null:Number(v);
function priceFromEok(v){const n=decimal(v);if(!finite(n)||n<0||n>1e7)throw Error('가격은 0~1,000만 억 BP로 입력해 주세요.');const p=Math.round(n*1e8);if(!Number.isSafeInteger(p))throw Error('가격이 너무 커요.');return p;}
const priceToEok=v=>finite(v)?String(v/1e8):'';
const moneyText=v=>!finite(v)?'—':Math.abs(v)>=1e12?`${(v/1e12).toLocaleString('ko-KR',{maximumFractionDigits:3})}조 BP`:Math.abs(v)>=1e8?`${(v/1e8).toLocaleString('ko-KR',{maximumFractionDigits:3})}억 BP`:`${v.toLocaleString('ko-KR',{maximumFractionDigits:0})} BP`;
const percentText=v=>finite(v)?v.toLocaleString('ko-KR',{maximumFractionDigits:4})+'%':'—';
const compact=v=>!finite(v)?'확인 중':Math.abs(v)>=1e12?`${(v/1e12).toLocaleString('ko-KR',{maximumFractionDigits:2})}조`:Math.abs(v)>=1e8?`${(v/1e8).toLocaleString('ko-KR',{maximumFractionDigits:2})}억`:Math.abs(v)>=1e4?`${(v/1e4).toLocaleString('ko-KR',{maximumFractionDigits:1})}만`:v.toLocaleString('ko-KR',{maximumFractionDigits:0});
const gaugeSignature=(card,level,materials,event)=>JSON.stringify([card?.spid,level,event,materials.map(m=>[m.spid||null,m.grade||1,m.ovr??null,m.manual?m.gauge??null:null])]);
const bestOvr=p=>finite(p?.base_ovr)?p.base_ovr:Math.max(...Object.values(p?.pos||{}).filter(finite),0);
const errorReason=reason=>({no_card:'선수를 먼저 골라 주세요.',card_missing:'선수를 먼저 골라 주세요.',materials_missing:'재료를 먼저 골라 주세요.',no_materials:'재료를 먼저 골라 주세요.',cost_missing:'가격을 확인하지 못한 재료가 있어요. 가격을 직접 입력해 주세요.',quote_required:'현재 단계의 공식 게이지를 확인해 주세요.',quote_missing:'현재 단계의 공식 게이지를 확인해 주세요.',max_grade:'최고 강화 단계예요.',max_level:'최고 강화 단계예요.',material_cost_required:'재료 가격을 확인해 주세요. 재료 칸을 눌러 직접 입력할 수 있어요.',protection_cost_required:'보호 비용을 직접 확인한 뒤 입력해 주세요.',absolute_attempt_limit:'이번 화면의 모의 시도 한도에 도달했어요.',target_reached:'목표 강화에 도달했어요.',attempt_limit:'설정한 횟수만큼 진행했어요.',budget_limit:'설정한 추가지출 한도에서 멈췄어요.',min_boost:'설정한 최소 부스트 게이지에 미치지 못해 멈췄어요.',boost_low:'설정한 최소 부스트 게이지에 미치지 못해 멈췄어요.',user:'자동 강화를 중단했어요.',configuration_changed:'조건이 바뀌어 자동 강화를 중단했어요.',protection_unverified:'보호 비용을 직접 확인한 뒤 입력해 주세요.',protection_unavailable:'이 카드·단계에는 보호를 적용할 수 없어요.',session_limit:'이번 화면의 모의 시도 한도에 도달했어요.'}[reason]||'조건을 확인한 뒤 다시 시도해 주세요.');
function normalizeTotals(value){const out={attempts:0,success:0,failure:0,protected:0,cost:0};for(const key of Object.keys(out))if(Number.isSafeInteger(value?.[key])&&value[key]>=0)out[key]=value[key];return out;}
function normalizeBreakdown(value) {
 const result = { material: 0, protection: 0, loss: 0, pricedFailures: 0, unpricedFailures: 0 };
 for (const key of Object.keys(result)) {
  if (Number.isSafeInteger(value?.[key]) && value[key] >= 0) result[key] = value[key];
 }
 return result;
}
function addBreakdown(row, attempt, prices) {
 row.material += attempt.materialCost;
 row.protection += attempt.protectionCost;
 if (attempt.result !== 'failure' || attempt.to >= attempt.from) return;
 const before = prices[attempt.from - 1], after = prices[attempt.to - 1];
 if (!finite(before) || !finite(after)) {
  row.unpricedFailures++;
  return;
 }
 row.pricedFailures++;
 row.loss += Math.max(0, before - after);
}
async function render(c){
 const h=c.h,core=root.NVEnhancementSimCore;let session=null,meta=null,selected=null,latestQuote=null,quoteSerial=0,pickerSerial=0,candidateSerial=0,quoteBusy=false,autoTimer=null,quoteTimer=null,autoRequests=0,mode='manual',materialTab='recommended',candidateRows=[],recommendations=[],candidatesLevel=null,candidateKey='',candidatePending=false,manualProtectionCosts=new Map(),manualCardPrices=new Map(),protectionSlider=100,manualProtectionEnabled=false,autoProtectionLevels=new Set(),lastAttempt=null;
 const ovrRows=new Map(),ovrPending=new Set();const quoteCache=new Map();const getCachedQuote=key=>{const entry=quoteCache.get(key),now=Date.now();if(!entry||now-entry.at>=60*60*1000||entry.at>now||entry.quote.stale===true||finite(entry.quote.fetched_at)&&(entry.quote.fetched_at>now||now-entry.quote.fetched_at>=60*60*1000)){quoteCache.delete(key);return null;}return entry.quote;};const putCachedQuote=(key,quote)=>quoteCache.set(key,{quote,at:Date.now()});let totals=normalizeTotals(null);const storageKey='nv_enhancement_totals_v1:'+String(c.me?.id||'local');
 let breakdown = normalizeBreakdown(), cardTotals = new Map(), spendingScope = 'all';
 try {
  const stored = JSON.parse(localStorage.getItem(storageKey) || 'null');
  if (stored?.owner === String(c.me?.id || 'local')) {
   totals = normalizeTotals(stored.totals);
   breakdown = normalizeBreakdown(stored.breakdown);
   cardTotals = new Map(Object.entries(stored.cards || {}).filter(([id]) => /^\d{6,12}$/.test(id))
    .map(([id, row]) => [id, { ...normalizeTotals(row), ...normalizeBreakdown(row) }]));
  }
 } catch {}
 const page=h('div',{class:'esim'}),alive=()=>!c.stale(c.seq)&&page.isConnected;
 const button=(text,fn,props={})=>h('button',{type:'button',class:'esim-button',onclick:fn,...props},text);
 const input=(label,value='',props={})=>h('input',{class:'esim-input','aria-label':label,value,...props});
 const label=(text,node,props={})=>h('label',{class:'esim-field',...props},h('span',null,text),node);
 const select=(name,items,value,change)=>h('select',{class:'esim-select','aria-label':name,onchange:e=>change?.(e.target.value)},items.map(([v,t])=>h('option',{value:String(v),selected:String(v)===String(value)},t)));
 const note=text=>h('p',{class:'esim-note'},text);
 const message=h('p',{class:'esim-message',role:'status','aria-live':'polite'});
 function fail(error){if(!error?.handled)message.textContent=errorReason(error?.code)||(c.errorText?.(error)||error?.message||'자료를 확인하지 못했어요.');}
 function say(text){message.textContent=text;}
 const header=typeof c.header==='function'?c.header('enhancement'):c.header;
 c.setTitle('강화 시뮬레이터');c.show([header,page]);
 const totalsText=h('span',{class:'esim-title-meta'}),title=h('div',{class:'esim-title-line'},h('h1',{tabindex:'-1'},'강화 시뮬레이터'),totalsText);
 page.append(title,note('게임 내 강화 성공 확률·복구 규정을 참고한 모의 강화예요. 실제 게임과 독립적인 결과이며, BP를 사용하거나 선수를 바꾸지 않아요.'),message);
 if(!core){say('강화 시뮬레이터를 불러오지 못했어요. 새로고침해 주세요.');return;}
 try{meta=await c.api('/api/squad/enhancement/simulator/meta');if(!alive())return;}catch(error){if(alive())fail(error);return;}
 const searchName=input('강화할 선수 이름','',{type:'search',maxlength:30,placeholder:'이름 검색'}),exact=input('정확한 선수명 검색','',{type:'checkbox'});
 const initialGrade=Number.isInteger(Number(c.initialGrade))&&Number(c.initialGrade)>=1&&Number(c.initialGrade)<=13?Number(c.initialGrade):1;
 const searchGrade=select('시작 강화 단계',Array.from({length:13},(_,i)=>[i+1,`${i+1}강`]),initialGrade,changeStartingGrade);
 const manualButton=button('수동',()=>setMode('manual'),{class:'esim-mode is-selected','aria-pressed':'true'}),autoButton=button('자동',()=>setMode('auto'),{class:'esim-mode','aria-pressed':'false'});
 const searchSubmit=h('button',{class:'esim-button esim-yellow',type:'submit'},'선택');
 const searchForm=h('form',{class:'esim-search-form',onsubmit:e=>{e.preventDefault();searchPlayers();}},
  h('div',{class:'esim-search-main'},h('div',{class:'esim-search-label'},h('span',null,'선수'),h('label',{class:'esim-check'},exact,h('span',null,'정확한 선수명 검색'))),searchName),
  label('강화단계',searchGrade),h('div',{class:'esim-field'},h('span',null,'강화 방식'),h('div',{class:'esim-mode-group'},manualButton,autoButton)),searchSubmit);
 const searchPanel=h('section',{class:'esim-panel esim-search-panel'},h('h2',null,'강화 시뮬레이터'),searchForm);
 const cardBox=h('div',{class:'esim-main-card'}),priceValue=button('선수를 선택해 주세요.',openPrices,{class:'esim-current-price','aria-label':'현재 카드 가격 수정'}),nextPrice=h('p',{class:'esim-next-price'}),priceStamp=h('p',{class:'esim-price-stamp'});
 const heroManual=button('수동',()=>setMode('manual'),{class:'esim-hero-mode is-selected'}),heroAuto=button('자동',()=>setMode('auto'),{class:'esim-hero-mode'}),heroSwitch=button('',()=>setMode(mode==='manual'?'auto':'manual'),{class:'esim-switch',role:'switch','aria-label':'자동 강화 모드','aria-checked':'false'});
 const hero=h('section',{class:'esim-hero','aria-label':'강화 대상 카드'},cardBox,priceValue,nextPrice,priceStamp,h('div',{class:'esim-hero-toggle'},heroManual,heroSwitch,heroAuto));
 const successText=h('strong',null,'—'),boostText=h('strong',null,'0%'),eventButtons=[];
 const eventRow=h('div',{class:'esim-event-row'},h('span',null,'강화 이벤트'),...[[0,'없음'],[25,'25%'],[35,'35%']].map(([value,text])=>{const b=button(text,()=>changeConditions({eventBoost:value}),{class:'esim-event'+(!value?' is-selected':''),'aria-pressed':String(!value)});eventButtons.push({value,node:b});return b;}));
 const gaugeFills=Array.from({length:5},()=>h('i')),gaugeBar=h('div',{class:'esim-gauge',role:'meter','aria-label':'강화 확률 부스트','aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':'0'},gaugeFills.map(fill=>h('span',null,fill)));
 const slotBox=h('div',{class:'esim-slots','aria-label':'강화 재료 다섯 칸'});
 const protectionCheck=input('강화 보호 사용','',{type:'checkbox',onchange:e=>toggleProtection(e.target.checked)}),protectionPercent=input('강화 보호 확률',100,{type:'range',min:0,max:100,step:1,oninput:e=>changeProtectionPercent(Number(e.target.value))}),protectionValue=h('span',{class:'esim-protection-value'},'100%'),protectionCost=button('보호비 확인 중',()=>openProtectionCost(),{class:'esim-protection-cost'});
 const keepCheck=input('재료 선택 유지','',{type:'checkbox',checked:true,onchange:e=>changeConditions({keepMaterials:e.target.checked},false)}),protectionNotice=h('p',{class:'esim-protection-notice'}),amountValue=h('strong',null,'0 BP'),materialValue=h('p',null,'재료 카드 가치 0 BP');
 const gaugePanel=h('section',{class:'esim-panel esim-enhance-panel'},h('p',{class:'esim-probability'},'강화 성공 확률 ',successText),h('p',{class:'esim-boost-text'},'강화 확률 부스트 ',boostText),eventRow,gaugeBar,slotBox,
  h('div',{class:'esim-protection'},h('div',{class:'esim-protection-head'},h('label',{class:'esim-check'},protectionCheck,h('span',null,'강화 보호')),protectionCost),protectionPercent,protectionValue,
   h('label',{class:'esim-check esim-keep'},keepCheck,h('span',null,'재료 선택 유지')),protectionNotice),h('div',{class:'esim-amount'},h('span',null,'강화 1회 소모 비용'),amountValue,materialValue));
 const targetLevel=select('자동 강화 목표',Array.from({length:12},(_,i)=>[i+2,`${i+2}강`]),Math.min(initialGrade+1,13),()=>stopForInput()),minGauge=input('자동 최소 게이지',100,{type:'number',min:0,max:100,step:1,oninput:stopForInput}),maxAttempts=input('자동 최대 시도 횟수',100,{type:'number',min:1,max:1000,step:1,oninput:stopForInput}),budget=input('자동 추가지출 한도 · 억 BP','',{type:'number',min:0,max:1e7,step:'any',placeholder:'제한 없음',oninput:stopForInput}),strategy=select('자동 재료 선택',[['fixed','선택한 재료 유지'],['cheapest','받은 후보 중 최저가']], 'fixed',stopForInput);
 const autoPanel=h('section',{class:'esim-panel esim-auto-panel',hidden:true},h('h2',null,'자동 강화 설정'),h('div',{class:'esim-auto-grid'},label('목표 강화',targetLevel),label('최소 게이지 (%)',minGauge),label('최대 시도 횟수',maxAttempts),label('추가지출 한도 (억 BP)',budget),label('재료 선택',strategy)),note('설정한 목표·횟수·추가지출 한도에서 멈춰요. 보호비도 추가지출에 포함하며 시작 카드 가격은 예산에서 제외해요.'));
 const autoProtectionInputs=new Map(),autoProtectionBox=h('fieldset',{class:'esim-auto-protection'},h('legend',null,'자동 보호 단계'));
 for(let level=5;level<=12;level++){const check=input(`자동 ${level}강 보호`,'',{type:'checkbox',onchange:e=>{const checked=e.target.checked;stopForInput();if(checked)autoProtectionLevels.add(level);else autoProtectionLevels.delete(level);if(mode==='auto'&&state()?.currentLevel===level)syncModeProtection();else draw();}});autoProtectionInputs.set(level,check);autoProtectionBox.append(h('label',{class:'esim-check'},check,h('span',null,`${level} → ${level+1}강`)));}
 autoPanel.append(autoProtectionBox,note('선택한 단계만 현재 보호 확률로 적용해요. 5강 미만으로 복구되면 보호 없이 진행하고, 선택 단계의 보호 비용이 미확인이면 입력을 기다려요.'));
 const cumulative=h('section',{class:'esim-cumulative','aria-label':'내 누적 강화'}),attemptButton=button('강화하기',manualAttempt,{class:'esim-run'}),autoRunButton=button('자동 강화 시작',startAuto,{class:'esim-run',hidden:true}),stopButton=button('자동 강화 중단',()=>stopAuto('user'),{class:'esim-stop',hidden:true});
 const materialTabs=[['recommended','추천 재료 조합'],['lowest','최저가 재료 조합'],['ovr','오버롤 재료 조합']],tabButtons=[],recommendBody=h('div',{class:'esim-combination-list'}),candidateStatus=h('p',{class:'esim-note'}),baseOvr=input('기준 오버롤','',{type:'number',min:40,max:200,step:1});
 const tabBar=h('div',{class:'esim-material-tabs',role:'tablist','aria-label':'강화 재료 조합'},materialTabs.map(([key,text])=>{const b=button(text,()=>{materialTab=key;drawTabs();drawRecommendations();loadCandidates();},{class:'esim-material-tab',role:'tab','aria-selected':String(key===materialTab)});tabButtons.push({key,node:b});return b;}));
 const reloadCandidates=button('재료 조합 찾기',()=>loadCandidates(true),{class:'esim-small-button'}),manualOvrButton=button('+ OVR 재료 직접 추가',()=>openManualMaterial(),{class:'esim-small-button'});
 const recommendedPanel=h('section',{class:'esim-panel esim-recommend-panel'},tabBar,h('div',{class:'esim-ovr-filter'},label('기준 오버롤',baseOvr),reloadCandidates),candidateStatus,recommendBody,manualOvrButton);
 const logBody=h('tbody'),logCount=h('span'),clearButton=button('기록 초기화',resetHistory,{class:'esim-small-button'}),logPanel=h('section',{class:'esim-panel esim-log-panel'},h('div',{class:'esim-log-head'},h('h2',null,'시도 기록'),logCount,clearButton),h('div',{class:'esim-log-scroll',tabindex:'0',role:'region','aria-label':'강화 시도 기록'},h('table',{class:'esim-log-table'},h('thead',null,h('tr',null,['#','강화','게이지','확률','결과','결과단계','재료비','보호비','누적'].map(t=>h('th',{scope:'col'},t)))),logBody)));
 const spendingBody = h('div');
 const scopeButtons = [['all', '전체 선수'], ['card', '현재 시즌 카드']].map(([scope, title]) =>
  button(title, () => { spendingScope = scope; drawSpending(state()); }, { 'aria-pressed': String(scope === 'all') }));
 cumulative.append(h('h2', null, '내 누적 강화'), h('div', { class: 'esim-spending-tabs', role: 'group', 'aria-label': '강화 지출 범위' }, scopeButtons), spendingBody);
 const rulesBody = h('div');
 const probabilityTable = h('details', { class: 'esim-help esim-probability-table' },
  h('summary', null, '강화 성공 확률 · 실패 복구표'), rulesBody);
 let rulesLevel;
 function drawRules(level) {
  if (rulesLevel === level) return;
  rulesLevel = level;
  const recovery = array(meta.recovery?.[level - 1]);
  const table = h('table', { class: 'esim-log-table' },
   h('thead', null, h('tr', null, ['도전', '1칸', '2칸', '3칸', '4칸', '5칸'].map(text => h('th', { scope: 'col' }, text)))),
   h('tbody', null, array(meta.success).map((chance, i) => h('tr', { class: level === i + 1 ? 'esim-current-rule' : null },
    h('th', { scope: 'row' }, `${i + 1} → ${i + 2}강`), [20, 40, 60, 80, 100].map(gauge => h('td', null, percentText(chance * gauge)))))));
  rulesBody.replaceChildren(...[
   note('부스트 1칸은 20%예요. 게임 안에서 사용할 조합의 실제 게이지는 위에서 확인할 수 있어요.'),
   h('div', { class: 'esim-log-scroll', tabindex: '0', role: 'region', 'aria-label': '부스트별 강화 성공 확률' }, table),
   h('h3', null, level < 13 ? `${level} → ${level + 1}강 실패 시 복구` : '13강은 최고 단계예요'),
   recovery.length ? note('실패했고 등급 보호가 적용되지 않았을 때의 복구 확률이에요. 동일 선수 재료는 제외한 기준입니다.') : null,
   recovery.length ? h('ul', { class: 'esim-recovery-grid' }, recovery.map((chance, i) =>
    h('li', null, h('span', null, `${i + 1}강`), h('strong', null, percentText(chance * 100))))) : null].filter(Boolean));
 }
 function drawSpending(snapshot) {
  const card = snapshot?.card;
  scopeButtons.forEach((node, i) => node.setAttribute('aria-pressed', String(i === (spendingScope === 'all' ? 0 : 1))));
  if (spendingScope === 'card' && !card) {
   spendingBody.replaceChildren(note('선수를 고르면 그 시즌 카드의 누적 지출을 볼 수 있어요.'));
   return;
  }
  const all = spendingScope === 'all';
  const row = all ? { ...totals, ...breakdown } : cardTotals.get(String(card.spid)) || { ...normalizeTotals(), ...normalizeBreakdown() };
  const legacy = all ? Math.max(0, row.cost - row.material - row.protection) : 0;
  spendingBody.replaceChildren(...[
   note(all ? '이 브라우저에서 모의 강화한 전체 선수 기록이에요.' : `${card.name || '선택한 선수'} · ${card.season || '현재 시즌'} · 모든 강화 단계`),
   h('div', { class: 'esim-cumulative-grid' }, [['시도', `${row.attempts}회`], ['성공', String(row.success)], ['실패', String(row.failure)], ['보호', String(row.protected)],
    ['재료비', moneyText(row.material)], ['보호비', moneyText(row.protection)], ['누적 지출', moneyText(row.cost)],
    ['실패로 인한 카드 가치 하락', row.pricedFailures ? moneyText(row.loss) : '—']]
    .map(([title, value]) => h('p', null, title, ' ', h('strong', null, value)))),
   legacy ? note(`이전 기록 ${moneyText(legacy)}는 전체 지출에 포함돼요. 예전 기록은 재료비·보호비·카드별로 나뉘어 저장되지 않았어요.`) : null,
   note(`실패로 내려간 단계의 카드 가격 차이는 지출에 더하지 않아요.${row.unpricedFailures ? ` 가격이 없던 실패 ${row.unpricedFailures}회는 가치 하락에서 제외했어요.` : ''}`)].filter(Boolean));
 }
 const help=h('details',{class:'esim-help'},h('summary',null,'계산 기준 · 공식 출처'),note('자동 강화는 단계별로 확인한 공식 부스트 게이지를 재사용해요. 새 단계의 자료가 없으면 잠시 확인하고, 자료를 받지 못하면 멈춰요. OVR 직접 추가는 입력한 게이지·가격의 모의 가정입니다.'),note('재료 선택 유지는 화면에 같은 재료를 남기는 편의 기능이에요. 매 시도 재료비를 다시 더하며, 게임의 재료 보존 효과가 아닙니다. 현재 진행 중인 이벤트를 안내하지 않으며 25%·35%는 조건 비교용입니다.'),h('div',{class:'esim-source-links'},array(meta.sources).map(s=>h('a',{href:s.url,target:'_blank',rel:'noopener noreferrer'},s.title))),h('a',{class:'esim-calculator-link',href:'#/squad/enhancement/calculator'},'기존 강화 비용 계산기 열기'));
 page.append(searchPanel,hero,gaugePanel,autoPanel,cumulative,h('div',{class:'esim-run-row'},attemptButton,autoRunButton,stopButton),probabilityTable,h('div',{class:'esim-bottom-grid'},recommendedPanel,logPanel),help,note('선수·시세·게이지: FC온라인 공식 데이터센터 · Data based on NEXON Open API'));
 draw();
 if(Number.isSafeInteger(Number(c.initialSpid))&&Number(c.initialSpid)>=100000)await selectCard({spid:Number(c.initialSpid)},initialGrade);

 function state(){return session?.getState()||null;}
 function setMode(value){mode=value;if(mode==='auto'&&session&&state().currentLevel<13&&Number(targetLevel.value)<=state().currentLevel)targetLevel.value=String(state().currentLevel+1);stopAuto('configuration_changed',false);if(session)syncModeProtection();else drawMode();}
 function drawMode(){for(const [node,value] of [[manualButton,'manual'],[autoButton,'auto'],[heroManual,'manual'],[heroAuto,'auto']]){node.classList.toggle('is-selected',mode===value);node.setAttribute('aria-pressed',String(mode===value));}heroSwitch.setAttribute('aria-checked',String(mode==='auto'));heroSwitch.classList.toggle('is-on',mode==='auto');autoPanel.hidden=mode!=='auto';attemptButton.hidden=mode!=='manual';autoRunButton.hidden=mode!=='auto';}
 function stopForInput(){stopAuto('configuration_changed',false);}
 function stopAuto(reason='user',announce=true){if(autoTimer!==null){clearTimeout(autoTimer);autoTimer=null;}session?.stop(reason);if(announce&&session)say(errorReason(reason));draw();}
 function changeConditions(patch,recheck=true){if(!session){say('선수를 먼저 골라 주세요.');return;}if(autoTimer!==null){clearTimeout(autoTimer);autoTimer=null;}try{session.configure(patch);draw();if(recheck)refreshQuote();}catch(error){fail(error);draw();}}
 function changeStartingGrade(value){if(!session)return;const current=state();selectCard({...current.card},Number(value));}
 function showDialog(title,body,options={}){const trigger=document.activeElement;const close=()=>{pickerSerial++;dialog.remove();if(trigger?.isConnected)trigger.focus();options.onClose?.();};const dialog=h('div',{class:'esim-dialog-backdrop',onclick:e=>{if(e.target===dialog)close();}},h('section',{class:'esim-dialog',role:'dialog','aria-modal':'true','aria-label':title},h('div',{class:'esim-dialog-head'},h('h2',null,title),button('닫기',close)),body));dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}else if(e.key==='Tab'){const list=[...dialog.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href]')].filter(el=>!el.hidden);const first=list[0],last=list.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}});page.append(dialog);dialog.querySelector('button')?.focus();return{dialog,close};}
 async function searchPlayers(){const query=searchName.value.normalize('NFC').trim();if(!query){say('선수 이름을 입력해 주세요.');searchName.focus();return;}searchSubmit.disabled=true;const generation=++pickerSerial;say('선수 목록을 확인하고 있어요.');try{const d=await(c.players?c.players({name:query,page:'1'}):c.api('/api/squad/players?'+new URLSearchParams({name:query,page:'1'})));if(!alive()||generation!==pickerSerial)return;const list=exact.checked?array(d.players).filter(p=>p.name?.normalize('NFC')===query):array(d.players);const body=h('div',{class:'esim-player-results'});let box;body.append(note(`받은 목록 ${list.length}장${d.more?' · 더 찾으려면 이름이나 시즌을 좁혀 주세요.':''}`),...list.slice(0,40).map(p=>button('',async()=>{box.close();await selectCard(p,Number(searchGrade.value));},{class:'esim-player-result'})));for(let i=0;i<Math.min(40,list.length);i++){const p=list[i],node=body.querySelectorAll('.esim-player-result')[i];node.append(h('span',null,p.season||''),h('strong',null,p.name),h('span',null,`OVR ${bestOvr(p)} · 급여 ${p.pay??'—'}`));}box=showDialog('강화할 선수 선택',body);if(!list.length)body.append(note('받은 목록에 일치하는 선수가 없어요. 이름을 확인해 주세요.'));say('강화할 시즌 카드를 골라 주세요.');}catch(error){if(alive())fail(error);}finally{if(alive())searchSubmit.disabled=false;}}
 async function selectCard(p,level){stopAuto('configuration_changed',false);const generation=++quoteSerial;session=null;selected=p;latestQuote=null;candidateSerial++;candidatePending=false;ovrPending.clear();selected=p;quoteCache.clear();manualCardPrices=new Map();protectionSlider=100;manualProtectionEnabled=false;candidateRows=[];recommendations=[];candidateKey='';manualProtectionCosts=new Map();searchGrade.value=String(level);quoteBusy=true;draw();say('선수 카드와 공식 가격을 확인하고 있어요.');try{const quote=await c.api('/api/squad/enhancement/simulator/quote',{method:'POST',body:{spid:p.spid,current_grade:level,materials:[],event_percent:0}});if(!alive()||generation!==quoteSerial)return;const target={...p,...quote.target,spid:p.spid};if(!target.pos||!Object.keys(target.pos).length){const detail=await c.getDetail(p.spid);if(!alive()||generation!==quoteSerial)return;target.pos=detail.pos||p.pos||{};target.pay=detail.pay??p.pay;target.img=detail.img??p.img;target.position=detail.position;target.season=target.season||detail.season;}
    selected=target;session=core.createSession({meta,card:target,level,materials:[],eventBoost:0,keepMaterials:true,protection:{enabled:false,percent:100,cost:0,assumption:false},gradePrices:quote.grade_prices||target.bp});session.applyQuote(session.quoteToken(),quote);latestQuote=quote;searchName.value=target.name||p.name||'';baseOvr.value=String(target.ovr??(bestOvr(target)+(BONUS[level]||0)));targetLevel.value=String(Math.min(level+1,13));say('재료를 고르고 모의 강화를 진행해 보세요.');
  }catch(error){if(alive()&&generation===quoteSerial)fail(error);}finally{if(alive()&&generation===quoteSerial){quoteBusy=false;draw();}}}
 async function refreshQuote({auto=false}={}){
  if(!session)return false;
  const initial=state(),token=session.quoteToken(),materials=array(initial.materials),signature=JSON.stringify([gaugeSignature(initial.card,initial.currentLevel,materials,initial.eventBoost||0),protectionSlider,manualProtectionCosts.get(initial.currentLevel)??null]),generation=++quoteSerial;
  quoteBusy=true;draw();
  try{
   let quote=getCachedQuote(signature);
   if(!quote){
    if(auto&&++autoRequests>16)throw Error('이번 자동 실행에서 자료 확인 상한에 도달했어요.');
    const prepared=materials.map(m=>({...m}));
    if(prepared.some(m=>m.manual||!Number.isSafeInteger(m.spid))){
     for(const m of prepared){
      if(m.manual||!Number.isSafeInteger(m.spid)){if(!finite(m.gauge)||m.gaugeLevel!==initial.currentLevel)throw Error('직접 추가한 OVR 재료는 현재 단계의 1장 게이지를 다시 입력해 주세요.');continue;}
      if(!finite(m.gauge)||m.gaugeLevel!==initial.currentLevel){
       const singleKey=JSON.stringify(['single',initial.card.spid,initial.currentLevel,m.spid,m.grade]);
       let single=getCachedQuote(singleKey);
       if(!single){if(auto&&++autoRequests>16)throw Error('이번 자동 실행에서 자료 확인 상한에 도달했어요.');single=await c.api('/api/squad/enhancement/simulator/quote',{method:'POST',body:{spid:initial.card.spid,current_grade:initial.currentLevel,materials:[{spid:m.spid,grade:m.grade||1}],event_percent:0}});putCachedQuote(singleKey,single);}
       if(!alive()||generation!==quoteSerial)return false;
       if(!finite(single.gauge))throw Error('이 선수 재료의 1장 게이지를 확인하지 못했어요.');
       m.gauge=single.gauge;m.gaugeLevel=initial.currentLevel;if(!finite(m.price)&&finite(single.material_value))m.price=single.material_value;
      }
     }
    }
    quote=await c.api('/api/squad/enhancement/simulator/quote',{method:'POST',body:{spid:initial.card.spid,current_grade:initial.currentLevel,
     materials:prepared.map(m=>({spid:m.spid??null,grade:m.grade||1,...(finite(m.ovr)?{ovr:m.ovr}:{}),...(finite(m.price)?{price:m.price}:{}),...(finite(m.gauge)?{gauge:m.gauge}:{}),name:m.name||''})),event_percent:initial.eventBoost||0,protection_percent:protectionSlider,
     ...(manualProtectionCosts.has(initial.currentLevel)?{manual_protection_cost_full:manualProtectionCosts.get(initial.currentLevel)}:{})}});
    putCachedQuote(signature,quote);
   }
   if(!alive()||generation!==quoteSerial)return false;
   let applied=quote;
   if(manualCardPrices.size){applied={...quote,grade_prices:[...(quote.grade_prices||quote.target?.bp||state().gradePrices)],target:quote.target?{...quote.target,bp:[...(quote.target.bp||quote.grade_prices||state().gradePrices)]}:undefined};for(const [grade,price] of manualCardPrices){applied.grade_prices[grade-1]=price;if(applied.target)applied.target.bp[grade-1]=price;}if(applied.target&&manualCardPrices.has(initial.currentLevel))applied.target.price=manualCardPrices.get(initial.currentLevel);}
   const accepted=session.applyQuote(token,applied);if(accepted){latestQuote=quote;return true;}return false;
  }catch(error){if(alive()&&generation===quoteSerial){say(error?.message||c.errorText?.(error)||'공식 게이지를 확인하지 못했어요.');if(auto)session.stop('quote_failed');}return false;}
  finally{if(alive()&&generation===quoteSerial){quoteBusy=false;draw();}}
 }
 function recordAttempts(values) {
  if (!values.length) return;
  const snapshot = state(), id = String(snapshot.card.spid);
  const row = cardTotals.get(id) || { ...normalizeTotals(), ...normalizeBreakdown() };
  for (const attempt of values) {
   const result = attempt.result === 'protected' ? 'protected' : attempt.result === 'success' ? 'success' : 'failure';
   for (const item of [totals, row]) {
    item.attempts++;
    item[result]++;
    const next = item.cost + attempt.materialCost + attempt.protectionCost;
    if (Number.isSafeInteger(next)) item.cost = next;
   }
   addBreakdown(breakdown, attempt, snapshot.gradePrices);
   addBreakdown(row, attempt, snapshot.gradePrices);
   lastAttempt = attempt;
  }
  cardTotals.set(id, row);
  try {
   localStorage.setItem(storageKey, JSON.stringify({ owner: String(c.me?.id || 'local'), totals, breakdown, cards: Object.fromEntries(cardTotals) }));
  } catch {}
 }
 async function manualAttempt(){if(!session){say('선수를 먼저 골라 주세요.');return;}if(quoteBusy)return;let s=state();if(s.quoteRequired){const ready=await refreshQuote();if(!ready)return;}const result=session.attempt();if(result.ok){recordAttempts([result.attempt]);say(result.attempt.result==='success'?'강화 성공!':result.attempt.result==='protected'?'강화 단계가 보호됐어요.':'강화에 실패했어요. 복구된 단계를 확인해 주세요.');}else say(errorReason(result.reason));draw();if(result.ok&&state().currentLevel<13&&array(state().materials).length&&(state().quoteRequired||latestQuote?.current_grade!==state().currentLevel))refreshQuote();}
 async function startAuto(){if(!session){say('선수를 먼저 골라 주세요.');return;}if(quoteBusy)return;if(Number(targetLevel.value)<=state().currentLevel){say('목표 강화는 현재 단계보다 높게 골라 주세요.');targetLevel.focus();return;}try{if(state().quoteRequired&&!await refreshQuote())return;const options={targetLevel:Number(targetLevel.value),minBoost:Number(minGauge.value),maxAttempts:Number(maxAttempts.value),budget:budget.value===''?null:priceFromEok(budget.value),strategy:strategy.value,protectionLevels:[...autoProtectionLevels],protectionPercent:protectionSlider,...(strategy.value==='cheapest'&&candidateRows.some(p=>p.gaugeLevel===state().currentLevel)?{candidates:candidateRows.filter(p=>p.gaugeLevel===state().currentLevel).map(p=>({...p}))}:{})};const run=session.startAuto(options);if(!run.ok){say(errorReason(run.reason));draw();return;}autoRequests=0;say('자동 강화 중이에요. 언제든 중단할 수 있어요.');draw();pump(run.runId);}catch(error){fail(error);}}
 async function pump(runId){
  if(!alive()){session?.stop('page_left');return;}
  const result=session.stepAuto(runId,10);recordAttempts(result.attempts);draw();
  if(result.waiting){
   if(result.reason==='protection_cost_required'){say('이 단계의 보호 비용을 확인해야 해요. 자동 강화를 잠시 기다립니다.');openProtectionCost(true,runId);return;}
   if(result.reason==='quote_required'){
    if(!await refreshQuote({auto:true})||!alive())return;
    autoTimer=setTimeout(()=>pump(runId),40);return;
   }
   if(['candidate_quote_required','candidates_missing','search_limit'].includes(result.reason)){
    const snapshot=state(),level=snapshot.currentLevel;
    try{
     say('새 단계의 재료 후보를 확인하고 있어요.');
     const dataKey=JSON.stringify(['candidates',snapshot.card.spid,level,snapshot.currentOvr??Number(baseOvr.value),'lowest']);let data=getCachedQuote(dataKey);
     if(!data){if(++autoRequests>16)throw Error('이번 자동 실행에서 자료 확인 상한에 도달했어요.');data=await c.api('/api/squad/enhancement/simulator/candidates',{method:'POST',body:{spid:snapshot.card.spid,current_grade:level,ovr:snapshot.currentOvr??Number(baseOvr.value),mode:'lowest',grade_min:1,grade_max:7}});putCachedQuote(dataKey,data);}
     if(!alive())return;
     const candidates=array(data.players).slice(0,16).map(p=>({...p,gaugeLevel:level,gaugeIncludesEvent:false,gaugeEventBoost:0,quantity:5}));
     if(!candidates.length)throw Error('이 단계에서 확인된 재료 후보가 없어 자동 강화를 멈췄어요.');
     if(!session.applyCandidates(runId,level,candidates))return;
     candidateRows=candidates;candidatesLevel=level;drawRecommendations();autoTimer=setTimeout(()=>pump(runId),40);return;
    }catch(error){if(alive()){session.stop('candidates_unavailable');say(error.message||'후보를 확인하지 못해 자동 강화를 멈췄어요.');draw();}return;}
   }
   session.stop(result.reason||'quote_failed');say(errorReason(result.reason));draw();return;
  }
  if(result.running)autoTimer=setTimeout(()=>pump(runId),80);else{autoTimer=null;syncModeProtection(false);say(errorReason(result.reason));draw();}
 }
 function resetHistory(){if(!session)return;const s=state();stopAuto('configuration_changed',false);session.reset({card:s.card,level:s.currentLevel,materials:s.materials,eventBoost:s.eventBoost,gradePrices:s.gradePrices,keepMaterials:s.keepMaterials,protection:s.protection});lastAttempt=null;latestQuote=null;refreshQuote();say('이번 화면의 시도 기록을 초기화했어요. 내 누적 강화는 유지해요.');draw();}
 function currentProtection(){const s=state(),info=latestQuote?.current_grade===s?.currentLevel?(latestQuote?.protection||{}):{},percent=protectionSlider,full=finite(info.cost_full)?info.cost_full:manualProtectionCosts.get(s?.currentLevel);return{...info,percent,cost:finite(full)?Math.round(full*percent/100):null,assumption:!finite(info.cost_full)};}
 function syncModeProtection(recheck=true){
  if(!session)return;const s=state(),info=currentProtection(),eligible=s.currentLevel>=5&&s.currentLevel<=12;
  const enabled=eligible&&(mode==='auto'?autoProtectionLevels.has(s.currentLevel):manualProtectionEnabled);
  try{session.configure({protection:{enabled,percent:protectionSlider,cost:finite(info.cost)?info.cost:null,assumption:info.assumption&&finite(info.cost)}});draw();if(recheck)refreshQuote();}catch(error){fail(error);}
 }
 function toggleProtection(enabled){
  if(!session){protectionCheck.checked=false;say('선수를 먼저 골라 주세요.');return;}
  const s=state(),info=currentProtection();if(enabled&&info.available===false){protectionCheck.checked=false;say('이 선수·단계는 보호 대상이 아니에요.');return;}
  if(mode==='auto'){if(enabled)autoProtectionLevels.add(s.currentLevel);else autoProtectionLevels.delete(s.currentLevel);}else manualProtectionEnabled=enabled;
  syncModeProtection();if(enabled&&!finite(info.cost))say('보호 비용을 직접 확인해 입력하면 진행할 수 있어요.');
 }
 function scheduleQuote(){if(quoteTimer!==null)clearTimeout(quoteTimer);quoteTimer=setTimeout(()=>{quoteTimer=null;if(alive())refreshQuote();},200);}
 function changeProtectionPercent(value){protectionSlider=value;protectionValue.textContent=value+'%';if(!session)return;const info=currentProtection(),cost=finite(info.cost_full)?Math.round(info.cost_full*value/100):finite(manualProtectionCosts.get(state().currentLevel))?Math.round(manualProtectionCosts.get(state().currentLevel)*value/100):null;if(state().protection?.enabled&&!finite(cost)){openProtectionCost(true);return;}changeConditions({protection:{enabled:!!state().protection?.enabled,percent:value,cost:cost??0,assumption:info.assumption}},false);scheduleQuote();}
 function openProtectionCost(enableAfter=false,resumeRunId=null){if(!session)return;const s=state(),info=currentProtection();if(finite(info.cost_full)&&info.verified){say('공식 보호비를 기준으로 확률에 비례해 적용해요.');return;}const price=input('보호 100% 비용 · 억 BP',priceToEok(manualProtectionCosts.get(s.currentLevel)),{type:'number',min:0,max:1e7,step:'any'}),body=h('div',null,note(`${s.currentLevel}강의 보호 100% 비용을 게임에서 확인해 입력해 주세요. 확인되지 않은 값은 계산하지 않아요.`),label('보호 100% 비용 (억 BP)',price));let box,committing=false;body.append(button('모의 조건에 적용',async()=>{try{const full=priceFromEok(price.value);manualProtectionCosts.set(s.currentLevel,full);committing=true;box.close();if(resumeRunId!==null){quoteCache.clear();if(await refreshQuote({auto:true})&&alive()&&state().auto?.runId===resumeRunId&&state().auto.running)autoTimer=setTimeout(()=>pump(resumeRunId),40);return;}const enabled=!!enableAfter||!!state().protection?.enabled;if(mode==='auto'){if(enabled)autoProtectionLevels.add(s.currentLevel);else autoProtectionLevels.delete(s.currentLevel);}else manualProtectionEnabled=enabled;syncModeProtection();}catch(error){say(error.message);}},{class:'esim-button esim-yellow'}));box=showDialog('보호 비용 직접 입력',body,{onClose:()=>{if(!committing&&resumeRunId!==null){session.stop('protection_cost_required');say('보호 비용 입력을 취소해 자동 강화를 멈췄어요.');draw();}}});price.focus();}
 function openPrices(){if(!session)return;const s=state(),prices=[...array(s.gradePrices)],current=input('현재 카드 가치 · 억 BP',priceToEok(prices[s.currentLevel-1]),{type:'number',min:0,max:1e7,step:'any'}),next=input('성공 시 카드 가치 · 억 BP',priceToEok(prices[s.currentLevel]),{type:'number',min:0,max:1e7,step:'any'}),body=h('div',null,note('입력한 가격을 모의 손익 계산에 사용해요. 실제 거래 가격을 자동으로 보장하지 않아요.'),label('현재 카드 가치 (억 BP)',current),s.currentLevel<13?label('성공 시 카드 가치 (억 BP)',next):null);let box;body.append(button('가격 적용',()=>{try{prices[s.currentLevel-1]=priceFromEok(current.value);manualCardPrices.set(s.currentLevel,prices[s.currentLevel-1]);if(s.currentLevel<13){prices[s.currentLevel]=priceFromEok(next.value);manualCardPrices.set(s.currentLevel+1,prices[s.currentLevel]);}box.close();changeConditions({gradePrices:prices},false);}catch(error){say(error.message);}},{class:'esim-button esim-yellow'}));box=showDialog('카드 가격 직접 입력',body);current.focus();}
 function slots(){const s=state(),materials=array(s?.materials);slotBox.replaceChildren(...Array.from({length:5},(_,i)=>{const m=materials[i],pick=button('',()=>m?editMaterial(i):openMaterialPicker(i),{class:'esim-slot-button','aria-label':m?`재료 ${i+1} 변경`:`재료 ${i+1} 선택`});if(m)pick.append(h('strong',null,String(m.ovr??'—')),h('span',null,m.name||'OVR 재료'),h('small',null,`${m.grade||1}강 · ${finite(m.price)?compact(m.price):'가격 미확인'}`));else pick.append(h('span',{class:'esim-slot-plus'},'+'),h('small',null,'재료 선택'));return h('div',{class:'esim-material-slot'+(m?' is-filled':'')},pick,m?button('×',()=>{const list=[...materials];list.splice(i,1);changeConditions({materials:list});},{class:'esim-slot-remove','aria-label':`재료 ${i+1} 빼기`}):null);}));}
 function addMaterial(material,index){if(!session)return;const s=state(),values=[...array(s.materials)];if(index==null){if(values.length>=5){say('재료는 최대 5장이에요.');return;}values.push(material);}else if(index<values.length)values[index]=material;else values.push(material);changeConditions({materials:values});}
 function editMaterial(index){
  const snapshot=state(),material=snapshot?.materials?.[index];if(!material)return;
  const price=input('재료 가격 직접 입력 · 억 BP',priceToEok(material.price),{type:'number',min:0,max:1e7,step:'any'}),body=h('div',null,note(material.name||`OVR ${material.ovr} 재료`),label('재료 1장 가격 (억 BP)',price));let box;
  body.append(button('가격 적용',()=>{try{const materials=[...state().materials];materials[index]={...materials[index],price:priceFromEok(price.value),manualPrice:true};box.close();changeConditions({materials});}catch(error){say(error.message);}},{class:'esim-button esim-yellow'}),button('다른 재료 선택',()=>{box.close();openMaterialPicker(index);}));
  if(material.manual)body.append(button('OVR·게이지 수정',()=>{box.close();openManualMaterial(index,material);}));
  box=showDialog('재료 조건',body);price.focus();
 }
 function openManualMaterial(index=null,preset={}){if(!session){say('선수를 먼저 골라 주세요.');return;}const s=state(),ovr=input('직접 추가 재료 OVR',preset.ovr??baseOvr.value,{type:'number',min:40,max:200,step:1}),price=input('직접 추가 재료 가격 · 억 BP',priceToEok(preset.price),{type:'number',min:0,max:1e7,step:'any'}),gauge=input('직접 추가 재료 1장 게이지',preset.gauge??'',{type:'number',min:.01,max:100,step:'.01'}),body=h('div',null,note('공식 자료가 없는 OVR 재료는 현재 단계의 1장 게이지와 가격을 직접 입력해요. 단계가 바뀌면 다시 확인해야 해요.'),label('재료 OVR',ovr),label('1장 가격 (억 BP)',price),label('현재 단계 1장 게이지 (%)',gauge));let box;body.append(button('재료에 추가',()=>{try{const number=Number(ovr.value),g=Number(gauge.value);if(!Number.isInteger(number)||number<40||number>200||!finite(g)||g<=0||g>100)throw Error('OVR와 게이지를 확인해 주세요.');const material={name:`OVR ${number} 재료`,ovr:number,grade:1,price:priceFromEok(price.value),gauge:g,gaugeLevel:s.currentLevel,manual:true};box.close();addMaterial(material,index);}catch(error){say(error.message);}},{class:'esim-button esim-yellow'}));box=showDialog('OVR 재료 직접 추가',body);ovr.focus();}
 function openMaterialPicker(index){if(!session){say('선수를 먼저 골라 주세요.');return;}const query=input('재료 선수 이름','',{type:'search',maxlength:30,placeholder:'재료 선수 이름'}),grade=select('재료 강화 단계',Array.from({length:13},(_,i)=>[i+1,`${i+1}강`]),1),list=h('div',{class:'esim-player-results'}),status=note('이름으로 찾거나 OVR 재료를 직접 추가해 주세요.');let busy=false,box;const search=async e=>{e.preventDefault();if(!query.value.trim())return;const generation=++pickerSerial;try{status.textContent='재료 후보를 찾고 있어요.';const d=await(c.players?c.players({name:query.value.trim(),page:'1'}):c.api('/api/squad/players?'+new URLSearchParams({name:query.value.trim(),page:'1'})));if(!alive()||!box.dialog.isConnected||generation!==pickerSerial)return;list.replaceChildren(...array(d.players).slice(0,30).map(p=>button(`${p.season||''} ${p.name} · OVR ${bestOvr(p)+(BONUS[Number(grade.value)]||0)}`,()=>{if(busy)return;const g=Number(grade.value),material={...p,grade:g,ovr:bestOvr(p)+(BONUS[g]||0),price:array(p.bp)[g-1]??null};if(material.spid%1000000===state().card.spid%1000000){status.textContent='동일 선수 재료는 이 모의 규칙에서 제외해요.';return;}box.close();addMaterial(material,index);},{class:'esim-player-result'})));status.textContent=`받은 ${array(d.players).length}장 중 최대 30장 표시${d.more?' · 이름을 좁혀 다시 검색할 수 있어요.':''}`;}catch(error){if(alive())fail(error);}};const form=h('form',{class:'esim-picker-form',onsubmit:search},query,grade,h('button',{class:'esim-button esim-yellow',type:'submit'},'검색')),body=h('div',null,form,status,list,button('OVR 재료 직접 추가',()=>{box.close();openManualMaterial(index);},{class:'esim-small-button'}));box=showDialog('강화 재료 선택',body);query.focus();}
 function drawTabs(){for(const tab of tabButtons){tab.node.classList.toggle('is-selected',tab.key===materialTab);tab.node.setAttribute('aria-selected',String(tab.key===materialTab));}}
 async function loadCandidates(force=false){if(!session){say('선수를 먼저 골라 주세요.');return;}if(force){quoteCache.clear();if(array(state().materials).length)refreshQuote();}const s=state(),ovr=Number(baseOvr.value);if(!Number.isInteger(ovr)||ovr<40||ovr>200){say('기준 오버롤을 확인해 주세요.');return;}const key=JSON.stringify([s.card.spid,s.currentLevel,ovr,materialTab]);if(!force&&candidateKey===key&&candidateRows.length){drawRecommendations();return;}const generation=++candidateSerial;candidatePending=true;reloadCandidates.disabled=true;if(materialTab==='ovr')drawRecommendations();candidateStatus.textContent='공식 자료에서 재료 후보를 찾고 있어요.';try{const d=await c.api('/api/squad/enhancement/simulator/candidates',{method:'POST',body:{spid:s.card.spid,current_grade:s.currentLevel,ovr,mode:materialTab,grade_min:1,grade_max:7}});if(!alive()||generation!==candidateSerial||state()?.card.spid!==s.card.spid||state()?.currentLevel!==s.currentLevel)return;candidatesLevel=s.currentLevel;candidateRows=array(d.players).slice(0,16).map(p=>({...p,gaugeLevel:s.currentLevel,gaugeIncludesEvent:false,gaugeEventBoost:0,quantity:5}));candidateKey=key;if(materialTab==='ovr')rememberOvrRows(s,ovr,d);recommendations=[];const pool=candidateRows.filter(p=>finite(p.gauge)&&p.gauge>0&&finite(p.price)&&p.price>=0);if(pool.length&&materialTab!=='ovr'){const r=await c.api('/api/squad/enhancement/recommend',{method:'POST',body:{current_grade:s.currentLevel,min_gauge:100,max_materials:5,candidates:pool.map(p=>({name:p.name,gauge:p.gauge,price:p.price,quantity:5}))}});if(!alive()||generation!==candidateSerial)return;recommendations=array(r.recommendations).map(r=>({...r,chosen:r.materials.flatMap(m=>Array.from({length:m.count},()=>({...pool[m.index]})))}));}candidateStatus.textContent=typeof d.scope==='string'?d.scope:'공식 검색에서 받은 후보 안에서 비교해요. 전체 시장의 최저가를 보장하지 않아요.';drawRecommendations();}catch(error){if(alive()&&generation===candidateSerial){candidateStatus.textContent='재료 후보를 확인하지 못했어요. 직접 선택하거나 다시 조회할 수 있어요.';fail(error);}}finally{if(alive()&&generation===candidateSerial){candidatePending=false;reloadCandidates.disabled=false;if(materialTab==='ovr')drawRecommendations();}}}
 function ovrKey(snapshot,ovr){return JSON.stringify([snapshot.card.spid,snapshot.currentLevel,ovr]);}
 function getOvrRow(snapshot,ovr){const key=ovrKey(snapshot,ovr),entry=ovrRows.get(key),now=Date.now();if(!entry||entry.at>now||now-entry.at>=60*60*1000||finite(entry.fetchedAt)&&(entry.fetchedAt>now||now-entry.fetchedAt>=60*60*1000)){ovrRows.delete(key);return null;}return entry;}
 function rememberOvrRows(snapshot,ovr,data){const players=array(data.players).filter(p=>p.ovr===ovr&&finite(p.price)&&p.price>=0&&Number.isSafeInteger(p.spid)&&p.spid%1000000!==snapshot.card.spid%1000000).sort((a,b)=>a.price-b.price||(b.gauge||0)-(a.gauge||0));const candidate=players[0]?{...players[0],gaugeLevel:snapshot.currentLevel,gaugeIncludesEvent:false,gaugeEventBoost:0,quantity:5}:null;ovrRows.set(ovrKey(snapshot,ovr),{at:Date.now(),fetchedAt:data.fetched_at??null,candidate,status:candidate?'ready':'empty',stale:!!data.stale});return candidate;}
 async function chooseOvrRow(ovr){
  if(!session||candidatePending||ovrPending.size)return;const snapshot=state(),key=ovrKey(snapshot,ovr),known=getOvrRow(snapshot,ovr);
  if(known?.candidate){addMaterial({...known.candidate});return;}if(known?.status==='empty')return;
  ovrPending.add(key);drawRecommendations();
  try{const cacheKey=JSON.stringify(['ovr-row',snapshot.card.spid,snapshot.currentLevel,ovr]);let data=getCachedQuote(cacheKey);if(!data){data=await c.api('/api/squad/enhancement/simulator/candidates',{method:'POST',body:{spid:snapshot.card.spid,current_grade:snapshot.currentLevel,ovr,mode:'ovr',grade_min:1,grade_max:7}});putCachedQuote(cacheKey,data);}if(!alive())return;const candidate=rememberOvrRows(snapshot,ovr,data);if(state()?.card.spid!==snapshot.card.spid||state()?.currentLevel!==snapshot.currentLevel)return;candidateStatus.textContent=(data.scope||'공식 검색 첫 페이지에서 확인한 후보예요.')+(data.stale?' · 지난 자료':'');if(candidate)addMaterial({...candidate});else say(`받은 공식 후보에서 OVR ${ovr} 재료를 확인하지 못했어요.`);
  }catch(error){if(alive()&&state()?.card.spid===snapshot.card.spid&&state()?.currentLevel===snapshot.currentLevel){candidateStatus.textContent=`OVR ${ovr} 가격을 확인하지 못했어요. 다시 조회할 수 있어요.`;fail(error);}}
  finally{ovrPending.delete(key);if(alive())drawRecommendations();}
 }
 function drawRecommendations(){
  drawTabs();
  if(materialTab==='ovr'&&session){const snapshot=state(),center=Number(baseOvr.value),basis=Number.isInteger(center)?center:(snapshot.currentOvr||100),band=Array.from({length:7},(_,i)=>basis+i-3).filter(ovr=>ovr>=1&&ovr<=200);
   recommendBody.replaceChildren(...band.map(ovr=>{const item=getOvrRow(snapshot,ovr),candidate=item?.candidate,key=ovrKey(snapshot,ovr),pending=ovrPending.has(key),row=button('',()=>chooseOvrRow(ovr),{class:'esim-ovr-row','aria-label':`OVR ${ovr} ${candidate?'재료 추가':'가격 확인'}`,disabled:candidatePending||ovrPending.size>0||item?.status==='empty'});row.append(h('strong',null,String(ovr)),h('span',{class:'esim-mini-gauge'},h('i',{style:`width:${finite(candidate?.gauge)?Math.max(0,Math.min(100,candidate.gauge)):0}%`})),h('b',null,candidate?percentText(candidate.gauge):item?.status==='empty'?'자료 없음':'확인 전'),h('span',null,candidate?compact(candidate.price):'—'),h('small',null,pending?'확인 중':candidate?'추가':item?.status==='empty'?'자료 없음':'가격 확인'));return row;}));return;
  }
  if(!candidateRows.length){recommendBody.replaceChildren(h('div',{class:'esim-list-empty'},'선수를 고른 뒤 재료 조합을 찾아보세요.'));return;}
 if(recommendations.length){recommendBody.replaceChildren(...recommendations.slice(0,6).map((r,i)=>button('',()=>changeConditions({materials:r.chosen.map(p=>({...p}))}),{class:'esim-combo-row','aria-label':`추천 조합 ${i+1} 적용`})));[...recommendBody.children].forEach((node,i)=>{const r=recommendations[i];node.append(h('strong',null,r.chosen.map(p=>p.ovr??'—').join(' + ')),h('span',null,`${r.count}장 · ${percentText(r.gauge)}`),h('b',null,compact(r.cost)),h('small',null,'조합 적용'));});}else recommendBody.replaceChildren(...candidateRows.slice(0,10).map(p=>button(`${p.ovr??'—'} · ${p.name||'재료'} · ${compact(p.price)}`,()=>addMaterial({...p}),{class:'esim-candidate-row'})),note('받은 후보로 100% 조합을 만들지 못했어요. 재료를 직접 선택할 수 있어요.'));}
 function draw(){if(!alive())return;const s=state(),level=s?.currentLevel||Number(searchGrade.value)||initialGrade,materials=array(s?.materials),prices=array(s?.gradePrices),currentPrice=prices[level-1]??(s?.card?.grade===level?s?.card?.price:null)??null,following=prices[level]??null,protection=s?.protection||{},costs=s?.costs||{},running=!!s?.auto?.running;
   if(s&&candidatesLevel!==null&&candidatesLevel!==level){candidateRows=[];recommendations=[];candidateKey='';candidatesLevel=null;candidateSerial++;candidatePending=false;reloadCandidates.disabled=false;candidateStatus.textContent='현재 강화 단계에 맞는 재료를 다시 찾을 수 있어요.';}
   totalsText.textContent=`내 누적 강화 ${totals.attempts.toLocaleString('ko-KR')}회`;drawMode();searchGrade.value=String(level);
   if(s?.card){const p=s.card,pos=p.pos&&Object.keys(p.pos).length?{...p.pos}:{[p.position||'ST']:finite(p.base_ovr)?p.base_ovr:Math.max(0,(p.ovr||0)-(BONUS[level]||0))},model={...p,pos,grade:level,adaptation:1,ft:{},ftd:{},tcSel:{}};cardBox.replaceChildren(c.card?c.card(model,p.position||Object.keys(pos)[0],'lg'):h('div',{class:'esim-fallback-card'},h('strong',null,String((finite(p.base_ovr)?p.base_ovr:bestOvr(p))+(BONUS[level]||0))),h('span',null,p.season||''),h('b',null,p.name||`선수 #${p.spid}`),h('small',null,`${level}강`)));}else cardBox.replaceChildren(h('div',{class:'esim-card-placeholder'},h('span',null,quoteBusy?'카드 확인 중':'선수를 선택해 주세요')));
   priceValue.textContent=s?compact(currentPrice):'선수를 선택해 주세요.';priceValue.disabled=!s;nextPrice.textContent=s?(level<13?`성공 시 ${finite(following)?compact(following):'가격 준비 중'}`:'최고 강화 단계'):'시즌 카드를 골라 시작하세요.';priceStamp.textContent=manualCardPrices.has(level)?'직접 입력한 카드 가격':latestQuote?.fetched_at?`선수 가격 기준 ${new Date(latestQuote.fetched_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}`:s?'가격을 누르면 직접 수정할 수 있어요.':'';
   const gauge=finite(s?.effectiveGauge)?s.effectiveGauge:0;successText.textContent=finite(s?.successPercent)?s.successPercent.toFixed(2)+'%':'—';boostText.textContent=gauge.toLocaleString('ko-KR',{maximumFractionDigits:2})+'%';gaugeBar.setAttribute('aria-valuenow',String(gauge));gaugeFills.forEach((fill,i)=>{fill.style.width=Math.max(0,Math.min(100,(gauge-i*20)*5))+'%';});for(const event of eventButtons){event.node.classList.toggle('is-selected',(s?.eventBoost||0)===event.value);event.node.setAttribute('aria-pressed',String((s?.eventBoost||0)===event.value));event.node.disabled=!s||running;}slots();
   protectionCheck.checked=!!protection.enabled;protectionCheck.disabled=!s||level>=13||latestQuote?.protection?.available===false&&!protection.enabled||running;protectionPercent.value=String(protectionSlider);protectionPercent.disabled=!s||level>=13||running;protectionValue.textContent=protectionSlider+'%';const info=s?currentProtection():{};protectionCost.disabled=!s||level>=13||running;protectionCost.textContent=level>=13?'최고 강화 단계':finite(info.cost)?`보호비 ${compact(info.cost)}`:'보호비 직접 입력';protectionNotice.textContent=level>=13?'최고 강화 단계에 도달했어요.':info.available===false?'이 카드·단계는 보호 대상이 아니에요.':protection.enabled&&protection.assumption?'보호 비용을 직접 입력한 모의 가정이에요.':'보호 대상·가격은 공식 자료에서 확인한 범위만 적용해요.';keepCheck.checked=s?.keepMaterials!==false;keepCheck.disabled=!s||running;
   const planned=s?.plannedCosts,materialCost=finite(planned?.material)?planned.material:s?.reason==='materials_missing'?0:null,fee=finite(planned?.protection)?planned.protection:!protection.enabled?0:null;amountValue.textContent=finite(planned?.total)?compact(planned.total):s?.reason==='materials_missing'?'0 BP':'비용 확인 필요';amountValue.setAttribute('data-bp',finite(planned?.total)?String(planned.total):'');amountValue.setAttribute('title',finite(planned?.total)?moneyText(planned.total):'');if(level>=13)amountValue.textContent='최고 강화 단계';materialValue.textContent=level>=13?'새 선수나 시작 단계를 골라 다시 진행할 수 있어요.':`재료 카드 가치 ${finite(materialCost)?compact(materialCost):'미확인'} · 보호 수수료 ${finite(fee)?compact(fee):'미확인'}`;
   drawSpending(s);
   drawRules(level);
   attemptButton.textContent=s?.reason==='quote_required'?'자료 확인 후 강화':'강화하기';attemptButton.disabled=!s||quoteBusy||running||level>=13||!!s.reason&&s.reason!=='quote_required';autoRunButton.disabled=!s||quoteBusy||running||level>=13||!materials.length;stopButton.hidden=!running;searchSubmit.disabled=running;clearButton.disabled=running||!s;for(const [optionLevel,check] of autoProtectionInputs){check.checked=autoProtectionLevels.has(optionLevel);check.disabled=running||optionLevel===level&&latestQuote?.current_grade===level&&latestQuote.protection?.available===false;}logCount.textContent=`${array(s?.history).length}회`;
   const history=[...array(s?.history)].reverse();logBody.replaceChildren(...(history.length?history.slice(0,200).map((a,i)=>h('tr',{class:'esim-result-'+a.result,'data-cost-bp':a.totalCost},h('td',null,a.id??a.number??a.attempt??history.length-i),h('td',null,`${a.from} → ${a.from+1}`),h('td',null,percentText(a.effectiveGauge??a.gauge)),h('td',null,percentText(a.successPercent)),h('td',null,{success:'성공',failure:'실패',protected:'보호'}[a.result]||'—'),h('td',null,`${a.to}강`),h('td',null,compact(a.materialCost)),h('td',null,compact(a.protectionCost)),h('td',null,compact(a.additionalCost??a.cumulativeCost??a.totalCost)))):[h('tr',null,h('td',{colspan:9,class:'esim-no-data'},h('span',{'aria-hidden':'true'},'▱'),h('p',null,'데이터 없음')))]));
   if(!candidateRows.length&&!candidatePending)drawRecommendations();
 }
}
root.NVEnhancement=Object.freeze({render,moneyText,priceFromEok,priceToEok,percentText,_test:Object.freeze({compact,gaugeSignature,normalizeTotals})});
})(globalThis);
