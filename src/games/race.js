import {family,range,rand,btn,say,next,finish} from './family.js';
const horses=['불꽃','도토리','바람','별빛','번개','구름'];
const colors=['#cc4345','#b06713','#197d67','#435cbd','#863bc0','#217699'];
function stakes(s){return [0,100,500,1000].filter(x=>x<=s.funds[s.cur])}
export default family({
 id:'race',name:'가족 경마',emoji:'🏇',cat:'파티·퀴즈',betting:true,minPlayers:1,maxPlayers:20,
 tagline:'여섯 마리의 짜릿한 역전 승부',desc:'한 마리를 고르고 결승선까지 응원해요. 무료 예측도 가능해요.',
 rules:['각자 순서대로 한 마리를 골라요. 같은 말을 골라도 돼요. 가상 코인 0 / 100 / 500 / 1,000 중 선택합니다.',
 '1위 적중 시 건 금액의 5배가 순이익, 빗나가면 건 금액만 잃어요. 무료 참여는 잔액 변동이 없어요.','마지막 선택 뒤 자동 출발합니다. 결승선에서 순위와 정산 내역을 확인하세요.'],
 init(s,o){s.picks=s.ids.map(()=>null);s.funds=s.ids.map(id=>Math.max(0,o.balances?.[id]??0));s.bet=0},
 stat:(v,i)=>v.picks[i]?horses[v.picks[i].h]+' '+v.picks[i].amount:'선택 중',
 ai:s=>({type:'pick',i:rand(6)}),
 move(s,{type,i}){
   if(s.order)return false;
   function settle(){
     const hit=s.picks.map(p=>p.h===s.order[0]),delta=s.picks.map((p,j)=>p.amount*(hit[j]?5:-1));
     finish(s,hit.map(Number),s.order.map((j,k)=>(k+1)+'위 '+horses[j]),delta,range(hit.length).filter(j=>hit[j]));
     return true;
   }
   if(type==='stake'&&stakes(s).includes(i)){s.bet=i;return true}
   if(type!=='pick'||!(i>=0&&i<6)||s.picks[s.cur])return false;
   s.picks[s.cur]={h:i,amount:s.bet};say(s,s.names[s.cur]+' · '+horses[i]+' '+s.bet+'코인');
   if(s.picks.includes(null)){s.bet=0;next(s)}
   else{
     s.paths=horses.map(()=>{let d=0;return [0,...range(16).map(()=>d+=4+Math.random()*7)]});
     s.order=range(6).sort((a,b)=>s.paths[b][16]-s.paths[a][16]);
     return settle();
   }
   return true;
 },
 html(s,mine){
   return `<div class="vx-track">${horses.map((name,i)=>`<div style="--silk:${colors[i]}"><b>${i+1} ${name}</b><span><i>🏇</i></span></div>`).join('')}</div>
   ${s.order?'<div class="vx-ranking"></div>':
   '<p>적중 시 순이익 5배 · 실패 시 선택 금액 차감</p><div class="vx-stakes">'+stakes(s).map(x=>btn(x||'무료','stake',x,false,s.bet===x?'chosen':'')).join('')+'</div><p>아래 말을 누르면 '+s.bet+'코인으로 확정됩니다</p><div class="vx-grid">'+horses.map((n,i)=>btn((i+1)+' · '+n,'pick',i)).join('')+'</div>'}`;
 },
 mount(s,root,go,mine){
   if(!s.order)return;
   const runners=root.querySelectorAll('.vx-track i'),max=s.paths[s.order[0]][16];
   const rank=root.querySelector('.vx-ranking'),start=performance.now();
   function frame(now){
     if(!rank.isConnected)return;
     const t=Math.max(0,Math.min(16,(now-start)/300)),k=Math.min(15,Math.floor(t));
     const distances=s.paths.map(p=>p[k]+(p[k+1]-p[k])*(t-k));
     runners.forEach((el,j)=>el.style.left=100*distances[j]/max+'%');
     rank.textContent=(t===16?'🏁 ':'🚩 ')+range(6).sort((a,b)=>distances[b]-distances[a]).map((j,k)=>(k+1)+'위 '+horses[j]).join(' · ');
     if(t<16)requestAnimationFrame(frame);
   }
   requestAnimationFrame(frame);
 }
});
