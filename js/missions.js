// Missions à activer sur place (mini-jeux) et missions coopératives. Le serveur vérifie tout.
let MS=null,CO=null,lastMs=0,lastCo=0,lastJoin=0,msLayer,mgStop=null;
const MI={terminal:'hack',scan:'scanall',loot:'search',chest:'confine',riddle:'spy',hold:'flag',sequence:'pin'};
const CI={together:'users',split:'target',hold:'flag',code:'key'};
const near=p=>pos&&dist(pos.lat,pos.lng,p.lat,p.lng)<=(G.mission_dist||25)+Math.min(pos.acc||0,rule('gps_tol')||25);
const diff=()=>rule('diff')=='easy'?1:rule('diff')=='hard'?3:2;
const howFar=p=>pos?fmt(dist(pos.lat,pos.lng,p.lat,p.lng)):t(sharing?'gpswait':'gpsneed');

function missions(z){const n=Date.now();
 if(rule('missions')===false){MS=CO=null;msLayer?.remove();put($('mis'),'');put($('coop'),'');$('mis')._k=$('coop')._k=null;return}
 if(n-lastMs>(MS?.phase==z.slot?8000:2000)){lastMs=n;sb.rpc('mission_get',{p_game:gid}).then(({data})=>{if(!data)return;if(MS?.phase!=data.phase){closeGame();if(!data.none)toast(t('newmission'),3000,'solo')}MS=data;drawMissions()})}
 if(n-lastCo>5000){lastCo=n;sb.rpc('coop_get',{p_game:gid}).then(({data})=>{const fresh=data&&CO?.phase!=data.phase;CO=data;drawMissions();if(fresh)toast(t('newcoop'),3500,'users')})}
 // Zone coopérative à tenir : on signale sa présence tant qu'on y est
 if(CO&&!CO.done&&CO.type=='hold'&&CO.mine.length&&n-lastJoin>5000){lastJoin=n;coopAct(0,null,true)}
 missionUI(z);coopUI()}
function drawMissions(){if(!gm)return;if(msLayer)msLayer.remove();msLayer=L.layerGroup().addTo(gm);
 const spot=(p,color,label,who)=>{L.circle([p.lat,p.lng],{radius:G.mission_dist||25,color,weight:3,fillOpacity:.2}).addTo(msLayer);L.marker([p.lat,p.lng],{interactive:false,icon:L.divIcon({className:'spot '+who,html:'<b style="background:'+color+'">'+icon(who=='solo'?'solo':'users')+label+'</b>',iconSize:[34,34],iconAnchor:[17,17]})}).addTo(msLayer)};
 if(MS&&!MS.none&&!MS.done&&MS.phase==zone().slot)spot(MS.pts[MS.step],'#ffd400',MS.pts.length>1?MS.step+1:'','solo');
 if(CO&&!CO.done&&CO.phase==zone().slot)CO.pts.forEach((p,i)=>spot(p,'#b36bff',CO.pts.length>1?'AB'[i]:'','team'))}

// La carte est créée une fois par étape ; seules la distance et la disponibilité changent ensuite
function missionUI(z){const el=$('mis');if(!MS||MS.phase!=z.slot){put(el,'');el._k=null;return}
 if(MS.none){put(el,'<div class="mc done">'+icon('check')+'<span>'+t('nomore')+'</span></div>');el._k=null;return}
 const key=[MS.phase,MS.step,MS.done,MS.skips,LG,MS.pts[MS.step].lat].join();
 if(el._k!==key){el._k=key;el._h=null;const p=MS.pts[MS.step];
  el.innerHTML=MS.done?'<div class="mc done">'+icon('check')+'<span>'+t('done')+' · '+t('nextm')+' <b class="mt"></b></span></div>'
   :'<div class="mc"><div class="mh"><span class="badge solo">'+icon('solo')+'</span><b>'+t('solo')+' — '+t('g_'+MS.type)+'</b><span class="rew">'+t(MS.rew)+'</span><span class="mt"></span></div><p class="owner">'+icon(MI[MS.type])+esc(me.name)+'</p><p>'+t('x_'+MS.type)+(MS.pts.length>1?' ('+(MS.step+1)+'/'+MS.pts.length+')':'')+'</p>'
    +'<button class="red act">'+icon('bolt')+t('activateobj')+'</button><div class="mf"><small class="md"></small>'+(MS.skips?'<button class="link mskip">'+t('unreachable')+' ('+MS.skips+')</button>':'')+'</div><small class="safe">'+t(p.safe?'safeorg':'msafe')+'</small></div>';
  el.querySelector('.act')?.addEventListener('click',activate);el.querySelector('.mskip')?.addEventListener('click',skipMission)}
 el.querySelector('.mt').textContent=mm(z.mnext);if(MS.done)return;
 const ok=near(MS.pts[MS.step]);el.querySelector('.act').style.display=ok?'':'none';el.querySelector('.md').textContent=(ok?t('onspot'):t('goclose')+' : '+howFar(MS.pts[MS.step]))}
