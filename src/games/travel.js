import {family,range,rand,btn,say,next,finish,esc} from './family.js';
const cities=['출발','부산','오사카','타이베이','행운','방콕','다낭','시드니','무인도','두바이','로마','파리','행운','런던','뉴욕','서울'];
const price=j=>100+20*j;
const cell=j=>j<5?[1,j+1]:j<9?[j-3,5]:j<13?[5,13-j]:[17-j,1];
const team=(s,i)=>s.team?i%2:i;
const owned=(s,i,j)=>s.owner[j]>=0&&team(s,s.owner[j])===team(s,i);
const value=(s,i)=>s.cash[i]<=0?0:s.cash[i]+s.owner.reduce((a,x,j)=>a+(x===i?price(j)+100*s.level[j]:0),0);
function endTurn(s){
 const i=s.cur;
 if(s.cash[i]<=0){
  s.cash[i]=0;s.owner.forEach((x,j)=>{if(x===i){s.owner[j]=-1;s.level[j]=0}});
  say(s,s.names[i]+' 파산');
 }
 s.offer=false;
 const alive=range(s.ids.length).filter(j=>s.cash[j]>0);
 if(new Set(alive.map(j=>team(s,j))).size<=1||++s.turn>=s.limit){
   const assets=s.ids.map((_,j)=>value(s,j)),scores=assets.map((_,j)=>assets.reduce((a,x,k)=>a+(team(s,k)===team(s,j)?x:0),0));
   finish(s,scores,s.names.map((n,j)=>n+' · 자산 '+assets[j]+(s.team?' / 팀 '+scores[j]:'')));return;
 }
 do next(s);while(!s.cash[s.cur]);
}
export default family({
 id:'travel',name:'도시 한 바퀴',emoji:'🌏',minPlayers:2,maxPlayers:6,
 tagline:'도시를 사고 호텔을 짓는 세계여행',desc:'주사위 두 개로 세계를 돌며 가족과 자산을 겨뤄요.',
 options:[{key:'laps',label:'인당 기본 턴 수',def:12,choices:[8,12,20].map(v=>({v,label:v+'턴'}))},{key:'teams',label:'경기 방식',def:'solo',choices:[{v:'solo',label:'개인전'},{v:'pair',label:'팀전 (4·6명 짝수일 때)'}]}],
 rules:['여행 자금 900으로 출발합니다. 출발점을 지나면 250을 받아요. 여행 자금은 지갑과 별개입니다.','빈 도시는 구입하고 내 도시는 한 번에 100씩 최대 2단계까지 건설해요. 상대 도시에 도착하면 땅값 절반과 건물당 120을 냅니다.','무인도는 다음 차례 한 번 휴식, 행운 칸은 보너스 또는 여행비입니다. 자금이 0이 되면 파산해요.','총 턴 수는 참가 인원 × 설정값. 마지막 생존 또는 종료 시 현금과 부동산 가치 합계로 우승합니다. 4·6인 팀전은 차례 순으로 A/B를 번갈아 배정하며 팀원은 통행료가 없어요.'],
 init(s,o){
   s.team=o.teams==='pair'&&[4,6].includes(s.ids.length);s.limit=s.ids.length*([8,12,20].includes(+o.laps)?+o.laps:12);
   s.turn=0;s.cash=s.ids.map(()=>900);s.pos=s.ids.map(()=>0);s.skip=s.ids.map(()=>false);
   s.owner=Array(16).fill(-1);s.level=Array(16).fill(0);s.dice=[];
 },
 stat:(s,i)=>(s.team?'AB'[i%2]+' ':'')+(i+1)+'번 '+(s.cash[i]||'파산'),
 ai:s=>({type:s.offer?(s.cash[s.cur]>s.offer+140?'buy':'pass'):'roll'}),
 move(s,{type}){
   const i=s.cur;
   if(s.offer){
     if(type==='buy'&&s.cash[i]>s.offer){
       const j=s.pos[i];s.cash[i]-=s.offer;
       if(s.owner[j]===i)s.level[j]++;else s.owner[j]=i;
       say(s,cities[j]+' '+(s.level[j]?'건설':'구입')+' −'+s.offer);
     }else if(type!=='pass')return false;
     endTurn(s);return true;
   }
   if(type!=='roll')return false;
   if(s.skip[i]){s.skip[i]=false;say(s,s.names[i]+' 무인도 휴식');endTurn(s);return true}
   s.dice=[1+rand(6),1+rand(6)];const dest=s.pos[i]+s.dice[0]+s.dice[1],j=s.pos[i]=dest%16;
   if(dest>=16){s.cash[i]+=250;say(s,'출발점 통과 +250')}
   say(s,s.names[i]+' → '+cities[j]);
   if(j===8)s.skip[i]=true;
   else if(j===4||j===12){
     const [event,x]=[['여행비',-150],['축제',200],['환급',100],['수리비',-80]][rand(4)];
     s.cash[i]+=x;say(s,event+' '+(x>0?'+':'')+x);
   }else if(j){
     const owner=s.owner[j];
     if(owner<0)s.offer=price(j);
     else if(owner===i&&s.level[j]<2)s.offer=100;
     else if(!owned(s,i,j)){
       const rent=Math.min(s.cash[i],price(j)/2+120*s.level[j]);
       s.cash[i]-=rent;s.cash[owner]+=rent;say(s,'통행료 '+rent+' → '+s.names[owner]);
     }
   }
   if(!s.offer)endTurn(s);return true;
 },
 html(s){
   const i=s.cur,j=s.pos[i];
   return `<div class="vx-map">${cities.map((n,k)=>`<div class="${k===j?'here':''}" style="grid-area:${cell(k).join('/')}"><b>${n}</b><small>${s.owner[k]<0?(k%4?price(k):['🚩','🎁','🏝️','🎁'][k/4]):(s.owner[k]+1)+'번'+'★'.repeat(s.level[k])}</small><strong>${s.pos.map((p,h)=>p===k&&s.cash[h]?h+1:'').join('')}</strong></div>`).join('')}
   <section>✈️ WORLD TOUR<br><b>${s.dice.map(d=>'⚀⚁⚂⚃⚄⚅'[d-1]).join(' ')||'🌍'}</b><br>${Math.min(s.turn+1,s.limit)} / ${s.limit}턴 · ${cities[j]}<br>자산 ${value(s,i)}</section></div>
   ${s.offer?'<div class="vx-grid">'+btn((s.owner[j]===i?'건설 ':'구입 ')+s.offer,'buy',0,s.cash[i]<=s.offer,'primary')+btn('지나가기','pass')+'</div>':btn(s.skip[i]?'🏝️ 한 턴 쉬기':'🎲 주사위 던지기','roll',0,false,'primary')}
   <p>아래 숫자는 말 번호 · ★는 건물 단계</p>`;
 }
});
