"""In-memory Playwright relay for two clients. Does not test backend authentication or account persistence."""
from e2e_v11 import ROOT, Handler, sync_playwright
import functools, threading, http.server, json, os
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
peers={}
errors=[]
def route(ws,who):
    peers[who]=ws
    def receive(raw):
        m=json.loads(raw)
        if m['type'] in ('create','join'):
            ws.send(json.dumps(dict(type='joined',room=dict(hostId='aa',code='TEST11'),you=dict(playerId=who,isHost=who=='aa'))))
        elif m['type']=='relay':
            for user,other in peers.items():
                if user!=who and m.get('to',user)==user:
                    other.send(json.dumps({'type':'relay','from':who,'data':m['data']}))
    ws.on_message(receive)

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None)
    pages=[]
    for who in ('aa','bb'):
        p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        p.set_default_timeout(4500)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('console',lambda e:errors.append(e.text) if e.type=='error' else None)
        p.route('**/api/health',lambda r:r.fulfill(json={'ok':True}))
        p.route_web_socket('**/ws',lambda ws,u=who:route(ws,u))
        p.goto(base+'/?server='+base)
        p.wait_for_function('window.__fcr?.srv.Srv.status==="online"')
        p.evaluate("""id=>{let f=__fcr;f.wallet.createAccount({name:id,handle:id});Object.assign(f.srv.Srv,{accountId:id,token:'local-test'});document.querySelector('#modal-root').replaceChildren()}""",who)
        pages.append(p)
    a,bp=pages
    a.evaluate('__fcr.createOnlineRoom()')
    bp.evaluate("__fcr.joinOnlineRoom('TEST11')")
    bp.wait_for_function('__fcr.S.online?.welcomed')
    for game in ['race','travel','croc','flick','pool']:
        a.evaluate("g=>__fcr.startGame(g,{})",game)
        bp.wait_for_function('g=>__fcr.S.session?.gameId===g',arg=game)
        for n in range(4):
            state=a.evaluate("""()=>{let s=__fcr.S.session;return [s.view.seq,s.view.actorId,s.game.bot(s.state)]}""")
            seq,actor,act=state
            if not actor:break
            if game in ('croc','race') and act['type']=='resolve':
                bp.wait_for_function('n=>__fcr.S.session.view.seq===n+1',arg=seq,timeout=38000)
            elif actor=='host':
                a.evaluate("""act=>{let f=__fcr,s=f.S.session;if(!s.game.action(s.state,'host',act).ok)throw Error('host');f.hostSync(s)}""",act)
            else:
                bp.evaluate("act=>__fcr.S.online.guestApi.send({t:'action',action:act})",act)
            bp.wait_for_function('n=>__fcr.S.session.view.seq===n+1',arg=seq)
            view="""()=>{const {me,myDelta,...v}=__fcr.S.session.view;return v}"""
            left,right=[p.evaluate(view) for p in pages]
            assert left==right and 'secret' not in left
        a.evaluate("""()=>{let f=__fcr,s=f.S.session,g=s.game,t=s.state,n=0;while(t.phase!=='done'&&n++<4000){if(!g.action(t,g.actorId(t),g.bot(t)).ok)throw Error('bot')} f.hostSync(s)}""")
        bp.wait_for_function("__fcr.S.session.view.phase==='done'")
        assert a.evaluate('__fcr.S.session.view.result')==bp.evaluate('__fcr.S.session.view.result')
        assert not errors,errors
        print(game,'relay PASS',flush=True)
        a.evaluate('__fcr.backToLobby()')
        bp.wait_for_function("__fcr.S.screen==='lobby'")
    b.close()
server.shutdown()
