/* NV squad adaptation and seven-day ranker trends. No external dependencies. */
(function(root){
'use strict';
const level=p=>Number.isInteger(p?.adaptation)&&p.adaptation>=1&&p.adaptation<=5?p.adaptation:1;
const bonus=p=>level(p)-1;
function apply(squad,value){
 if(!Number.isInteger(value)||value<1||value>5)throw new RangeError('적응도는 1~5레벨이에요.');
 if(!Array.isArray(squad?.slots)||!Array.isArray(squad?.bench))throw new TypeError('스쿼드를 확인해 주세요.');
 const change=p=>p?{...p,adaptation:value}:null;
 return {...squad,adaptation:value,slots:squad.slots.map(change),bench:squad.bench.map(change)};
}
root.NVSquadAdaptation=Object.freeze({level,bonus,apply});
function renderTrend(h,t,{nameEl,seasonEl}={}){
 const panel=h('section',{class:'sq-week-trend','aria-label':'지난주 대비 선수 사용률'},h('h3',{class:'sq-h'},'이번 주 뜨는 선수'));
 const note=text=>h('p',{class:'hint'},text);
 if(!t||t.pending){
  const text=t?.reason==='position_sample_small'?'이 포지션을 쓰는 표본이 두 시점 모두 5명 이상일 때 비교해요.':
   t?.reason==='current_sample_pending'?'현재 랭커 선발 표본을 끝까지 확인하면 오늘 자료를 남겨요.':
   t?.reason==='temporarily_unavailable'?'주간 비교 자료를 잠시 불러오지 못했어요.':
   '같은 팀컬러·표본 수의 7일 전 자료가 아직 없어요. 실제로 모인 두 시점의 자료가 있을 때 변화량을 보여 드려요.';
  panel.append(note(text));return panel;
 }
 panel.append(note(`${t.previous_date} → ${t.current_date} · 이 포지션을 기용한 ${t.previous_position_users}명 → ${t.current_position_users}명 · 같은 팀컬러·표본 수, 포메이션 전체 기준`));
 const rows=(t.players||[]).filter(p=>Number.isFinite(p.delta_pp)&&p.delta_pp>0).slice(0,10);
 if(!rows.length)panel.append(note('확인한 두 시점에서 사용률이 오른 카드가 없어요.'));
 else panel.append(h('div',{class:'sq-team-table-wrap'},h('table',{class:'sq-team-table'},
  h('thead',null,h('tr',null,['선수 · 시즌','7일 전','현재','변화'].map(s=>h('th',{scope:'col'},s)))),
  h('tbody',null,rows.map(p=>h('tr',null,
   h('th',{scope:'row'},p.name||(nameEl?nameEl(p.spid):`카드 #${p.spid}`),h('small',{class:'muted'},' · ',p.season||(seasonEl?seasonEl(p.spid):''))),
   h('td',null,`${p.previous_share.toFixed(1)}%`),h('td',null,`${p.current_share.toFixed(1)}%`),
   h('td',{class:'sky'},`+${p.delta_pp.toFixed(1)}%p`)))))));
 panel.append(note('전체 랭커 통계가 아닌 조회한 랭커의 최근 선발 표본이에요. 두 시점의 인원이 달라질 수 있으며, 한 명이 여러 카드를 쓰면 비율 합계가 100%를 넘을 수 있어요.'));
 return panel;
}
root.NVRankerTrend=Object.freeze({render:renderTrend});
})(globalThis);
