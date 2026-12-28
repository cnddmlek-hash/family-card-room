// 같은 크기, 같은 질량의 원판. 좌표와 최초 속도만 전송하고 재생 프레임은 각 기기에서 복원.
import {family,range,rand,btn,say,finish,next} from './family.js';
const W=320,dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const pockets=[0,200,400].flatMap(y=>[0,W].map(x=>({x,y})));
const colors=['#157b72','#cd4938','#6051b4','#b37810'];
const balls=['#fff','#e5ab19','#225cb0','#d83749','#7647ab','#e96818','#278357','#7d2323','#222','#cf8c00'];
function run(input,shot,pool,record=false){
 const h=pool?400:320,r=pool?10:14;
 const pieces=input.map(p=>({...p,vx:0,vy:0}));
 const frames=[],gone=[];
 const q=pieces.find(p=>p.id===shot.id);
 q.vx=shot.x;q.vy=shot.y;
 for(let step=0;step<650;step++){
   if(record&&step%5===0)frames.push(pieces.filter(p=>!p.out).map(({x,y,id,owner})=>({x,y,id,owner})));
   let moving=false;
   for(const p of pieces){
     if(p.out)continue;
     p.x+=p.vx;p.y+=p.vy;
     if(pool?pockets.some(k=>dist(p,k)<18):p.x<0||p.x>W||p.y<0||p.y>h){
       p.out=true;gone.push(p.id);continue;
     }
     if(pool)for(const [a,b,max] of [['x','vx',W],['y','vy',h]]){
       if(p[a]<r||p[a]>max-r){p[a]=Math.max(r,Math.min(max-r,p[a]));p[b]*=-.86}
     }
     p.vx*=.989;p.vy*=.989;
     if(Math.hypot(p.vx,p.vy)>.045)moving=true;else p.vx=p.vy=0;
   }
   for(let i=0;i<pieces.length;i++)for(let j=i+1;j<pieces.length;j++){
     const a=pieces[i],b=pieces[j];if(a.out||b.out)continue;
     const d=dist(a,b);if(d>=2*r||!d)continue;
     const x=(b.x-a.x)/d,y=(b.y-a.y)/d,gap=r-d/2;
     a.x-=gap*x;a.y-=gap*y;b.x+=gap*x;b.y+=gap*y;
     const impulse=.97*((a.vx-b.vx)*x+(a.vy-b.vy)*y);
     if(impulse>0){a.vx-=impulse*x;a.vy-=impulse*y;b.vx+=impulse*x;b.vy+=impulse*y}
   }
   if(!moving)break;
 }
 const live=pieces.filter(p=>!p.out).map(({x,y,id,owner})=>({id,x,y,owner}));
 if(pool&&gone.includes(0)){
   for(let j=0;j<12;j++){
     const p={id:0,x:160+(j%4)*23,y:310+Math.floor(j/4)*23,owner:-1};
     if(live.every(q=>dist(p,q)>21)){live.push(p);break}
   }
 }
 return {live,frames,gone};
}
function paint(c,pieces,pool,line){
 c.clearRect(0,0,W,400);
 c.save();
 c.strokeStyle=pool?'#ecffec40':'#76461970';c.lineWidth=1.2;
 c.beginPath();c.moveTo(0,pool?310:160);c.lineTo(W,pool?310:160);c.stroke();
 c.beginPath();c.arc(160,pool?310:160,pool?43:49,0,pool?Math.PI:2*Math.PI);c.stroke();
 if(!pool)c.strokeRect(9,9,302,302);
 c.restore();
 if(pool)for(const p of pockets){
  c.fillStyle='#102126';c.beginPath();c.arc(p.x,p.y,18,0,7);c.fill();
 }
 for(const p of pieces){
  const r=pool?10:14;
  c.fillStyle='rgba(0,0,0,.3)';c.beginPath();c.arc(p.x+1,p.y+3,r,0,7);c.fill();
  const base=pool?balls[p.id]:colors[p.owner];
  const shade=c.createRadialGradient(p.x-r*.35,p.y-r*.45,0,p.x,p.y,r);
  shade.addColorStop(0,'#ffffff');shade.addColorStop(.38,base);shade.addColorStop(.75,base);shade.addColorStop(1,pool?'#151c2d':'#49392f');
  c.fillStyle=shade;c.beginPath();c.arc(p.x,p.y,r,0,7);c.fill();
  c.strokeStyle='#ffffffaa';c.lineWidth=1.3;c.stroke();
  if(!pool||p.id){
   c.fillStyle='#fff';c.beginPath();c.arc(p.x,p.y,pool?6:8,0,7);c.fill();
   c.fillStyle='#162431';c.font='bold 10px sans-serif';c.textAlign='center';c.fillText(pool?p.id:p.owner+1,p.x,p.y+3.5);
  }
 }
 if(line){
   c.beginPath();c.moveTo(line.p.x,line.p.y);c.lineTo(line.p.x+line.x*23,line.p.y+line.y*23);
   c.strokeStyle=pool?'#fff':'#402614';c.lineWidth=2;c.setLineDash([5,4]);c.stroke();c.setLineDash([]);
 }
}
export function table(pool){
 const h=pool?400:320;
 return family({
  id:pool?'pool':'flick',name:pool?'포켓볼':'알까기',emoji:pool?'🎱':'🥌',minPlayers:2,maxPlayers:4,
  tagline:pool?'쿠션을 이용해 아홉 공을 쏙!':'당겨서 톡! 상대 돌을 밀어내요',
  desc:pool?'가족용 9공 점수전. 흰 공을 당겼다 놓으세요.':'내 번호의 돌을 당겨 상대를 판 밖으로 밀어내세요.',
  rules:['보내고 싶은 방향의 반대로 당겨 놓으세요. 길게 당길수록 강해져요. 가볍게 누르면 취소합니다.',
    pool?'색공은 번호와 무관하게 개당 1점. 넣으면 한 번 더! 흰 공이 빠지면 그 샷은 득점 없이 차례가 넘어갑니다.':'자기 돌도 떨어질 수 있어요. 돌을 잃은 사람은 탈락하고, 마지막까지 남은 사람이 우승합니다.',
    pool?'색공 소진 또는 60샷 후 최고 점수로 승부합니다.':'60수에 도달하면 남은 돌 수로 승부합니다. 동점은 공동 우승입니다.'],
  init(s){
   s.points=s.ids.map(()=>0);s.pieces=[];
   function put(x,y,owner=-1){s.pieces.push({x,y,id:s.pieces.length,owner})}
   if(pool){
    put(160,310);[1,2,3,2,1].forEach((n,j)=>range(n).forEach(k=>put(160+(k-(n-1)/2)*21,152-j*18.3)));
   }else s.ids.forEach((_,i)=>range(4).forEach(j=>{
     const pos=85+j*50;
     put(i<2?pos:i===2?34:286,i>=2?pos:i===0?286:34,i);
   }));
  },
  stat:(s,i)=>pool?s.points[i]+'점':(i+1)+'번 · '+s.pieces.filter(p=>p.owner===i).length+'알',
  move(s,a){
   const p=s.pieces.find(q=>q.id===a.id);
   if(a.type!=='shot'||!p||(pool?p.id!==0:p.owner!==s.cur)||![a.x,a.y].every(Number.isFinite))return false;
   const power=Math.hypot(a.x,a.y);if(power<.25||power>10.001)return false;
   const shot={id:p.id,x:a.x,y:a.y};s.replay={start:s.pieces,shot};
   const {live,gone}=run(s.pieces,shot,pool);s.pieces=live;
   const scratch=gone.includes(0),gain=pool&&!scratch?gone.length:0;
   s.points[s.cur]+=gain;
   say(s,s.names[s.cur]+' · '+(pool?(scratch?'흰 공 빠짐':gain+'점'):gone.length+'알 이탈'));
   const scores=pool?s.points:s.ids.map((_,i)=>live.filter(q=>q.owner===i).length);
   if(s.seq>=59||(pool?live.length<=1:scores.filter(Boolean).length<=1)){
     finish(s,scores,s.names.map((n,i)=>n+' · '+scores[i]+(pool?'점':'알')),null,!pool&&!live.length?[]:null);
   }else if(!gain){do next(s);while(!pool&&!scores[s.cur])}
   return true;
  },
  ai(s){
   const mine=s.pieces.filter(p=>pool?!p.id:p.owner===s.cur);
   const targets=s.pieces.filter(p=>!mine.includes(p));
   let best=-Infinity,shot;
   for(const p of mine)for(const q of targets){
     let x=q.x,y=q.y,score=-dist(p,q);
     if(pool){
       for(const k of pockets){
         const d=dist(q,k)||1,dx=q.x+20*(q.x-k.x)/d,dy=q.y+20*(q.y-k.y)/d;
         const align=((dx-p.x)*(k.x-q.x)+(dy-p.y)*(k.y-q.y))/(d*(Math.hypot(dx-p.x,dy-p.y)||1));
         const merit=align*450-d-dist(p,q)*.6;
         if(merit>score){score=merit;x=dx;y=dy}
       }
     }
     if(score>best){
       best=score;const angle=Math.atan2(y-p.y,x-p.x)+(Math.random()-.5)*(pool?.025:.12),power=pool?8.7:7.6;
       shot={type:'shot',id:p.id,x:power*Math.cos(angle),y:power*Math.sin(angle)};
     }
   }
   return shot;
  },
  html:s=>`<canvas class="vx-table" width="640" height="${2*h}" aria-label="${pool?'흰 공':'내 돌'}을 반대로 당겨 발사"></canvas>
    <p class="vx-power"></p><progress value="0" max="100"></progress><small>${s.seq} / 60</small>`,
  mount(s,root,go,mine){
   const el=root.querySelector('canvas'),c=el.getContext('2d'),msg=root.querySelector('.vx-power'),bar=root.querySelector('progress');
   c.scale(2,2);
   const frames=s.replay?run(s.replay.start,s.replay.shot,pool,true).frames:[];
   let ready=false,start=null,line=null;
   const t=performance.now();
   function draw(now){
     if(!el.isConnected)return;
     const f=frames[Math.floor((now-t)/17)];
     paint(c,f||s.pieces,pool);
     if(f){msg.textContent='이전 샷 재생 중…';requestAnimationFrame(draw)}
     else{ready=true;msg.textContent=mine?(pool?'흰 공':(s.cur+1)+'번 돌')+'을 반대로 당겼다 놓으세요':'경기 관람 중'}
   }
   requestAnimationFrame(draw);
   function xy(e){const r=el.getBoundingClientRect();return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*h/r.height}}
   el.onpointerdown=e=>{
    if(!ready||!mine||!e.isPrimary)return;
    const a=xy(e),p=s.pieces.filter(p=>pool?p.id===0:p.owner===s.cur).sort((p,q)=>dist(a,p)-dist(a,q))[0];
    if(p&&dist(a,p)<28){start={p,a};el.setPointerCapture(e.pointerId)}
   };
   el.onpointermove=e=>{
    if(!start||!e.isPrimary)return;
    const {p,a}=start,b=xy(e),d=dist(a,b),limit=pool?82:Math.max(28,Math.min(74,a.x+4,W-a.x+4)),scale=10/Math.max(limit,d);
    line=d<5?null:{p,x:(a.x-b.x)*scale,y:(a.y-b.y)*scale};
    bar.value=Math.min(100,d*100/limit);paint(c,s.pieces,pool,line);
   };
   el.onpointercancel=()=>{start=line=null;bar.value=0;paint(c,s.pieces,pool)};
   el.onpointerup=e=>{
    if(!start||!e.isPrimary)return;
    el.onpointermove(e);
    if(line){ready=false;go({type:'shot',id:line.p.id,x:line.x,y:line.y})}
    start=line=null;
   };
  }
 });
}