async function skipMission(){const {data,error}=await sb.rpc('mission_skip',{p_game:gid});if(error||!data||data.fail)return toast(t(data?.fail||'noskip'),3000,'alert');MS=data;drawMissions();toast(t('newpoint'),3000,'pin')}

// ---------- Mini-jeux ----------
function closeGame(){mgStop?.();mgStop=null;$('mg').style.display='none'}
async function activate(){const {data,error}=await sb.rpc('mission_start',{p_game:gid});if(error||!data)return;if(data.fail)return toast(t(data.fail),3000,'alert');
 navigator.vibrate?.(60);if(data.type=='sequence'){fx('pin');return finish(null)}openGame(data)}
async function finish(answer){const {data,error}=await sb.rpc('mission_finish',{p_game:gid,p_answer:answer});closeGame();
 if(error||!data)return;if(data.fail)return toast(t(data.fail),3500,'alert');
 if(data.step!=null){MS.step=data.step;drawMissions();return toast(t('nextstep')+' '+(data.step+1)+'/'+MS.pts.length,3000,'pin')}
 MS.done=true;drawMissions();fx('check');toast(t('done')+' '+t(data.rew)+(G.extract?' · '+t('newclue'):''),4000,'solo');lastX=0;navigator.vibrate?.([80,60,160]);if(data.rew=='hint')getHint();load()}
function openGame(d){closeGame();const body=$('mgbody');$('mg').style.display='flex';$('mgtitle').textContent=t('g_'+d.type);
 const G_={
  terminal(){body.innerHTML='<p>'+t('h_terminal')+'</p><div class="big code">'+d.code+'</div>';
   const timer=setTimeout(()=>{let typed='';body.innerHTML='<div class="big code">'+'·'.repeat(d.code.length)+'</div><div class="pad">'+[1,2,3,4,5,6,7,8,9,'⌫',0].map(k=>'<button>'+k+'</button>').join('')+'</div>';
    body.querySelector('.pad').onclick=e=>{const k=e.target.closest('button')?.textContent;if(!k)return;typed=k=='⌫'?typed.slice(0,-1):typed+k;body.querySelector('.code').textContent=(typed+'·····').slice(0,d.code.length);if(typed.length==d.code.length)finish(typed)}},[4000,3000,2500][diff()-1]);
   mgStop=()=>clearTimeout(timer)},
  scan(){body.innerHTML='<p>'+t('h_scan')+'</p><button class="hold" style="--p:0">'+icon('scanall')+'</button>';const b=body.querySelector('.hold');let from=0,id;
   const step=()=>{const s=(Date.now()-from)/(3000*diff()+1000);b.style.setProperty('--p',Math.min(100,s*100));if(s>=1){from=0;return finish(null)}id=requestAnimationFrame(step)};
   const stop=()=>{cancelAnimationFrame(id);from=0;b.style.setProperty('--p',0)};
   b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture?.(e.pointerId);from=Date.now();step()};b.onpointerup=b.onpointercancel=stop;b.oncontextmenu=e=>e.preventDefault();mgStop=stop},
  loot(){const S=['camera','drone','flag','bolt','shield','key','target','skull','pin'];body.innerHTML='<p>'+t('h_loot')+' '+icon(S[d.target],'xl')+'</p><div class="loot">'+d.grid.map((s,i)=>'<button data-i2="'+i+'">'+icon(S[s])+'</button>').join('')+'</div>';
   body.querySelector('.loot').onclick=e=>{const b=e.target.closest('button');if(b)finish(b.dataset.i2)}},
  chest(){let wins=0,x=0,id,t0=performance.now(),zonex=.6;body.innerHTML='<p>'+t('h_chest')+'</p><div class="lockbar"><i class="ok"></i><i class="cur"></i></div><p class="locks">'+'○'.repeat(diff()+1)+'</p><button class="red cta">'+t('pick')+'</button>';
   const okz=body.querySelector('.ok'),c=body.querySelector('.cur'),place=()=>{zonex=.1+Math.random()*.65;okz.style.left=zonex*100+'%'};place();
   const step=ms=>{const s=(ms-t0)/([1000,900,750][diff()-1]-wins*(diff()==3?80:120));x=Math.abs((s%2)-1);c.style.left=x*97+'%';id=requestAnimationFrame(step)};id=requestAnimationFrame(step);
   body.querySelector('.cta').onclick=()=>{if(x>=zonex-.02&&x<=zonex+.24){wins++;navigator.vibrate?.(60);place()}else{wins=0;navigator.vibrate?.([40,40,40])}body.querySelector('.locks').textContent='●'.repeat(wins)+'○'.repeat(Math.max(0,diff()+1-wins));if(wins==diff()+1){cancelAnimationFrame(id);setTimeout(()=>finish(null),400)}};
   mgStop=()=>cancelAnimationFrame(id)},
  riddle(){body.innerHTML='<p class="q">'+t('rq'+d.q)+'</p>'+t('ro'+d.q).split('|').map((o,i)=>'<button data-i2="'+i+'">'+o+'</button>').join('');
   body.onclick=e=>{const b=e.target.closest('[data-i2]');if(b){body.onclick=null;finish(b.dataset.i2)}};mgStop=()=>body.onclick=null},
  hold(){let s=15*diff()+1;body.innerHTML='<p>'+t('h_hold').replace('30',15*diff())+'</p><div class="big code">'+15*diff()+'</div>';
   const id=setInterval(()=>{if(!near(MS.pts[MS.step])){closeGame();return toast(t('far'),3000,'alert')}s--;body.querySelector('.code').textContent=Math.max(0,s);if(s<=0){clearInterval(id);finish(null)}},1000);mgStop=()=>clearInterval(id)}
 };
 G_[d.type]()}

