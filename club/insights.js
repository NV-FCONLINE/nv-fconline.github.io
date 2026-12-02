/* NV member insights. The server supplies only collected club data; no external AI requests. */
(function(root){
'use strict';
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const replace=(node,...children)=>node.replaceChildren(...children.filter(n=>n!=null&&n!==false));
const valueText=(value,unit='')=>finite(value)?`${Number.isInteger(value)?value:value.toFixed(unit==='%'?1:2).replace(/0+$/,'').replace(/\.$/,'')}${unit}`:'—';
const deltaText=(current,previous,unit='')=>finite(current)&&finite(previous)?`${current-previous>0?'+':''}${valueText(Math.round((current-previous)*100)/100,unit==='%'?'%p':unit)}`:'—';
const PRACTICE_PREFIX='nv_practice_v1_';
const PRACTICE_KEYS=['ga_pg','conceded_shots_pg','pass','conversion','on_target','gf_pg','tackle'];
const PRACTICE_TTL=28*86400000;
function practiceAverage(games,key){
 const rows=(games||[]).map(g=>g?.metrics?.[key]).filter(m=>m?.games===1&&finite(m.value));
 if(!rows.length)return null;
 const paired=rows.every(m=>Number.isSafeInteger(m.numerator)&&m.numerator>=0&&Number.isSafeInteger(m.denominator)&&m.denominator>0&&m.numerator<=m.denominator);
 const value=paired?rows.reduce((n,m)=>n+m.numerator,0)*100/rows.reduce((n,m)=>n+m.denominator,0):rows.reduce((n,m)=>n+m.value,0)/rows.length;
 return Math.round(value*100)/100;
}
function practiceValidGames(d,key){return(d.practice_games||[]).filter(g=>finite(g?.played_at)&&g.played_at>0&&g.played_at<=d.server_time&&['승','무','패'].includes(g.result)&&g.metrics?.[key]?.games===1&&finite(g.metrics[key].value)).sort((a,b)=>b.played_at-a.played_at);}
function makePractice(d,owner,key){
 if(!owner||d.member?.discord_id!==owner||d.tools_version!==1||d.practice_ready!==true||![50,52].includes(d.type)||!PRACTICE_KEYS.includes(key)||!finite(d.server_time)||d.server_time<=0||!/^[a-f0-9]{64}$/.test(d.account_key||''))throw Error('practice_unavailable');
 const games=practiceValidGames(d,key).slice(0,5);
 if(games.length!==5)throw Error('practice_baseline_short');
 return{version:1,owner,account_key:d.account_key,type:d.type,key,started_at:d.server_time,baseline:games,after:[],complete:false};
}
function practiceProgress(session,d,owner){
 if(!session||session.version!==1||session.owner!==owner||d.member?.discord_id!==owner||session.account_key!==d.account_key||session.type!==d.type||!PRACTICE_KEYS.includes(session.key)||!finite(session.started_at)||session.started_at<=0||session.started_at>d.server_time||d.server_time-session.started_at>=PRACTICE_TTL||!Array.isArray(session.baseline)||session.baseline.length!==5)return{state:'invalid'};
 const key=session.key;
 if(!session.complete&&d.practice_ready!==true)return{state:'collecting',count:Array.isArray(session.after)?session.after.length:0};
 if(session.baseline.some(g=>!finite(g?.played_at)||g.played_at>session.started_at||g.metrics?.[key]?.games!==1||!finite(g.metrics[key].value)))return{state:'invalid'};
 const after=session.complete&&Array.isArray(session.after)?session.after:practiceValidGames(d,key).filter(g=>g.played_at>session.started_at).sort((a,b)=>a.played_at-b.played_at).slice(0,5);
 if(after.some(g=>!finite(g?.played_at)||g.played_at<=session.started_at||g.played_at>d.server_time||g.metrics?.[key]?.games!==1||!finite(g.metrics[key].value)))return{state:'invalid'};
 // If the whole thirty-game window moved beyond the start before the first check,
 // the actual first five cannot be recovered reliably from this summary.
 if(!session.complete&&d.window?.returned>=30&&finite(d.window?.oldest_at)&&d.window.oldest_at>session.started_at)return{state:'window_lost'};
 const selected=after.slice(0,5),beforeValue=practiceAverage(session.baseline,key),afterValue=practiceAverage(selected,key);
 return{state:selected.length===5?'complete':'active',count:selected.length,before:beforeValue,after:afterValue,session:{...session,after:selected,complete:selected.length===5}};
}
function clearPrivateState(){try{for(const key of Object.keys(localStorage))if(key.startsWith(PRACTICE_PREFIX))localStorage.removeItem(key);}catch{}}
const practiceStorageKey=(owner,type)=>PRACTICE_PREFIX+owner+'_'+type;
function readPractice(owner,type){try{return JSON.parse(localStorage.getItem(practiceStorageKey(owner,type))||'null');}catch{return null;}}
function storePractice(value){try{localStorage.setItem(practiceStorageKey(value.owner,value.type),JSON.stringify(value));return true;}catch{return false;}}
function removePractice(owner,type){try{localStorage.removeItem(practiceStorageKey(owner,type));}catch{}}
function practicePanel(c,d,reload){
 const{h,note,empty}=tools(c),box=h('section',{class:'ni-panel ni-practice'});box.append(h('h2',{class:'ni-h2'},'다음 5경기 연습'));
 if(d.member?.discord_id!==c.me?.id){box.append(note('연습 기록은 본인 기록을 선택했을 때만 시작하고 확인할 수 있어요.'));return box;}
 if(d.tools_version!==1||!d.account_key||d.practice_ready!==true&&!readPractice(c.me.id,d.type)){box.append(empty('새 연습용 기록을 모으는 중이에요. 다음 정기 수집 후 시작할 수 있어요.'));return box;}
 const feedback=h('p',{class:'ni-note',role:'status'}),owner=c.me.id;
 let session=readPractice(owner,d.type),progress=practiceProgress(session,d,owner);
 if(progress.state==='invalid'&&session){removePractice(owner,d.type);session=null;}
 if(!session&&d.practice_ready!==true){box.append(empty('일부 경기 원본을 확인하는 중이에요. 다음 정기 수집 후 연습을 시작해 주세요.'));return box;}
 if(session){
  const def=d.metrics.find(m=>m.key===session.key),title=def?.label||'선택 지표';
  box.append(h('h3',null,title+' 연습'),note(`${new Date(session.started_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} 시작 · 이 브라우저에만 저장돼요.`));
  if(progress.state==='window_lost'){box.append(empty('확인하기 전에 최근 30경기 범위를 넘겼어요. 첫 5경기를 정확히 비교할 수 없어 새 연습을 시작해 주세요.'));}
  else if(progress.state==='collecting'){box.append(empty('일부 경기 원본을 아직 확인하지 못해 비교를 보류했어요. 연습 기준은 유지하며 다음 정기 수집이 끝나면 다시 확인해 주세요.'));}
  else{
   storePractice(progress.session);
   box.append(h('p',{class:'ni-practice-count'},progress.state==='complete'?'5경기 연습 결과':`진행 중 · ${progress.count} / 5경기`),h('div',{class:'ni-practice-values'},h('div',null,h('small',null,'시작 전 유효 5경기'),h('strong',null,valueText(progress.before,def?.unit||''))),h('div',null,h('small',null,progress.state==='complete'?'시작 후 유효 5경기':'현재까지의 유효 경기'),h('strong',null,valueText(progress.after,def?.unit||'')))),note(progress.state==='complete'?`이전 대비 ${deltaText(progress.after,progress.before,def?.unit||'')}예요. 다섯 경기의 비교라 상대와 경기 내용도 함께 살펴봐 주세요.`:'시작 이후 진행한 정상 종료 경기 중 이 지표가 확인된 첫 5경기를 모아요. 새 경기 수집에는 시간이 걸릴 수 있어요.'));
  }
  box.append(h('div',{class:'ni-actions'},h('button',{class:'btn btn-ghost',type:'button',onclick:reload},'새 경기 확인'),h('button',{class:'btn btn-text',type:'button',onclick:()=>{removePractice(owner,d.type);box.replaceWith(practicePanel(c,d,reload));}},progress.state==='complete'||progress.state==='window_lost'?'새 연습 고르기':'연습 기록 중단')));
  return box;
 }
 const options=PRACTICE_KEYS.map(key=>d.metrics.find(m=>m.key===key)).filter(Boolean),select=h('select',{class:'input','aria-label':'연습할 지표'},options.map(m=>h('option',{value:m.key},m.label)));
 const action=h('button',{class:'btn btn-primary',type:'button',onclick:async()=>{
  action.disabled=true;select.disabled=true;feedback.textContent='현재 기록을 확인하고 연습을 시작하고 있어요.';
  try{const fresh=await c.api(`/api/stats/insights?${new URLSearchParams({member:owner,type:String(d.type)})}`);if(c.stale(c.seq)||!box.isConnected)return;const created=makePractice(fresh,owner,select.value);if(!storePractice(created))throw Error('storage_unavailable');box.replaceWith(practicePanel(c,fresh,reload));}
  catch(e){if(!c.stale(c.seq)&&box.isConnected)feedback.textContent=e.message==='practice_baseline_short'?'선택한 지표가 확인된 정상 종료 경기가 5개 이상 필요해요.':e.message==='storage_unavailable'?'이 브라우저에 연습 기록을 저장할 수 없어요. 저장 설정을 확인해 주세요.':'기록을 확인하지 못했어요. 잠시 후 다시 시작해 주세요.';}
  finally{if(box.isConnected){action.disabled=false;select.disabled=false;}}
 }},'이 지표로 5경기 연습');
 box.append(note('한 가지를 골라 다음 경기에서 연습해 보세요. 시작 직전 유효 5경기와 시작 이후 첫 유효 5경기를 비교해요.'),h('div',{class:'ni-actions'},select,action),feedback,note('정상 종료·유효 지표가 있는 경기만 세며, 모드별로 따로 저장해요. 28일이 지나거나 게임 계정이 바뀌면 새로 시작해요.'));
 return box;
}
function winLossPanel(c,d){
 const{h,note,empty}=tools(c),w=d.win_loss;
 const box=h('section',null,h('h2',{class:'ni-h2'},'승리·패배 경기 비교'));
 if(!w){box.append(empty('승패별 지표를 모으는 중이에요. 다음 정기 수집 후 표시해요.'));return box;}
 box.append(note(`정상 종료 승리 ${w.win}경기 · 패배 ${w.lose}경기 · 무승부 ${w.draw}경기는 비교에서 제외해요. 차이가 승패의 원인이라는 뜻은 아니에요.`),h('div',{class:'ni-scroll',role:'region',tabindex:'0','aria-label':'승리와 패배의 경기력 비교'},h('table',{class:'ni-table'},h('thead',null,h('tr',null,['지표','승리 경기','패배 경기','승리−패배','유효 승/패'].map(x=>h('th',{scope:'col'},x)))),h('tbody',null,(w.metrics||[]).map(m=>h('tr',null,h('th',{scope:'row'},m.label),h('td',null,valueText(m.win_value,m.unit)),h('td',null,valueText(m.lose_value,m.unit)),h('td',null,deltaText(m.win_value,m.lose_value,m.unit)),h('td',null,`${m.win_games} / ${m.lose_games}`)))))),note('시도 횟수가 있는 비율은 전체 성공/시도를 합쳐 계산해요. 기록이 없으면 —로 표시해요.'));
 return box;
}
function benchmarkPanel(c,d){
 const{h,note,empty}=tools(c),box=h('section',null,h('h2',{class:'ni-h2'},'랭커 경기력 표본과 비교')),body=h('div',null,empty('랭커 표본을 확인하고 있어요.'));box.append(body);
 Promise.resolve().then(async()=>{
  try{const b=await c.api('/api/stats/benchmark?type='+d.type);if(c.stale(c.seq)||!box.isConnected)return;
   replace(body,note(b.basis||'공식 순위에서 확인한 랭커의 정상 종료 경기 표본'),note(b.population||''),b.pending?empty(`현재 확인한 랭커 ${b.members??0}명 · 항목별 ${b.min_members||5}명 이상이 모이면 평균과 중간 범위를 보여 드려요. 랭커 스쿼드에서 새로 확인한 정상 경기로 표본을 모아요.`):null,h('a',{class:'btn btn-ghost',href:'#/squad/rankers'},'랭커 스쿼드에서 표본 확인'),
    h('div',{class:'ni-scroll',role:'region',tabindex:'0','aria-label':'랭커 경기력 표본과 나의 기록 비교'},h('table',{class:'ni-table'},h('thead',null,h('tr',null,['지표','내 기록','랭커 표본 평균','중간 50% 범위','랭커 수'].map(x=>h('th',{scope:'col'},x)))),h('tbody',null,(b.metrics||[]).map(m=>{const mine=d.metrics.find(x=>x.key===m.key);return h('tr',null,h('th',{scope:'row'},m.label),h('td',null,valueText(mine?.value,m.unit)),h('td',null,valueText(m.mean,m.unit)),h('td',null,finite(m.p25)&&finite(m.p75)?`${valueText(m.p25,m.unit)} ~ ${valueText(m.p75,m.unit)}`:'—'),h('td',null,String(m.members??0)));})))),note('내 기록은 최근 최대 30경기, 랭커는 1인당 최근 정상 종료 1경기예요. 관측 24시간·경기 7일 이내 자료만 사용해요. 높은 수치가 항상 좋은 경기력을 뜻하지는 않아요.'));
  }catch(e){if(!c.stale(c.seq)&&box.isConnected&&!e.handled)replace(body,empty('랭커 비교 자료를 확인하지 못했어요. 내 기록은 위에서 계속 볼 수 있어요.'));}
 });return box;
}
function duelSharePayload(d){
 const a=d.a?.nickname,b=d.b?.nickname;
 if(typeof a!=='string'||typeof b!=='string'||!a||!b||a===b||a.length>32||b.length>32||/[\u0000-\u001f\u007f]/.test(a+b)||!['all',40,50,52].includes(d.type)||!['all','28'].includes(d.period))throw Error('share_unavailable');
 const bytes=new TextEncoder().encode(JSON.stringify({v:1,a,b,t:d.type,p:d.period}));
 return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function readDuelShare(payload){
 if(typeof payload!=='string'||!/^[A-Za-z0-9_-]{1,700}$/.test(payload))throw Error('bad_share');
 let d;try{const raw=atob(payload.replace(/-/g,'+').replace(/_/g,'/'));d=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,c=>c.charCodeAt(0))));}catch{throw Error('bad_share');}
 if(!d||Object.keys(d).sort().join(',')!=='a,b,p,t,v'||d.v!==1)throw Error('bad_share');
 duelSharePayload({a:{nickname:d.a},b:{nickname:d.b},type:d.t,period:d.p});return d;
}
function duelShareUrl(d,locationLike){const u=new URL(locationLike.href);u.search='';u.hash='/stats/duel/share/'+duelSharePayload(d);return u.href;}
function duelShareText(d){const name=p=>p?.name||p?.nickname||'클럽원',s=d.summary||{};return`${name(d.a)} vs ${name(d.b)} · ${s.played??0}경기 · ${s.a_win??0}승 ${s.draw??0}무 ${s.b_win??0}패`;}
function drawDuelCanvas(canvas,d){
 canvas.width=1080;canvas.height=640;const g=canvas.getContext('2d');if(!g)throw Error('canvas_unavailable');
 const gradient=g.createLinearGradient(0,0,1080,640);gradient.addColorStop(0,'#2a0711');gradient.addColorStop(.55,'#09090b');gradient.addColorStop(1,'#102b35');g.fillStyle=gradient;g.fillRect(0,0,1080,640);g.strokeStyle='#79414f';g.lineWidth=2;g.strokeRect(32,32,1016,576);
 const text=(value,x,y,size=30,color='#e9e5e7',align='left',max=940)=>{g.textAlign=align;g.fillStyle=color;g.font=`700 ${size}px Pretendard, sans-serif`;g.fillText(String(value),x,y,max);};
 const name=p=>p?.name||p?.nickname||'클럽원',s=d.summary||{};
 text('NV CLUB  /  HEAD TO HEAD',76,101,24,'#f07791');text('클럽원 맞대결',76,165,40);
 text(name(d.a),282,268,34,'#f1c0cd','center',380);text(name(d.b),798,268,34,'#b0d5e2','center',380);text('VS',540,268,26,'#aaa','center');
 text(`${s.a_win??0}승`,282,377,82,'#fff','center');text(`${s.b_win??0}승`,798,377,82,'#fff','center');text(`${s.played??0}경기`,540,347,28,'#c9c4c6','center');text(`${s.draw??0}무`,540,390,24,'#c9c4c6','center');
 text(`${valueText(s.a_goals)} 득점`,282,437,26,'#d7b1bd','center');text(`${valueText(s.b_goals)} 득점`,798,437,26,'#a6c9d5','center');
 const kind=d.type==='all'?'수집한 내전 전체':({40:'클래식 1on1',50:'공식경기',52:'감독모드'}[d.type]||'내전');text(`${kind} · ${d.period==='28'?'최근 28일':'누적 기록'}`,76,523,25,'#bbb');
 text('Data based on NEXON Open API',76,570,18,'#969095');text('nv-fconline.github.io',1002,570,18,'#969095','right');return canvas;
}
function duelSharePanel(c,d){
 const{h,note}=tools(c),status=note('로그인한 클럽원끼리 열 수 있는 링크예요. 이미지는 이 기기에 저장해요.');status.setAttribute('role','status');
 const link=h('input',{class:'input',readonly:true,'aria-label':'맞대결 공유 링크',hidden:true});
 const share=h('button',{class:'btn btn-ghost',type:'button',onclick:async()=>{try{const url=duelShareUrl(d,location);if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(url);status.textContent='맞대결 링크를 복사했어요.';}catch{try{link.value=duelShareUrl(d,location);link.hidden=false;link.focus();link.select();status.textContent='아래 링크를 복사해서 보내 주세요.';}catch{status.textContent='현재 연결된 두 게임 닉네임을 확인하지 못해 링크를 만들 수 없어요.';}}}},'링크 복사');
 const save=h('button',{class:'btn btn-primary',type:'button',onclick:async()=>{save.disabled=true;try{await document.fonts?.ready;const canvas=drawDuelCanvas(document.createElement('canvas'),d);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error();const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='NV-맞대결.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);status.textContent='맞대결 이미지를 저장했어요.';}catch{status.textContent='이미지를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.';}finally{save.disabled=false;}}},'이미지 저장');
 return h('section',{class:'ni-share'},h('div',{class:'ni-actions'},share,save),status,link);
}
async function renderSharedDuel(c,payload){
 const{h,empty}=tools(c);c.setTitle('공유한 맞대결');c.show([...c.header('duel'),h('h1',{class:'h1'},'공유한 맞대결'),empty('연결된 두 클럽원을 확인하고 있어요.')]);
 try{const link=readDuelShare(payload),roster=await c.api('/api/stats');if(c.stale(c.seq))return;const members=(roster.members||[]).filter(m=>m.link?.status==='ok');const resolve=name=>members.filter(m=>m.link.nickname===name);const a=resolve(link.a),b=resolve(link.b);if(a.length!==1||b.length!==1)throw Error('member_changed');return renderDuel(c,a[0].discord_id,b[0].discord_id,link.t,link.p);}
 catch(e){if(!c.stale(c.seq)&&!e.handled)c.show([...c.header('duel'),h('h1',{class:'h1'},'공유한 맞대결'),empty('두 게임 닉네임을 현재 클럽원과 연결하지 못했어요. 닉네임이나 명단이 바뀌었다면 맞대결에서 다시 골라 주세요.'),h('a',{class:'btn btn-primary',href:'#/stats/duel'},'맞대결 열기')]);}
}

function rivalHighlights(rows){
 const eligible=(rows||[]).filter(r=>r.played>=3&&finite(r.win_rate));
 const most=[...(rows||[])].sort((a,b)=>b.played-a.played)[0];
 const low=eligible.filter(r=>r.win_rate<50).sort((a,b)=>a.win_rate-b.win_rate||b.played-a.played)[0];
 const high=eligible.filter(r=>r.win_rate>50).sort((a,b)=>b.win_rate-a.win_rate||b.played-a.played)[0];
 return [['자주 만난 상대',most],['까다로운 상대',low],['내가 강한 상대',high]].filter(([,r])=>r);
}
function tools(c){
 const h=c.h;
 const error=e=>({member_unlinked:'이 클럽원의 게임 닉네임이 아직 연결되지 않았어요.',member_required:'클럽원을 골라 주세요.',same_member:'서로 다른 두 명을 골라 주세요.',bad_member:'클럽원을 다시 골라 주세요.',bad_type:'경기 종류를 다시 골라 주세요.',bad_period:'집계 기간을 다시 골라 주세요.'}[e?.code]||c.errorText(e));
 const note=text=>h('p',{class:'ni-note'},text);
 const empty=text=>h('div',{class:'ni-empty'},text);
 const selectMember=(label,items,value,blank)=>h('label',{class:'ni-field'},h('span',null,label),h('select',{class:'input', 'aria-label':label},blank?h('option',{value:''},blank):null,items.map(m=>h('option',{value:m.discord_id,selected:m.discord_id===value},`${m.name||m.nickname||'클럽원'}${m.discord_id===c.me?.id?' · 나':''}`))));
 const metricTable=(rows,duel)=>h('div',{class:'ni-scroll',role:'region','aria-label':duel?'맞대결 지표 비교':'개인 경기력과 클럽 평균',tabindex:'0'},h('table',{class:'ni-table'},h('thead',null,h('tr',null,(duel?['지표','선택 1','선택 2','기록 경기']:['지표','내 기록','클럽 평균','최근 5경기','이전 경기 대비']).map(v=>h('th',{scope:'col'},v)))),h('tbody',null,rows.map(m=>h('tr',null,h('th',{scope:'row'},m.label),h('td',null,valueText(duel?m.a:m.value,m.unit)),h('td',null,valueText(duel?m.b:m.club_value,m.unit)),h('td',null,duel?String(m.games??'—'):valueText(m.recent5_value,m.unit)),duel?null:h('td',null,deltaText(m.recent5_value,m.previous_value,m.unit)))))));
 const stamp=d=>d.updated_at?note(`기록 확인 ${new Date(d.updated_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}`):null;
 return{h,error,note,empty,selectMember,metricTable,stamp};
}
async function renderInsights(c,memberId,type=50){
 const{h,error,note,empty,selectMember,metricTable,stamp}=tools(c);c.setTitle('내 플레이 진단');
 const result=h('div',{class:'ni-results','aria-live':'polite'}),form=h('form',{class:'ni-filters'}),shell=h('div',{class:'ni-page'},form,result);
 c.show([...c.header('insights'),h('p',{class:'idx'},'MY PLAY'),h('h1',{class:'h1',tabindex:'-1'},'내 플레이 진단'),h('p',{class:'desc'},'최근 경기에서 잘한 점과 보완할 점을 클럽 기록과 함께 살펴봐요.'),shell]);
 let generation=0;result.append(empty('연결된 클럽원 목록을 불러오는 중이에요.'));
 let roster;try{roster=await c.api('/api/stats');}catch(e){if(!c.stale(c.seq)&&!e.handled)replace(result,empty(error(e)),h('button',{class:'btn btn-ghost',onclick:()=>renderInsights(c,memberId,type)},'다시 불러오기'));return;}
 if(c.stale(c.seq))return;
 const members=(roster.members||[]).filter(m=>m.link?.status==='ok');if(!members.length){replace(result,empty('연결된 클럽원 기록이 아직 없어요.'));return;}
 const chosen=members.some(m=>m.discord_id===memberId)?memberId:members.some(m=>m.discord_id===c.me?.id)?c.me.id:members[0].discord_id;
 const memberField=selectMember('분석할 클럽원',members,chosen),member=memberField.querySelector('select');
 const mode=h('select',{class:'input','aria-label':'진단 경기 종류'},[[50,'공식경기'],[52,'감독모드']].map(([v,t])=>h('option',{value:v,selected:Number(type)===v},t)));
 const submit=h('button',{class:'btn btn-primary',type:'submit'},'진단 보기');
 form.append(memberField,h('label',{class:'ni-field'},h('span',null,'경기 종류'),mode),submit);form.addEventListener('submit',e=>{e.preventDefault();load();});
 async function load(){
  const mine=++generation,alive=()=>!c.stale(c.seq)&&mine===generation&&shell.isConnected;submit.disabled=true;result.setAttribute('aria-busy','true');
  member.disabled=true;mode.disabled=true;
  if(!result.querySelector('.ni-summary'))replace(result,empty('경기 기록을 분석하고 있어요.'));
  try{const d=await c.api(`/api/stats/insights?${new URLSearchParams({member:member.value,type:mode.value})}`);if(!alive())return;draw(d);}
  catch(e){if(alive()&&!e.handled)replace(result,empty(error(e)),h('button',{class:'btn btn-ghost',type:'button',onclick:load},'다시 불러오기'));}
  finally{if(alive()){submit.disabled=false;member.disabled=false;mode.disabled=false;result.removeAttribute('aria-busy');}}
 }
 function patterns(d){
  const side=(data,title)=>h('section',{class:'ni-panel'},h('h3',null,title),['methods','locations'].map((key)=>{
   const g=data?.[key];return h('div',{class:'ni-pattern'},h('h4',null,key==='methods'?'골 방식':'골 위치'),note(`기록 ${g?.games??0}경기 · ${valueText(g?.total,'골')}`),g?.items?.length?h('dl',{class:'ni-bars'},g.items.map(i=>h('div',null,h('dt',null,i.label),h('dd',null,h('span',null,`${valueText(i.count,'골')} · ${valueText(i.percent,'%')}`),h('i',{'aria-hidden':'true',style:`--ni-bar:${Math.max(0,Math.min(100,finite(i.percent)?i.percent:0))}%`})) ))):empty('이 항목의 골 기록을 아직 확인하지 못했어요.'));}),note(`자책골 ${valueText(data?.own_goals?.count,'골')} · 기록 ${data?.own_goals?.games??0}경기`));
  return h('section',null,h('h2',{class:'ni-h2'},'득점·실점 패턴'),note('골 방식과 위치는 같은 골을 각각 분류한 값이에요. 두 분류를 더하지 않아요. 확인되지 않은 기록은 —로 표시해요.'),h('div',{class:'ni-two'},side(d.patterns?.for,'내가 넣은 골'),side(d.patterns?.against,'내가 내준 골')));
 }
 function draw(d){
  const s=d.summary||{},r=d.recent5||{},coverage=d.coverage||{};
  const cards=[['최근 경기',`${s.played??0}경기`],['승 · 무 · 패',`${s.win??0} · ${s.draw??0} · ${s.lose??0}`],['최근 5경기',finite(r.played)?`${r.win??0}승 ${r.draw??0}무 ${r.lose??0}패`:'—'],['정상 종료',valueText(s.normal_games,'경기')]];
  replace(result,h('section',{class:'ni-summary','aria-label':'최근 전적 요약'},cards.map(([title,value])=>h('div',null,h('span',null,title),h('strong',null,value)))),
   note(`최근 최대 ${d.window?.size||30}경기 · 경기력은 정상 종료 기록 기준 · 몰수 ${valueText(s.forfeit_games,'경기')} · 종료 확인 전 ${valueText(s.unknown_end_games,'경기')}`),
   coverage.pending?h('p',{class:'info',role:'status'},'새 진단 기록을 순서대로 모으는 중이에요. 확인된 기록부터 보여 드려요.'):null,
   h('section',null,h('h2',{class:'ni-h2'},'이번 기록에서 볼 점'),d.diagnoses?.length?h('div',{class:'ni-diagnoses'},d.diagnoses.map(x=>h('article',{class:`ni-diagnosis ni-${['strength','improve','trend'].includes(x.kind)?x.kind:'trend'}`},h('span',null,{strength:'강점',improve:'보완할 점',trend:'최근 변화'}[x.kind]||'참고'),h('h3',null,x.title),h('p',null,x.text)))):empty('진단에 필요한 경기 수가 아직 부족해요. 충분한 기록이 모이면 표시해요.')),
   h('section',null,h('h2',{class:'ni-h2'},'경기력과 클럽 평균'),d.metrics?.length?metricTable(d.metrics,false):empty('표시할 경기력 지표가 아직 없어요.'),note(`클럽 평균은 정상 종료 기록이 ${d.club?.min_games??5}경기 이상인 클럽원 ${d.club?.members??0}명 기준이에요. 항목마다 유효한 기록 수가 다를 수 있어요.`)),
   practicePanel(c,d,load),winLossPanel(c,d),benchmarkPanel(c,d),patterns(d),stamp(d),h('p',{class:'sq-src'},'Data based on NEXON Open API'));
 }
 await load();
}
async function renderDuel(c,aId,bId,type='all',period='all'){
 const{h,error,note,empty,selectMember,metricTable}=tools(c);c.setTitle('클럽원 맞대결');
 const form=h('form',{class:'ni-filters'}),result=h('div',{class:'ni-results','aria-live':'polite'}),shell=h('div',{class:'ni-page'},form,result);
 c.show([...c.header('duel'),h('p',{class:'idx'},'CLUB RIVAL'),h('h1',{class:'h1',tabindex:'-1'},'클럽원 맞대결'),h('p',{class:'desc'},'모아 둔 내전에서 두 클럽원의 상대 전적을 비교해요.'),shell]);
 let roster;try{roster=await c.api('/api/stats');}catch(e){if(!c.stale(c.seq)&&!e.handled)replace(result,empty(error(e)));return;}if(c.stale(c.seq))return;
 const members=(roster.members||[]).filter(m=>m.link?.status==='ok');if(!members.length){result.append(empty('비교할 클럽원 기록이 아직 없어요.'));return;}
 const fa=selectMember('첫 번째 클럽원',members,aId||c.me?.id),fb=selectMember('두 번째 클럽원',members,bId,'상대를 고르세요');
 const a=fa.querySelector('select'),b=fb.querySelector('select'),mode=h('select',{class:'input','aria-label':'맞대결 경기 종류'},[['all','수집한 내전 전체'],['40','클래식 1on1'],['50','공식경기'],['52','감독모드']].map(([v,label])=>h('option',{value:v,selected:String(type)===v},label)));
 const range=h('select',{class:'input','aria-label':'맞대결 집계 기간'},[['all','누적'],['28','최근 28일']].map(([v,label])=>h('option',{value:v,selected:(String(period)==='28'?'28':'all')===v},label)));
 const submit=h('button',{class:'btn btn-primary',type:'submit'},'맞대결 보기');form.append(fa,fb,h('label',{class:'ni-field'},h('span',null,'경기 종류'),mode),h('label',{class:'ni-field'},h('span',null,'집계 기간'),range),submit);
 let generation=0;form.addEventListener('submit',e=>{e.preventDefault();load();});range.addEventListener('change',load);
 async function load(){
  if(a.value===b.value){replace(result,empty('서로 다른 두 명을 골라 주세요.'));return;}
  const mine=++generation,alive=()=>!c.stale(c.seq)&&mine===generation&&shell.isConnected;submit.disabled=true;a.disabled=true;b.disabled=true;mode.disabled=true;range.disabled=true;result.setAttribute('aria-busy','true');
  try{const qs=new URLSearchParams({a:a.value,type:mode.value,period:range.value});if(b.value)qs.set('b',b.value);const d=await c.api(`/api/stats/duel?${qs}`);if(alive())draw(d);}
  catch(e){if(alive()&&!e.handled)replace(result,empty(error(e)),h('button',{class:'btn btn-ghost',type:'button',onclick:load},'다시 불러오기'));}
  finally{if(alive()){submit.disabled=false;a.disabled=false;b.disabled=false;mode.disabled=false;range.disabled=false;result.removeAttribute('aria-busy');}}
 }
 function draw(d){
  const s=d.summary||{},name=p=>p?.name||p?.nickname||'클럽원';
  const shownPeriod=d.period==='all'?'all':d.period==='28'||d.days===28?'28':null;
  const datedNote=(label,at,dayOnly=false)=>{if(!finite(at)||at<=0)return null;const date=new Date(at);if(!Number.isFinite(date.getTime()))return null;return note(`${label} ${dayOnly?date.toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}):date.toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}`);};
  const rivalRows=(d.opponents||[]).map(r=>h('tr',null,h('th',{scope:'row'},h('button',{class:'btn btn-text',type:'button',onclick:()=>{b.value=r.member.discord_id;load();}},name(r.member))),h('td',null,r.played),h('td',null,`${r.win} / ${r.draw} / ${r.lose}`),h('td',null,valueText(r.win_rate,'%'))));
  replace(result,
   note(shownPeriod==='all'?'누적 기록':shownPeriod==='28'?'최근 28일 기록':'집계 기간을 확인하지 못했어요. 기록 범위를 다시 확인해 주세요.'),
   shownPeriod==='28'&&range.value==='all'?note('현재 응답은 최근 28일 기록이에요. 누적 기록은 서버 반영 후 보여요.'):null,
   shownPeriod==='all'?note('정기 갱신으로 확인한 맞대결을 모아요. 조회가 중단된 기록은 제외될 수 있어요.'):null,
   d.b?h('section',{class:'ni-duel-score','aria-label':'맞대결 승수'},h('div',null,h('span',null,name(d.a)),h('strong',null,`${s.a_win??0}승`),h('small',null,valueText(s.a_goals,'득점'))),h('div',{class:'ni-duel-mid'},`${s.played??0}경기`,h('small',null,`${s.draw??0}무`)),h('div',null,h('span',null,name(d.b)),h('strong',null,`${s.b_win??0}승`),h('small',null,valueText(s.b_goals,'득점')))):empty('아래 상대 목록에서 클럽원을 누르거나 위에서 상대를 골라 주세요.'),
   d.b?duelSharePanel(c,d):null,
   d.b&&d.metrics?.length?metricTable(d.metrics,true):null,
   d.b?note(`경기력 지표는 정상 종료 ${d.coverage?.normal_games??0}경기 기준이에요. 몰수 ${d.coverage?.forfeit_games??0}경기와 종료 확인 전 ${d.coverage?.unknown_end_games??0}경기는 승패에만 포함해요.`):null,
   h('div',{class:'ni-rivals'},rivalHighlights(d.opponents).map(([label,r])=>h('button',{class:'ni-rival',type:'button',onclick:()=>{b.value=r.member.discord_id;load();}},h('small',null,label),h('strong',null,name(r.member)),h('span',null,`${r.played}경기 · 내 승률 ${valueText(r.win_rate,'%')}`)))),
   d.b?h('section',null,h('h2',{class:'ni-h2'},'최근 맞대결'),d.matches?.length?h('ul',{class:'ni-match-list'},d.matches.map(m=>h('li',null,h('time',null,new Date(m.played_at).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})+' · '+({40:'클래식',50:'공식경기',52:'감독모드'}[m.match_type]||'내전')),h('span',null,`${name(m.a)} ${m.a?.goals??'—'} : ${m.b?.goals??'—'} ${name(m.b)}`)))):empty('이 기간에 수집한 두 사람의 맞대결이 없어요.')):null,
   h('section',null,h('h2',{class:'ni-h2'},`${name(d.a)}의 상대별 전적`),rivalRows.length?h('div',{class:'ni-scroll'},h('table',{class:'ni-table'},h('thead',null,h('tr',null,['상대','경기','승 / 무 / 패','승률'].map(t=>h('th',{scope:'col'},t)))),h('tbody',null,rivalRows))):empty('이 기간에 수집한 상대별 내전 기록이 없어요.')),
   note(`상대별 강약점은 3경기 이상에서 표시해요. ${shownPeriod==='all'?'정기 갱신으로 확인한 맞대결 전체를 집계해요.':shownPeriod==='28'?'최근 28일 수집 기록 전체로 집계해요.':''} 경기 상세는 최신 30경기까지 보여 드려요. 수집하지 못한 경기는 포함되지 않아요.`),
   datedNote('가장 이른 경기',d.first_match_at,true),datedNote('자료 확인',d.refreshed_at),datedNote('최근 경기',d.updated_at),h('p',{class:'sq-src'},'Data based on NEXON Open API'));
 }
 await load();
}
root.NVInsights=Object.freeze({renderInsights,renderDuel,renderSharedDuel,valueText,deltaText,rivalHighlights,makePractice,practiceProgress,practiceAverage,duelSharePayload,readDuelShare,duelShareUrl,duelShareText,drawDuelCanvas,clearPrivateState});
})(globalThis);
