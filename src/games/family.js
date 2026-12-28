// V11 공통 턴 처리. 방장만 원본 상태를 가지고 렌더러는 공개 정보만 사용한다.
import {act,esc,bindActs,logHtml} from '../core.js';
export {esc};
export const range=n=>Array.from({length:n},(_,i)=>i);
export const rand=n=>Math.floor(Math.random()*n);
export const btn=(text,type,i=0,disabled=false,cls='')=>
  `<button class="vx-btn ${cls}" ${act({type,i})} ${disabled?'disabled':''}>${text}</button>`;
export function say(s,t){s.log.push({t});if(s.log.length>18)s.log.shift()}
export function next(s){s.cur=(s.cur+1)%s.ids.length}
export function finish(s,scores,lines=[],deltas=null,winners=null){
  const order=range(scores.length).sort((i,j)=>scores[j]-scores[i]);
  const win=winners??order.filter(i=>scores[i]===scores[order[0]]);
  s.phase='done';
  s.result={title:win.length?'우승':'적중한 사람이 없어요',emoji:'🏆',
    winners:win.map(i=>s.ids[i]),ranking:order.map(i=>s.ids[i]),
    deltas:Object.fromEntries(s.ids.map((id,i)=>[id,deltas?deltas[i]:win.includes(i)?3000:0])),
    lines:lines.length?lines:order.map(i=>s.names[i]+' · '+scores[i].toLocaleString()+'점')};
}
export function family(spec){
  const actorId=s=>s.phase==='done'?null:s.ids[s.cur];
  return {
    publicTurns:true,badge:'NEW',betting:false,solo:spec.minPlayers===1,options:[],cat:'보드·퍼즐',...spec,
    create(players,o={}){
      const cur=Number.isInteger(o.startSeat)&&players[o.startSeat]?o.startSeat:0;
      const s={players,ids:players.map(p=>p.id),names:players.map(p=>p.name),phase:'play',cur,first:cur,
        log:[],result:null,seq:0};
      spec.init(s,o);return s;
    },actorId,
    action(s,pid,a){
      if(!pid||actorId(s)!==pid||!a||!Number.isInteger(a.i??0)||(a.seq!=null&&a.seq!==s.seq))
        return {ok:false,error:'차례를 확인하세요.'};
      if(!spec.move(s,a))return {ok:false,error:'다시 선택해 주세요.'};
      s.seq++;return {ok:true};
    },
    bot:s=>actorId(s)?spec.ai(s):null,
    view(s,me){
      const {secret,...v}=s;
      return {...v,me,actorId:actorId(s)};
    },
    render(v,{root,send}){
      const mine=!!v.actorId&&v.actorId===v.me;
      const go=a=>{if(mine)send({...a,seq:v.seq})};
      const players=v.players.map((p,i)=>`<span class="${i===v.cur?'active':''}">${esc(p.emoji)} ${esc(p.name)} <b>${esc(spec.stat(v,i))}</b></span>`).join('');
      root.innerHTML=`<section class="game-board vx vx-${spec.id}">
        <div class="vx-players">${players}</div>
        <div class="turn-line">${v.result?'🏁 경기 종료':esc(v.names[v.cur])+' 님 차례'+(mine?' · 내 차례예요':'')}</div>
        <fieldset class="vx-field" ${mine?'':'disabled'}>${spec.html(v,mine)}</fieldset>
        <div class="gamelog">${logHtml(v.log)}</div></section>`;
      bindActs(root,go);
      spec.mount?.(v,root,go,mine);
    }
  };
}
