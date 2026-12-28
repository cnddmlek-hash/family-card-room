import {family,range,rand,btn,say,next,finish} from './family.js';
function reset(s){s.secret=rand(12);s.used=[]}
export default family({
 id:'croc',name:'악어 이빨 뽑기',emoji:'🐊',minPlayers:2,maxPlayers:20,cat:'파티·퀴즈',
 tagline:'조심조심, 어느 이빨이 함정일까?',desc:'이빨 한 개씩 누르며 마지막까지 살아남으세요.',
 rules:['열두 이빨 가운데 하나가 함정이에요. 한 사람씩 돌아가며 눌러요.','물리면 탈락! 남은 사람끼리 새 이빨로 시작합니다. 마지막 한 사람이 우승해요.'],
 init(s){s.out=[];reset(s)},stat:(s,i)=>s.out.includes(i)?'탈락':'♥',
 ai:s=>({type:'tooth',i:range(12).filter(i=>!s.used.includes(i))[rand(12-s.used.length)]}),
 move(s,{type,i}){
  if(type!=='tooth'||!(i>=0&&i<12)||s.used.includes(i))return false;
  s.bite=i===s.secret;
  if(s.bite){s.out.push(s.cur);say(s,'💥 '+s.names[s.cur]+' 탈락 · '+(i+1)+'번');reset(s)}
  else {s.used.push(i);say(s,s.names[s.cur]+' · '+(i+1)+'번 안전!')}
  do next(s);while(s.out.includes(s.cur));
  if(s.out.length===s.ids.length-1)finish(s,s.ids.map((_,j)=>j===s.cur?s.ids.length:s.out.indexOf(j)+1),
   [s.names[s.cur]+' 생존!',...s.out.map((j,k)=>(k+1)+'번째 탈락 · '+s.names[j])]);
  return true;
 },
 html:s=>`<div class="vx-snout ${s.bite?'bite':''}"><div>👀</div><div class="vx-jaw">${range(12).map(i=>btn(s.used.includes(i)?'·':i+1,'tooth',i,s.used.includes(i))).join('')}</div></div>
 <p>${s.bite?'💥 '+(s.result?'마지막 한 명이 남았어요!':'새 함정이 생겼어요!'):'이빨 하나를 눌러 주세요'} · 생존 ${s.ids.length-s.out.length}명</p>`,
 mount(s,root){if(s.bite){root.querySelector('.vx-jaw').animate([{transform:'scaleY(1)'},{transform:'scaleY(.04)'},{transform:'scaleY(1)'}],550)}}
});