// ---------- Missions d'équipe ----------
async function coopAct(step,answer,quiet){const {data,error}=await sb.rpc('coop_act',{p_game:gid,p_step:step,p_answer:answer});if(error||!data)return;
 if(data.fail){if(!quiet)toast(t(data.fail),3000,'alert');else if(data.fail=='far')lastCo=0;return}
 const was=CO?.done;CO=data;drawMissions();if(data.done&&!was){fx('check');toast(t('coopdone'),5000,'users');load()}else if(!quiet){fx('users');toast(t('coopsaved'),3000,'check')}}
function coopUI(){const el=$('coop'),c=CO;if(!c||!me.alive||c.phase!=zone().slot){put(el,'');el._k=null;return}
 const key=JSON.stringify([c.phase,c.done,c.mine,c.people,LG]);
 if(el._k!==key){el._k=key;el._h=null;
  const people=c.people.map(p=>'<span class="'+(p.did?'did':'')+'">'+(p.did?icon('check'):'○')+esc(p.name)+(p.me?' ('+t('youare')+')':'')+' — '+t(p.did?'validated':'pending')+'</span>').join('');
  const prog=c.type=='code'?'':'<small class="prog">'+t('progress')+' : '+Math.min(c.need,c.people.filter(p=>p.did).length)+'/'+c.need+' '+t('playersw')+'</small>';
  el.innerHTML='<div class="co"><div class="mh"><span class="badge team">'+icon('users')+'</span><b>'+t('team_')+' — '+t('gc_'+c.type)+'</b><span class="rew">'+t('coopreward')+'</span></div>'
   +(c.done?'<p class="ok">'+icon('check')+t('coopdone')+'</p>':'<p>'+t('c_'+c.type).replace('{n}',c.need)+'</p>'+(c.digit!=null?'<p class="digit">'+t('yourdigit')+' <b>'+c.digit+'</b> ('+c.pos+'/'+c.len+')</p>':'')+'<div class="who2">'+people+'</div>'+prog
    +(c.type=='code'?'<div class="join"><input class="cin" inputmode="numeric" maxlength="'+c.len+'" placeholder="'+'0'.repeat(c.len)+'"><button class="red sm cgo" data-s="0">'+t('confirm')+'</button></div>'
      :c.pts.map((p,i)=>'<button class="red cgo" data-s="'+i+'">'+t(c.type=='hold'?'joinzone':'validate')+(c.pts.length>1?' '+'AB'[i]:'')+'</button>').join(''))
    +'<small class="cd md"></small><small class="safe">'+t(c.pts.every(p=>p.safe)?'safeorg':'msafe')+'</small>')+'</div>';
  el.querySelectorAll('.cgo').forEach(b=>b.addEventListener('click',()=>coopAct(+b.dataset.s,el.querySelector('.cin')?.value||null)))}
 if(c.done)return;
 el.querySelectorAll('.cgo').forEach(b=>b.disabled=!near(c.pts[+b.dataset.s]));
 el.querySelector('.cd').textContent=c.pts.map((p,i)=>(c.pts.length>1?'AB'[i]+' : ':'')+howFar(p)).join(' · ')}
