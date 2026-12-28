import {family,range,rand,btn,say,next,finish} from './family.js';
import {play,speak} from '../audio.js';

const horses=['불꽃','도토리','바람','별빛','번개','구름'];
const colors=['#bb343f','#945411','#137257','#435cbd','#863bc0','#156382'];
const style=['선행','선입','중반 승부','꾸준형','추입','막판 질주'];
// Each horse has an equal chance of drawing each form tier over time.
const form=['최상','아주 좋음','좋음','보통','저조','부진'];
let previousCard;
function drawCard(){
  const slots=range(6);
  for(let i=5;i>0;i--){const j=rand(i+1);[slots[i],slots[j]]=[slots[j],slots[i]]}
  if(previousCard){
    // Repair fixed points without an unbounded retry loop.
    for(let i=0;i<6;i++)if(slots[i]===previousCard[i]){
      const other=(i+1+rand(5))%6;
      [slots[i],slots[other]]=[slots[other],slots[i]];
    }
  }
  previousCard=slots.slice();
  const a=rand(3)-1,b=rand(3)-1,c=rand(3)-1;
  const chances=[30+a,23+b,18+c,13-c,10-b,6-a];
  const weights=slots.map(slot=>chances[slot]);
  return {weights,condition:slots.map(slot=>form[slot]),odds:weights.map(w=>Math.round(970/w)/10)};
}
const countdown=3000, duration=19000, photo=2200;
const stakes=s=>[0,100,500,1000].filter(x=>x<=s.funds[s.cur]);
const profit=(s,i,amount)=>Math.round(amount*s.odds[i])-amount;
const rank=d=>range(6).sort((a,b)=>d[b]-d[a]);
function paths(weights){
  // 방장이 한 번만 추첨한다. 선택한 말과 금액은 확률에 영향을 주지 않는다.
  let ticket=rand(100);
  const winner=weights.findIndex(w=>(ticket-=w)<0);
  const lanes=horses.map((_,i)=>{
    const start=5-i*2;
    return [0,16+start+rand(7),34+start+rand(10),55+(i===2?5:0)+rand(12),
      70+rand(10),82+rand(10),93+Math.random()*6.8];
  });
  lanes[winner][6]=100;
  // 일부 경주는 선두가 지키고 나머지는 결승 직전에 추월한다.
  if(rand(4)){
    const rival=(winner+1+rand(5))%6;
    lanes[rival][5]=92;
    lanes[rival][6]=98+Math.random()*1.9;
    lanes[winner][5]=88+rand(4);
  }else lanes[winner][5]=92;
  return lanes;
}
function commentary(s,t,first,second,pass){
  const a=horses[first],b=horses[second];
  if(t<0)return '출발 준비!  '+Math.ceil(-t/1000);
  if(t>=duration)return '🏁 '+a+' 우승!  '+s.odds[first]+'배';
  if(pass)return '🔥 '+a+', 막판 역전! 선두로 나섭니다!';
  if(t>15833)return a+' 선두! '+b+' 끝까지 따라붙습니다!';
  if(t>=13000)return '마지막 직선! '+a+' 뒤로 '+b+' 추격!';
  if(t>=9700)return a+' 앞서고, '+b+' 기회를 노립니다!';
  if(t>=6400)return '중반 선두는 '+a+'! 2위는 '+b+'!';
  if(t>=3100)return a+' 먼저 치고 나갑니다!';
  return '출발했습니다! 여섯 마리 모두 힘차게 달립니다!';
}
export default family({
 id:'race',name:'가족 경마',emoji:'🏇',cat:'파티·퀴즈',betting:true,minPlayers:1,maxPlayers:20,
 tagline:'결승선 앞 마지막 추월을 지켜보세요',desc:'말마다 다른 배당과 실시간 경주 해설. 무료로도 응원할 수 있어요.',
 rules:['같은 말도 선택할 수 있어요. 무료 또는 가상 코인 100 / 500 / 1,000 중 선택해요.',
 '배당은 원금을 포함해요. 100코인에 3배 적중 시 순이익 200코인, 실패 시 100코인 차감. 무료는 변동이 없어요.',
 '매판 컨디션에 따라 승률과 배당이 달라집니다. 승률이 높을수록 배당은 낮아요. 주행 스타일은 그대로예요.',
 '모두 선택하면 자동 출발해요. 기기에서 한국어 음성을 지원하면 소리를 켜고 해설을 들을 수 있어요.'],
 init(s,o){Object.assign(s,drawCard());s.picks=s.ids.map(()=>null);s.funds=s.ids.map(id=>Math.max(0,o.balances?.[id]??0));s.bet=0},
 stat:(v,i)=>v.picks[i]?horses[v.picks[i].h]+' '+(v.picks[i].amount||'무료'):'선택 중',
 ai:s=>s.phase==='reveal'?{type:'resolve'}:{type:'pick',i:rand(6)},
 move(s,{type,i}){
   if(s.phase==='reveal'){
     if(type!=='resolve')return false;
     s.order=rank(s.paths.map(p=>p[6]));
     const hit=s.picks.map(p=>p.h===s.order[0]);
     const delta=s.picks.map((p,j)=>hit[j]?profit(s,p.h,p.amount):-p.amount);
     finish(s,hit.map(Number),s.order.map((j,k)=>(k+1)+'위 '+horses[j]+' · '+s.odds[j]+'배'),delta,range(hit.length).filter(j=>hit[j]));
     return true;
   }
   if(type==='stake'&&stakes(s).includes(i)){s.bet=i;return true}
   if(type!=='pick'||!(i>=0&&i<6)||s.picks[s.cur])return false;
   s.picks[s.cur]={h:i,amount:s.bet};say(s,s.names[s.cur]+' · '+horses[i]+' '+s.bet+'코인');
   if(s.picks.includes(null)){s.bet=0;next(s)}
   else{
     s.paths=paths(s.weights);s.phase='reveal';s.reveal={pid:s.ids[s.cur]};
     s.startAt=Date.now();s.revealMs=countdown+duration+photo;
   }
   return true;
 },
 html(s){
   if(s.paths)return '<div class="race-live"><div class="race-meter"></div><div class="vx-track">'+horses.map((n,i)=>
     '<div style="--silk:'+colors[i]+'"><b>'+(i+1)+' '+n+'</b><span><i>🏇</i></span></div>').join('')+
     '</div><div class="race-call" aria-live="polite"></div><div class="vx-ranking"></div></div>';
   return '<div class="form-title">이번 경주 컨디션 · 매판 변경</div><div class="vx-stakes">'+stakes(s).map(x=>btn(x||'무료','stake',x,false,s.bet===x?'chosen':'')).join('')+
   '</div><p>말을 누르면 '+(s.bet?s.bet+'코인으로':'무료로')+' 확정돼요</p><div class="vx-grid">'+horses.map((n,i)=>
   btn('<strong style="color:'+colors[i]+'">'+(i+1)+' '+n+'</strong><b>'+s.odds[i]+'배</b><small>'+style[i]+' · '+s.condition[i]+'</small><small class="form-chance" style="--form:'+colors[i]+';--pct:'+s.weights[i]*3+'%">승률 '+s.weights[i]+'%</small>'+
   (s.bet?'<small>적중 시 +'+profit(s,i,s.bet).toLocaleString()+'</small>':''),'pick',i)).join('')+
   '</div><p>원금 포함 배당 · 실패 시 '+s.bet+'코인 차감</p>';
 },
 mount(s,root){
   if(!s.paths)return;
   root.querySelector('.turn-line').textContent=s.order?'🏁 최종 순위':'🏇 가족 경마 · 1,200 m';
   const track=root.querySelector('.vx-track'), runners=track.querySelectorAll('i');
   const board=root.querySelector('.vx-ranking'),call=root.querySelector('.race-call'),meter=root.querySelector('.race-meter');
   let prior=-1,lastBeat=-1,lastCue=-1,passUntil=0,spoken='';
   function frame(){
     if(!track.isConnected)return;
     const t=s.order?duration:Math.max(-countdown,Math.min(duration,Date.now()-s.startAt-countdown));
     const x=Math.max(0,t/duration*6),k=Math.min(5,Math.floor(x));
     const d=s.paths.map(p=>p[k]+(p[k+1]-p[k])*(x-k));
     const order=rank(d),[first,second]=order;
     if(t>duration*5/6&&prior>=0&&prior!==first&&t<duration){
       passUntil=t+1900;play('ding');
     }
     prior=first;
     const pass=t<passUntil&&t<duration;
     runners.forEach((el,j)=>{
       el.style.left=d[j]+'%';
       el.parentNode.parentNode.classList.toggle('leader',t>0&&j===first);
     });
     track.classList.toggle('chase',pass);
     track.classList.toggle('running',t>=0&&t<duration);
     meter.textContent=t<0?'출발선':t===duration?'FINISH':(x>=5?'최종 직선  ·  ':'남은 거리  ·  ')+Math.ceil(1200-12*d[first])+' m';
     board.textContent=t<0?'잠시 후 출발합니다':order.slice(0,3).map((j,i)=>(i+1)+'위 '+horses[j]).join('　');
     if(t>=0&&t<duration&&t-lastBeat>(x>4?300:440)){play('hoof');lastBeat=t}
     const cue=commentary(s,t,first,second,pass);
     const segment=[0,3100,6400,9700,13000,15834,duration].filter(ms=>t>=ms).length;
     if(t<0||pass||segment!==lastCue){
       if(call.textContent!==cue){
         call.textContent=cue;
         if(!s.order&&t>=0){
           if(t===duration)play('win');
           if(cue!==spoken)speak(cue.replace(/[🏁🔥]/gu,''),{rate:1.08});
           spoken=cue;lastCue=segment;
         }else if(t<0)play('pop');
       }
     }
     if(t<duration)requestAnimationFrame(frame);
   }
   frame();
 }
});
