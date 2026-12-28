// 도시 한 바퀴 · 호텔 투어. 주사위와 이벤트는 방장 엔진에서만 결정한다.
import {family,range,rand,btn,say,next,finish,esc} from './family.js';
import {play,vibrateFor} from '../audio.js';
const city=['출발','부산','오사카','행운','타이베이','공항','방콕','다낭','발리','시드니','무인도','두바이','로마','행운','파리','축제','바르셀로나','런던','뉴욕','서울'];
const specials={0:'🚩',3:'🎁',5:'✈️',10:'🏝️',13:'🎁',15:'🎡'};
const sites=range(20).filter(j=>!specials[j]);
const colors=['#ed485a','#246ae1','#008665','#853daf','#b75b00','#394052'];
const district=['#ef715e','#179b89','#7662d5','#d78a12'];
const tier=['토지','빌라','빌딩','호텔'],cost=[0,120,280,500],income=[0,85,200,410];
const price=j=>100+15*j;
const team=(s,i)=>s.team?i%2:i;
const allied=(s,a,b)=>a>=0&&b>=0&&team(s,a)===team(s,b);
const region=j=>Math.floor(j/5);
const holdings=(s,i)=>sites.filter(j=>s.owner[j]===i);
const total=(s,i)=>s.cash[i]+holdings(s,i).reduce((a,j)=>a+price(j)+cost[s.level[j]],0);
const combo=(s,j,i)=>sites.some(k=>k!==j&&region(j)===region(k)&&allied(s,s.owner[k],i));
export function rent(s,j,l=s.level[j],i=s.owner[j]){
 return Math.round((Math.round(price(j)/2)+income[l])*(combo(s,j,i)?1.5:1)*(s.fest===j?2:1));
}
function note(s,text){s.news.push(text);say(s,text)}
function closeTurn(s){
 const i=s.cur;
 s.offer=null;s.mode='ready';s.managed=false;
 if(s.cash[i]<=0){
   s.cash[i]=0;
   for(const j of holdings(s,i)){s.owner[j]=-1;s.level[j]=0}
   note(s,s.names[i]+' 파산 · 보유 도시 매각');
 }
 const alive=range(s.ids.length).filter(j=>s.cash[j]>0);
 if(new Set(alive.map(j=>team(s,j))).size<=1||s.turn+1>=s.limit){
   const assets=s.ids.map((_,j)=>total(s,j));
   const scores=assets.map((_,j)=>assets.reduce((a,x,k)=>a+(team(s,k)===team(s,j)?x:0),0));
   finish(s,scores,s.names.map((n,j)=>n+' · 자산 '+assets[j]+' · 호텔 '+holdings(s,j).filter(k=>s.level[k]===3).length+'채'+(s.team?' · 팀 '+scores[j]:'')));
   return;
 }
 s.turn++;
 if(s.extra&&s.cash[i]&&!s.skip[i]){
   note(s,'더블! '+s.names[i]+' 한 번 더');s.extra=false;return;
 }
 s.extra=false;
 do next(s);while(!s.cash[s.cur]);
}
function land(s,j){
 const i=s.cur,owner=s.owner[j];
 s.pos[i]=j;
 note(s,s.names[i]+' → '+city[j]);
 if(j===5){s.mode='fly';note(s,'✈️ 원하는 도시로 직행');return}
 if(j===10){s.skip[i]=true;note(s,'🏝️ 다음 차례 휴식 또는 120에 탈출')}
 else if(j===15){
   const owned=holdings(s,i);
   if(owned.length){s.mode='festival';note(s,'🎡 임대료를 2배로 올릴 도시 선택');return}
   s.cash[i]+=250;note(s,'🎡 축제 지원금 +250');
 }else if(j===3||j===13){
   const [name,x]=[['여행 가방 분실',-120],['호텔 예약금 환급',240],['여행 사진 공모전',350],['현지 맛집 투어',-80],['관광 보너스',180]][rand(5)];
   s.cash[i]+=x;note(s,'🎁 '+name+' '+(x>0?'+':'')+x);
 }else if(j===0){s.cash[i]+=150;note(s,'정확히 도착! +150')}
 else if(owner<0||owner===i&&s.level[j]<3){
   s.mode='offer';s.offer=j;return;
 }else if(!allied(s,owner,i)){
   const fee=Math.min(s.cash[i],rent(s,j));
   s.cash[i]-=fee;s.cash[owner]+=fee;
   note(s,city[j]+' '+tier[s.level[j]]+' · '+s.names[i]+' → '+s.names[owner]+' 임대료 '+fee);
   s.payment=fee;
 }else {s.cash[i]+=100;note(s,'단골 손님 매출 +100')}
 closeTurn(s);
}
function quote(s,j,l){return s.owner[j]===-1?price(j)+cost[l]:cost[l]-cost[s.level[j]]}
function choices(s,j){
 if(!sites.includes(j))return [];
 return range(4).filter(l=>s.owner[j]===-1||l>s.level[j]);
}
function move(s,{type,i:j,level}){
 const i=s.cur;
 if(s.mode==='fly'||s.mode==='festival'){
   if(type!=='target'||!sites.includes(j))return false;
   if(s.mode==='festival'&&s.owner[j]!==i)return false;
   s.news=[];s.fx=null;
   if(s.mode==='fly'){
     s.fx={kind:'fly',i,from:5,to:j};land(s,j);
   }else{
     s.fest=j;note(s,'🎡 '+city[j]+' 개최! 다음 개최지 선정까지 임대료 2배');closeTurn(s);
   }
   return true;
 }
 if(s.mode==='offer'&&type==='pass'){
   s.fx=null;s.news=[];note(s,s.names[i]+' · 거래 보류');closeTurn(s);return true;
 }
 if(type==='build'){
   if(s.mode==='offer'?s.offer!==j:s.managed||s.skip[i]||s.owner[j]!==i)return false;
   if(!choices(s,j).includes(level))return false;
   const due=quote(s,j,level);
   if(due>=s.cash[i])return false;
   s.cash[i]-=due;s.owner[j]=i;s.level[j]=level;
   s.news=[];s.fx={kind:'build',i,to:j};s.payment=0;
   note(s,s.names[i]+' · '+city[j]+' '+tier[level]+(level?' 완공':' 매입')+' −'+due+' / 임대료 '+rent(s,j));
   if(s.mode==='offer')closeTurn(s);else s.managed=true;
   return true;
 }
 if(type!=='roll'&&type!=='escape')return false;
 if(s.mode!=='ready'||type==='escape'&&(!s.skip[i]||s.cash[i]<=120))return false;
 s.news=[];s.fx=null;s.payment=0;
 if(s.skip[i]){
   s.skip[i]=false;
   if(type==='roll'){note(s,s.names[i]+' 무인도 휴식');closeTurn(s);return true}
   s.cash[i]-=120;note(s,'구조선 −120');
 }
 s.dice=[1+rand(6),1+rand(6)];s.extra=s.dice[0]===s.dice[1];
 const steps=s.dice[0]+s.dice[1],from=s.pos[i];
 s.fx={kind:'roll',from,steps,i,to:(from+steps)%20};
 if(from+steps>=20){s.cash[i]+=400;note(s,'출발점 통과 +400')}
 land(s,s.fx.to);return true;
}
function ai(s){
 const i=s.cur,cash=s.cash[i];
 if(s.mode==='festival')return {type:'target',i:holdings(s,i).sort((a,b)=>rent(s,b)-rent(s,a))[0]};
 if(s.mode==='fly'){
   const merit=j=>s.owner[j]<0&&cash>price(j)?(combo(s,j,i)?800:400)+j:allied(s,s.owner[j],i)?200:-rent(s,j);
   return {type:'target',i:sites.slice().sort((a,b)=>merit(b)-merit(a))[0]};
 }
 if(s.mode==='offer'){
   const j=s.offer,l=choices(s,j).reverse().find(x=>cash>quote(s,j,x)+180);
   return l==null?{type:'pass'}:{type:'build',i:j,level:l};
 }
 if(s.skip[i])return {type:cash>550?'escape':'roll'};
 const j=holdings(s,i).find(k=>s.level[k]<3&&cash>quote(s,k,3)+650);
 return !s.managed&&j!=null?{type:'build',i:j,level:3}:{type:'roll'};
}
function building(l){
 const h=[6,14,25,31][l],y=36-h;
 return `<svg class="tour-house" viewBox="0 0 44 40" aria-hidden="true">
 <ellipse cx="22" cy="36" rx="21" ry="3" fill="#243041" opacity=".18"/>
 <path d="M6 ${y}h24v${h}H6z" fill="${['#75c894','#ffda97','#8dd8fa','#ffd36d'][l]}"/>
 <path d="M30 ${y}l8 3v${h-3}h-8z" fill="${l===2?'#2772a1':'#b36339'}"/>
 ${l===1?'<path fill="#dd5541" d="M2 23L17 11L34 23Z"/>':''}
 ${l===3?'<path fill="#dd4d46" d="M4 4h29v5H4z"/><rect x="11" width="14" height="12" rx="3" fill="#bd3349"/><text x="18" y="10" text-anchor="middle" font-size="11" fill="white" font-weight="900">H</text>':''}
 ${range(l).map(r=>[9,17,25].map(x=>`<rect x="${x}" y="${27-7*r}" width="4" height="4" rx=".6" fill="#244868"/>`).join('')).join('')}
 ${l?'<path fill="#624334" d="M15 36v-6h7v6"/>':'<path d="M14 32V9h15l-4 5 4 5H14" stroke="#66432d" fill="#ff694b"/>'}</svg>`;
}
const grid=j=>j<6?[1,j+1]:j<=10?[j-4,6]:j<=15?[6,16-j]:[21-j,1];
function die(d){
 const dots=[[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]];
 return `<b class="tour-die" aria-label="${d}">${dots[d-1].map(k=>`<i style="grid-area:${1+Math.floor(k/3)}/${1+k%3}"></i>`).join('')}</b>`;
}
function tile(s,j){
 const owner=s.owner[j],l=s.level[j],tokens=s.ids.map((_,i)=>s.cash[i]&&s.pos[i]===j?
 `<b data-token="${i}" style="background:${colors[i]}">${i+1}</b>`:'').join('');
 return `<div class="tour-cell ${j===s.pos[s.cur]?'current':''} ${specials[j]?'special':''}" data-city="${j}" style="grid-area:${grid(j).join('/')};--band:${owner<0?district[region(j)]:colors[owner]}">
 <strong>${city[j]}</strong>${specials[j]?'<span>'+specials[j]+'</span>':owner<0?'<small>'+price(j)+'</small>':building(l)+'<em>'+ (owner+1)+'</em>'}
 ${j===s.fest?'<i>🎡</i>':''}<div class="tour-pins">${tokens}</div></div>`;
}
function shop(s,j){
 return `<div class="tour-shop">${choices(s,j).map(l=>{
  const due=quote(s,j,l);
  return `<button class="vx-btn" data-act='{"type":"build","i":${j},"level":${l}}' ${s.cash[s.cur]<=due?'disabled':''}>
  ${building(l)}<b>${tier[l]}</b><strong>${due}</strong><small>임대 ${rent(s,j,l,s.cur)}</small></button>`;
 }).join('')}</div>`;
}
function controls(s){
 const i=s.cur;
 if(s.result)return '<p>🏆 자산 결산 완료</p>';
 if(s.mode==='offer'){
   const j=s.offer;
   return `<p>${city[j]} · ${s.owner[j]<0?'땅값 포함, 하나를 골라 매입':'차액만 내고 증축'} ${combo(s,j,i)?' · 구역 ×1.5':''}</p>
    ${shop(s,j)}${btn('이번엔 지나가기','pass')}`;
 }
 if(s.mode!=='ready'){
   const fly=s.mode==='fly';
   return '<p>'+(fly?'✈️ 직항편 도착지 선택':'🎡 축제 개최지 선택 · 임대료 2배')+'</p><div class="tour-select">'+
     (fly?sites:holdings(s,i)).map(j=>btn(city[j]+'<small>'+(s.owner[j]<0?'매입 '+price(j):allied(s,s.owner[j],i)?'우리 도시':'임대 '+rent(s,j))+'</small>','target',j)).join('')+'</div>';
 }
 if(s.skip[i])return btn('한 턴 쉬기','roll',0,false,'primary')+btn('구조선 120 · 지금 출발','escape',0,s.cash[i]<=120);
 const upgrade=holdings(s,i).filter(j=>s.level[j]<3);
 return btn('🎲 주사위 던지기','roll',0,false,'primary')+
 (!s.managed&&upgrade.length?`<details class="tour-dev"><summary>🏗️ 내 도시 개발 · 주사위 던지기 전 1회</summary>${upgrade.map(j=>'<p>'+city[j]+' · '+tier[s.level[j]]+' → 증축</p>'+shop(s,j)).join('')}</details>`:'');
}
function html(s){
 const i=s.cur,j=s.pos[i];
 return `<div class="tour-map">${range(20).map(k=>tile(s,k)).join('')}
 <div class="tour-center">
 <div class="tour-label">HOTEL TOUR　·　${s.turn+1} / ${s.limit}</div>
 <strong style="--player:${colors[i]}">${i+1}번 · ${esc(s.names[i])}</strong>
 <div class="tour-dice">${(s.dice.length?s.dice:[5,3]).map(die).join('')}</div>
 <div class="tour-wealth">현금 <b>${s.cash[i]}</b>　자산 <b>${total(s,i)}</b></div>
 <small>${city[j]} · 도시 ${holdings(s,i).length}곳 · 호텔 ${holdings(s,i).filter(k=>s.level[k]===3).length}채</small>
 <div class="tour-sky">${range(10).map(k=>building([1,2,3,2,1,3,2,3,1,2][k])).join('')}</div>
 </div></div>
 <div class="tour-alert" role="status">${esc(s.news.join(' · ')||'같은 색 구역에 두 도시를 모으면 임대료 1.5배!')}</div>
 <div class="tour-actions">${controls(s)}</div>
 <details class="tour-book"><summary>🏙️ 보유 도시와 임대료 보기</summary>${s.names.map((n,k)=>`<p>${k+1}번 ${esc(n)} · 자산 ${total(s,k)}</p>`+holdings(s,k).map(t=>`<div>${city[t]} ${tier[s.level[t]]} · 임대 ${rent(s,t)} ${combo(s,t,k)?'구역 ×1.5':''} ${s.fest===t?'축제 ×2':''}</div>`).join('')).join('')}</details>`;
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function animate(s,root,mine){
 const f=s.fx,map=root.querySelector('.tour-map'),actions=root.querySelector('.tour-actions');
 if(!map||!f||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const current=()=>map.isConnected;
 const cell=j=>map.querySelector('[data-city="'+j+'"]');
 const status=root.querySelector('.tour-alert'),text=status.textContent;
 const field=root.querySelector('fieldset');
 if(!s.result)field.disabled=true;actions.classList.add('busy');
 if(f.kind==='roll'||f.kind==='fly'){
   const token=map.querySelector('[data-token="'+f.i+'"]');
   if(token)token.style.visibility='hidden';
   const piece=document.createElement('div');piece.className='tour-piece';
   piece.style.background=colors[f.i];piece.textContent=f.kind==='fly'?'✈':f.i+1;map.append(piece);
   const place=j=>{
     const c=cell(j);piece.style.left=(c.offsetLeft+c.offsetWidth/2)+'px';piece.style.top=(c.offsetTop+c.offsetHeight/2)+'px';
   };
   place(f.from);status.textContent=s.names[f.i]+(f.kind==='fly'?' 님 비행 중':' 님이 주사위를 굴립니다');
   if(f.kind==='roll'){
     play('shuffle');
     map.querySelectorAll('.tour-die').forEach((d,k)=>d.animate([{transform:'rotate(0)'},{transform:'translateY(-14px) rotate(210deg) scale(1.2)'},{transform:'rotate(360deg)'}],{duration:590,delay:k*45}));
     await wait(670);
     status.textContent=s.dice.join(' + ')+' = '+f.steps+'칸 이동'+(s.dice[0]===s.dice[1]?' · 더블!':'');
     for(let k=1;k<=f.steps;k++){
       if(!current())return;
       const j=(f.from+k)%20;place(j);play(j===0?'coin':'tap');
       cell(j).animate([{filter:'brightness(1.3)',transform:'scale(1.09)'},{transform:'none'}],200);
       await wait(150);
     }
   }else {await wait(50);piece.style.transitionDuration='760ms';place(f.to);play('shuffle');await wait(780)}
   if(!current())return;
   piece.remove();if(token)token.style.visibility='';
   play(s.payment?'coinrain':specials[f.to]?'special':'ding');
   vibrateFor(s.payment?'coin':'stone');
 }else{
   const house=cell(f.to).querySelector('svg');
   house?.animate([{transform:'translateY(-32px) scale(2)'},{transform:'translateY(2px) scale(.85)'},{transform:'none'}],760);
   play('chip');play(s.level[f.to]===3?'coinrain':'ding',.28);vibrateFor('match');
   await wait(710);
 }
 if(!current())return;
 status.textContent=text;status.animate([{transform:'scale(.92)'},{transform:'none'}],250);
 if(s.payment||f.kind==='build'){
   const pop=document.createElement('div');pop.className='tour-pop';
   pop.textContent=s.payment?'💸 임대료 '+s.payment:city[f.to]+' '+tier[s.level[f.to]]+' '+(s.level[f.to]?'완공!':'매입!');
   map.append(pop);pop.animate([{opacity:0,transform:'translateY(16px)'},{opacity:1,offset:.2},{opacity:1,offset:.78},{opacity:0,transform:'translateY(-28px)'}],1150).onfinish=()=>pop.remove();
 }
 field.disabled=!mine;actions.classList.remove('busy');
}
export default family({
 id:'travel',name:'도시 한 바퀴',emoji:'🏨',minPlayers:2,maxPlayers:6,
 tagline:'호텔을 짓고 축제를 열어 임대료 두 배!',desc:'도시를 사면서 호텔까지 한 번에! 내 차례 시작 전에도 원하는 보유 도시를 개발할 수 있어요.',
 options:[{key:'laps',label:'인당 기본 턴 수',def:12,choices:[8,12,20].map(v=>({v,label:v+'턴'}))},{key:'teams',label:'경기 방식',def:'solo',choices:[{v:'solo',label:'개인전'},{v:'pair',label:'팀전 (4·6명)'}]}],
 rules:['여행 자금 1,600으로 출발! 출발점 통과 +400, 정확히 도착하면 추가 +150. 더블이면 제한 턴 안에서 한 번 더 합니다.',
 '빈 도시에서는 토지·빌라·빌딩·호텔 중 하나를 땅값 포함 가격으로 바로 사세요. 증축은 차액만 지불해요. 현금 1 이상을 남겨야 합니다.',
 '같은 구역 도시 2개부터 해당 구역 임대료 1.5배, 축제 도시 2배! 중첩 가능해요. 공항에서는 출발 보너스 없이 직항으로 이동해요.',
 '무인도는 한 턴 쉬거나 120을 내고 즉시 탈출하세요. 행운 칸에서는 여행비나 보너스가 발생해요.',
 '임대료는 보유 현금 한도에서 냅니다. 현금이 0이 되면 파산하고 땅이 풀려요. 마지막 생존 또는 제한 턴 종료 시 현금과 부동산 합계로 승부합니다. 4·6명 팀전은 A/B 교대, 임대료 면제 및 팀 자산 합산. 여행 자금은 지갑과 별개예요.'],
 init(s,o){
   s.team=o.teams==='pair'&&[4,6].includes(s.ids.length);
   s.limit=s.ids.length*([8,12,20].includes(+o.laps)?+o.laps:12);
   s.turn=0;s.mode='ready';s.offer=null;s.fest=-1;s.news=[];s.dice=[];
   s.cash=s.ids.map(()=>1600);s.pos=s.ids.map(()=>0);s.skip=s.ids.map(()=>false);
   s.owner=Array(20).fill(-1);s.level=Array(20).fill(0);
 },
 stat:(s,i)=>(s.team?'AB'[i%2]+' ':'')+(i+1)+'번 '+(s.cash[i]||'파산'),
 move,ai,html,
 mount(s,root,go,mine){
   root.querySelectorAll('.vx-players span').forEach((el,i)=>el.style.borderBottom='3px solid '+colors[i]);
   animate(s,root,mine);
 }
});
