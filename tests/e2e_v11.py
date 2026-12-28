"""390×844 모바일에서 새 게임의 첫 조작, 결과, 잔액과 관리자 필터 검사. 외부 서버를 사용하지 않음."""
import os, threading, http.server, functools
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

def run():
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None)
        p=b.new_page(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True,device_scale_factor=2,locale='ko-KR')
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('console',lambda e:errors.append(e.text) if e.type=='error' else None)
        p.goto(f'http://127.0.0.1:{server.server_port}/?server=off')
        p.wait_for_selector('#af-name')
        p.evaluate("""()=>{let f=__fcr;for(let handle of ['나비','호두','하늘'])f.wallet.createAccount({handle,name:handle});
            localStorage.setItem('fcr_seats_v1',JSON.stringify({seats:f.wallet.accounts().map((a,i)=>({id:'s'+i,accountId:a.id})),seq:4}))}""")
        p.reload()
        p.wait_for_selector('.game-card')
        assert p.locator('.game-card').count()==25
        for value in [1000000,10000000,100000000,100000]:
            p.evaluate("x=>__fcr.wallet.bankAdjust('나비',x)",value)
            assert p.evaluate("document.documentElement.scrollWidth===390 && document.querySelector('.coin-chip').getBoundingClientRect().right<=390")
        p.locator('[data-game=yacht]').tap()
        p.locator('[data-gsm=star]').tap()
        p.locator('[data-gsm=cancel]').tap()
        p.locator('[data-cat=stars]').tap()
        assert p.locator('.game-card').count()==1
        p.locator('[data-cat=all]').tap()
        p.locator('[data-lobby=display]').tap()
        for k in ['aim','safe','large','focus']:p.locator('[data-display='+k+']').check()
        p.locator('.modal-backdrop.show .modal-x').tap()
        p.reload()
        p.wait_for_selector('.game-card')
        assert p.evaluate("document.body.classList.contains('vx-large')")
        p.locator('[data-game=omok]').tap()
        p.locator('[data-gsm=start]').tap()
        p.locator('.curtain-btn').tap()
        p.locator('.ok-cell').nth(112).tap()
        assert p.locator('.vx-aim').count()==1
        p.locator('.vx-aim').tap()
        assert p.locator('.ok-stone').count()>=1
        p.reload()
        p.wait_for_selector('.game-card')
        p.locator('[data-lobby=display]').tap()
        for k in ['large','focus']:p.locator('[data-display='+k+']').uncheck()
        p.locator('.modal-backdrop.show .modal-x').tap()
        for game in ['race','croc','travel','yacht','flick','pool']:
            p.locator('[data-game='+game+']').tap()
            p.locator('[data-gsm=start]').tap()
            p.wait_for_selector('.vx-field')
            assert p.evaluate('scrollY===0 && document.documentElement.scrollWidth===390')
            assert p.evaluate("!('secret' in __fcr.S.session.view)")
            if game in ['pool','flick']:
                p.wait_for_timeout(350)
                x,y,dx,dy=p.evaluate("""()=>{const s=__fcr.S.session,v=s.view,r=document.querySelector('canvas').getBoundingClientRect(),q=v.pieces.find(p=>s.gameId==='pool'?p.id===0:p.owner===v.cur);
                const k=r.width/320;return [r.x+k*q.x,r.y+k*q.y,(q.x-160)*.48*k,(q.y-160)*.48*k]}""")
                c=p.context.new_cdp_session(p)
                for typ,step in [('touchStart',0),('touchMove',.5),('touchMove',1),('touchEnd',1)]:
                    c.send('Input.dispatchTouchEvent',dict(type=typ,touchPoints=[] if typ=='touchEnd' else [dict(x=x+dx*step,y=y+dy*step)]))
            elif game=='race':
                p.locator('.vx-stakes button').nth(1).tap()
                p.locator('.vx-grid button').first.tap()
            elif game=='croc':
                p.locator('.vx-jaw button').first.tap()
            else:
                p.locator('.vx-field>.primary').tap()
                if game=='yacht':
                    p.locator('.vx-dice button').first.tap()
                    p.locator('.vx-grid button').first.tap()
            assert p.evaluate('__fcr.S.session.state.seq>0'),game
            result=p.evaluate("""()=>{const f=__fcr,s=f.S.session,t=s.state,g=s.game;let n=0;
            while(t.phase!=='done'&&++n<4000){
              const a=g.bot(t);if(!g.action(t,g.actorId(t),a).ok)throw Error('bot');
              if(n%10===0){s.view=g.view(t,g.actorId(t));f.renderGameScreen();if(document.documentElement.scrollWidth>390)throw Error('overflow')}
            }
            f.localSync();return t.result}""")
            assert result and len(result['deltas'])>=2
            p.wait_for_selector('.result-title',timeout=8500)
            assert p.evaluate('document.documentElement.scrollWidth===390')
            assert p.evaluate("""()=>{let f=__fcr,s=f.S.session;return f.S.local.seats.every(m=>f.wallet.balanceOf(m.accountId)===s.startCoins[m.id]+s.state.result.deltas[m.id])}""")
            assert not errors,errors
            print(game,'PASS',result['deltas'],flush=True)
            p.locator('[data-res=lobby]').tap()
            p.wait_for_selector('.game-card')
        assert not errors,errors
        b.close()
    server.shutdown()
if __name__=='__main__':run()
