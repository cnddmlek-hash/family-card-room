import {family,range,rand,btn,say,next,finish,esc} from './family.js';
const labels=['1의 합','2의 합','3의 합','4의 합','5의 합','6의 합','초이스','포카드','풀하우스','작은 연속','큰 연속','요트'];
export function points(d){
  const c=range(6).map(i=>d.filter(x=>x===i+1).length),sum=d.reduce((a,b)=>a+b,0);
  const seq=c.map(n=>+!!n).join('');
  return [...c.map((n,i)=>n*(i+1)),sum,Math.max(...c)>=4?sum:0,
    c.includes(3)&&c.includes(2)?sum:0,seq.includes('1111')?15:0,seq.includes('11111')?30:0,c.includes(5)?50:0];
}
const upper=r=>r.slice(0,6).reduce((x,y)=>x+(y||0),0);
const score=r=>r.reduce((x,y)=>x+(y||0),0)+(upper(r)>=63?35:0);
function reset(s){s.dice=[];s.held=range(5).map(()=>false);s.rolls=0}
export default family({
 id:'yacht',name:'주사위 요트',emoji:'🎲',minPlayers:1,maxPlayers:6,tagline:'다섯 개를 굴려 최고의 조합!',
 desc:'주사위를 골라 남기고 12칸의 점수표를 채워요.',
 rules:['한 차례에 최대 세 번 굴려요. 남길 주사위를 눌러 고정하고, 점수 칸 하나를 선택하세요.','1~6의 합이 63점 이상이면 35점 추가. 초이스는 전체 합, 포카드는 같은 수 4개 이상, 풀하우스는 3+2일 때 전체 합입니다.','연속 4개는 15점, 5개는 30점. 다섯 개가 같으면 요트 50점! 모든 칸을 채우면 총점으로 승부해요.'],
 init(s){reset(s);s.rows=s.ids.map(()=>Array(12).fill(null))},
 stat:(s,i)=>score(s.rows[i])+'점',
 move(s,{type,i}){
   const r=s.rows[s.cur];
   if(type==='roll'&&s.rolls<3){
     s.dice=range(5).map(j=>s.held[j]?s.dice[j]:1+rand(6));s.rolls++;return true;
   }
   if(!s.rolls)return false;
   if(type==='hold'&&s.rolls<3&&i>=0&&i<5){s.held[i]=!s.held[i];return true}
   if(type!=='mark'||r[i]!==null)return false;
   r[i]=points(s.dice)[i];say(s,s.names[s.cur]+' · '+labels[i]+' '+r[i]+'점');
   next(s);reset(s);if(!s.rows[s.cur].includes(null))finish(s,s.rows.map(score));return true;
 },
 ai(s){
   if(!s.rolls)return {type:'roll'};
   const pts=points(s.dice),r=s.rows[s.cur];
   if(s.rolls<3&&!(pts[11]&&r[11]==null)&&!(pts[10]&&r[10]==null)){
     const target=range(6).sort((a,b)=>pts[b]/(b+1)-pts[a]/(a+1)||b-a)[0]+1;
     const i=s.dice.findIndex((d,j)=>d===target&&!s.held[j]);
     return i<0?{type:'roll'}:{type:'hold',i};
   }
   return {type:'mark',i:range(12).filter(i=>r[i]===null).sort((a,b)=>pts[b]-pts[a]||b-a)[0]};
 },
 html(s){
   const r=s.rows[s.cur],pts=points(s.dice);
   return `<div class="vx-dice">${range(5).map(j=>btn((s.dice[j]?'⚀⚁⚂⚃⚄⚅'[s.dice[j]-1]:'·')+(s.held[j]?'<small>고정</small>':''),'hold',j,!s.rolls||s.rolls===3,s.held[j]?'chosen':'')).join('')}</div>
    ${btn('🎲 굴리기 · '+(3-s.rolls)+'회 남음','roll',0,s.rolls>=3,'primary')}
    <p>남길 주사위를 누르고 점수 칸을 고르세요 · 상단 합 ${upper(r)}/63</p>
    <div class="vx-grid">${labels.map((l,i)=>btn(l+' <b>'+(r[i]??(s.rolls?pts[i]:'–'))+'</b>','mark',i,!s.rolls||r[i]!==null,r[i]!==null?'taken':'')).join('')}</div>
    <details><summary>모두의 점수표</summary>${s.rows.map((row,i)=>'<p>'+esc(s.names[i])+' · '+row.map((x,j)=>labels[j]+' '+(x??'–')).join(' / ')+'</p>').join('')}</details>`;
 }
});
