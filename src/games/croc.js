// 방장이 선택을 접수한 뒤 기존 reveal 타이머로 판정한다. 함정 번호는 공개 뷰에 포함되지 않는다.
import {family,range,rand,btn,say,next,finish,esc} from './family.js';
import {play,vibrateFor} from '../audio.js';

function reset(s){
  s.count = Math.max(6,12-2*s.out.length);
  s.secret = rand(s.count);
  s.used = [];
}
function move(s,{type,i}){
  if(s.phase==='reveal'){
    if(type!=='resolve')return false;
    const tooth=s.reveal.tooth;
    s.last={name:s.names[s.cur],tooth};
    s.bite=tooth===s.secret;
    s.phase='play';s.reveal=null;
    if(s.bite){
      s.out.push(s.cur);
      say(s,'💥 '+s.last.name+' 탈락 · '+(tooth+1)+'번');
      reset(s);
    }else{
      s.used.push(tooth);
      say(s,s.last.name+' · '+(tooth+1)+'번 안전!');
    }
    do next(s);while(s.out.includes(s.cur));
    if(s.out.length===s.ids.length-1){
      finish(s,s.ids.map((_,j)=>j===s.cur?s.ids.length:s.out.indexOf(j)+1),
        [s.names[s.cur]+' 생존!',...s.out.map((j,k)=>(k+1)+'번째 탈락 · '+s.names[j])]);
    }
    return true;
  }
  if(type!=='tooth'||!(i>=0&&i<s.count)||s.used.includes(i))return false;
  // 연출은 정답과 무관하게 정해지므로 대기 시간이나 눈동자가 힌트가 되지 않는다.
  const left=s.count-s.used.length;
  const feint=rand(4)===0;
  s.revealMs=950+rand(550)+(left<=4?410:0)+(feint?450:0);
  s.reveal={pid:s.ids[s.cur],tooth:i,feint};
  s.phase='reveal';s.bite=false;
  return true;
}
function html(s){
  const left=s.count-s.used.length,live=s.ids.length-s.out.length;
  const pending=s.reveal;
  const heat=left<=3?'hot':left<=6?'warm':'cool';
  const text=pending?(pending.tooth+1)+'번… 숨을 죽이세요':
    s.bite?'💥 와작! '+esc(s.last.name)+' 탈락':s.last?'휴! '+esc(s.last.name)+' 생존':'이빨 하나를 골라 보세요';
  const teeth=range(s.count).map(i=>{
    const used=s.used.includes(i);
    return btn(used?'✓':i+1,'tooth',i,used||!!pending,pending?.tooth===i?'pressed':used?'gone':'');
  }).join('');
  return `<div class="swamp ${heat} ${pending?'waiting':''} ${s.bite?'bitten':''}" style="--cols:${s.count/2};--look:${pending?((pending.tooth%(s.count/2))/(s.count/2-1)-.5)*19:0}px">
    <div class="swamp-head"><span>${s.result?'경기 종료':live===2?'최후의 두 사람':(s.out.length+1)+' 라운드'}</span><b>생존 ${live} / ${s.ids.length}</b></div>
    <div class="swamp-face">
      <div class="swamp-eyes"><i></i><i></i></div>
      <div class="swamp-nose"></div>
      <div class="vx-jaw teeth-${s.count}">${teeth}</div>
    </div>
    <div class="swamp-message" role="status">${text}</div>
    ${s.result?'<b>🏆 '+esc(s.names[s.cur])+' 최후의 생존자</b>':
    `<div class="swamp-risk"><span>남은 이빨 ${left}개</span><b>물릴 확률 ${Math.round(100/left)}%</b></div>
    <div class="swamp-bar"><i style="width:${100/left}%"></i></div>`}
  </div>`;
}
function mount(s,root){
  const box=root.querySelector('.swamp'),jaw=box.querySelector('.vx-jaw');
  const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const field=root.querySelector('fieldset');
  if(s.reveal){
    const left=s.count-s.used.length;
    const start=performance.now();
    function pulse(){
      if(!box.isConnected)return;
      const elapsed=performance.now()-start;
      if(elapsed>s.revealMs-125)return;
      play('pulse');vibrateFor('flip');
      if(motion)box.querySelector('.swamp-message').animate([{transform:'scale(1.06)'},{transform:'none'}],190);
      setTimeout(pulse,Math.max(270,490-140*elapsed/s.revealMs-(left<=4?80:0)));
    }
    pulse();
    if(s.reveal.feint)setTimeout(()=>{
      if(!box.isConnected)return;
      play('flip');
      if(motion)jaw.animate([{transform:'scaleY(1)'},{transform:'scaleY(.64)'},{transform:'scaleY(1)'}],255);
    },610);
  }else if(s.bite){
    field.disabled=true;
    if(motion){
      jaw.animate([{transform:'scaleY(1)'},{transform:'scaleY(.025)',offset:.16},{transform:'scaleY(.035)',offset:.48},{transform:'scaleY(1)'}],760);
      box.animate([0,-5,5,-4,4,0].map(x=>({transform:'translateX('+x+'px)'})),{duration:260,delay:100});
    }
    setTimeout(()=>{if(box.isConnected){play('snap');vibrateFor('attack')}},100);
    setTimeout(()=>{if(box.isConnected&&s.me&&s.me===s.actorId)field.disabled=false},790);
  }else if(s.last){play('pop');vibrateFor('pop')}
}
export default family({
  id:'croc',name:'악어 이빨 뽑기',emoji:'🐊',minPlayers:2,maxPlayers:20,cat:'파티·퀴즈',
  tagline:'두근두근… 방금 입이 움직였어!',desc:'한 번에 하나씩! 심장 소리가 멎을 때까지 방심하지 마세요.',
  rules:['처음에는 이빨 12개 중 하나가 함정이에요. 누르면 잠시 뒤 안전 또는 탈락 결과가 공개돼요.',
    '악어가 입을 살짝 닫고 다시 열기도 해요. 실제 결과는 끝까지 비밀이에요.',
    '한 명이 탈락할 때마다 함정을 다시 뽑고 이빨이 2개씩 줄어요. 최소 6개로 시작합니다. 마지막 한 명이 우승해요.'],
  init(s){s.out=[];reset(s)},stat:(s,i)=>s.out.includes(i)?'탈락':'♥',
  ai:s=>s.reveal?{type:'resolve'}:{type:'tooth',i:range(s.count).filter(i=>!s.used.includes(i))[rand(s.count-s.used.length)]},
  move,html,mount
});
