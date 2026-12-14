// La partie : temps réel, carte, zone, missions, pouvoirs, résultats.
let gm,zc,nc,mk,hc,tg,drad=0,watch,warned=-1,lastPh=null,lastUp=0,lastChk=0,lastFix=0,loadN=0,wake,wasOut=false,prevFx={},endShown=false;
let lt,kt,tt,TRAPS=[],BANS=[],banLayer,wasBan=false;

// ---------- Temps réel ----------
async function load(){if(!gid)return;const n=++loadN;
 const [g,p]=await Promise.all([sb.from('games').select().eq('id',gid).single(),sb.from('players').select().eq('game_id',gid)]);
 if(n!=loadN||!g.data||!p.data)return;const before=new Map(P.map(x=>[x.id,x.alive]));
 G=g.data;P=p.data.sort((a,b)=>a.id<b.id?-1:1);me=P.find(x=>x.user_id==uid);
 if(G.status!='lobby')P.forEach(x=>{if(before.get(x.id)&&!x.alive)announceOut(x);if(before.get(x.id)===false&&x.alive&&x.user_id==uid){fetchCode();toast(t('revivedyou'),6000,'shield')}});
 if(!me){if(G.status=='lobby'){delete localStorage.g;location.href=location.pathname}return}
 render();if(G.status=='running'&&gm&&me.role){sb.from('traps').select().eq('game_id',gid).then(r=>drawTraps(TRAPS=r.data||[]));loadSentry()}}
const fetchCode=()=>sb.from('secrets').select('code').eq('player_id',me.id).single().then(r=>$('ec').textContent=r.data?.code||'');
function announceOut(x){const why=t('r_'+(x.out_reason||'found'));
 if(x.out_reason=='extracted'){if(x.user_id==uid){banner(t('youescaped'),'exit')}else toast(x.name+' : '+why,5000,'exit');return}
 if(x.user_id==uid){fx('skull');toast(t('dead')+' : '+why,7000,'skull');navigator.vibrate?.([500,200,500])}else toast(x.name+' : '+why,5000,x.out_reason=='zone'?'shrink':'target')}
async function enter(id){gid=id;G=null;me=null;P=[];await load();
 // Réseau coupé : on garde la partie, elle sera rechargée toutes les 6 s
 if(G&&!me){delete localStorage.g;gid=null;return show('home')}
 if(ch)sb.removeChannel(ch);
 ch=sb.channel('g'+id,{config:{presence:{key:uid}}})
  .on('postgres_changes',{event:'*',schema:'public',table:'games',filter:'id=eq.'+id},load)
  .on('postgres_changes',{event:'*',schema:'public',table:'players',filter:'game_id=eq.'+id},load)
  .on('postgres_changes',{event:'INSERT',schema:'public',table:'events',filter:'game_id=eq.'+id},p=>onEvent(p.new))
  // Joueurs connectés
  .on('presence',{event:'sync'},()=>{const k=Object.keys(ch.presenceState());online=k.includes(uid)?k:null;if(G?.status=='lobby')render()});
 ch.subscribe(s=>{if(s=='SUBSCRIBED')ch.track?.({on:true})});
 clearInterval(window.tk);window.tk=setInterval(loop,250);clearInterval(window.pl);window.pl=setInterval(load,6000)}
function render(force){if(!G||!me)return;
 if(G.status=='lobby'){if(cur=='config'&&isHost())configUI();else renderLobby()}
 else if(G.status=='running'){if(!me.role)return;if(cur!='game')beginGame();roleUI();if(force){drawSentry();drawMissions();drawBans();$('xpanel')._k=null;prefUI()}}
 else if(G.status=='ended'){closeTool();closeGame();$('reveal').style.display='none';endGame()}}
async function leave(){if(G?.status=='running'&&me?.alive&&!confirm(t('quitsure')))return;
 await sb.rpc('leave_game',{p_game:gid});delete localStorage.g;navigator.geolocation.clearWatch(watch);clearInterval(window.tk);location.href=location.pathname}
async function stopGame(){if(confirm(t('stopsure'))){await sb.rpc('end_game',{p_game:gid});load()}}

// ---------- Démarrage de la partie ----------
const lockScreen=()=>navigator.wakeLock?.request('screen').then(w=>wake=w).catch(()=>{});
function beginGame(){show('game');lockScreen();prefUI();
 if(now()-Date.parse(G.started_at)<9000)countdown(reveal);
 if(!gm){gm=map('map',{zoomControl:false}).setView([G.lat,G.lng],16);
  zc=L.circle([G.lat,G.lng],{radius:G.radius,color:'#e10600',weight:4,fillColor:'#e10600',fillOpacity:.08}).addTo(gm);
  nc=L.circle([G.lat,G.lng],{radius:G.radius*.7,color:'#fff',weight:2,dashArray:'6 8',fill:false}).addTo(gm);drad=G.radius;
  mk=L.circleMarker([G.lat,G.lng],{radius:8,color:'#fff',weight:3,fillColor:'#2a8cff',fillOpacity:1}).addTo(gm);
  setTimeout(seeZone,600)}
 setTimeout(()=>gm.invalidateSize(),100);loadBans();
 watch=navigator.geolocation.watchPosition(onFix,onGpsError,{enableHighAccuracy:true,maximumAge:2000});
 if(me.role=='hider')fetchCode()}
// Zones interdites choisies par l'organisateur
async function loadBans(){const {data}=await sb.from('objectives').select().eq('game_id',gid).eq('kind','ban');BANS=data||[];drawBans()}
function drawBans(){if(!gm)return;banLayer?.remove();banLayer=L.layerGroup().addTo(gm);
 BANS.forEach(b=>L.circle([b.lat,b.lng],{radius:b.r,color:'#ff2a2a',weight:2,dashArray:'4 4',fillOpacity:.3}).bindTooltip(t('pk_ban')).addTo(banLayer))}
function banUI(){const inside=me.alive&&!!pos&&BANS.some(b=>dist(pos.lat,pos.lng,b.lat,b.lng)<=b.r),e=$('ban');e.style.display=inside?'block':'none';
 if(inside)put(e,'<strong>'+icon('stop')+' '+t('banned')+'</strong><small>'+t('banned_d')+'</small>');
 if(inside&&!wasBan)navigator.vibrate?.([300,100,300]);wasBan=inside}
function countdown(done){const e=$('count');let n=3;e.style.display='flex';
 const step=()=>{if(n<0){e.style.display='none';return done()}e.innerHTML='<b>'+(n||'GO')+'</b><span>'+esc(n?t('getready'):t(me.role=='hider'?'gohide':'gohunt'))+'</span>';navigator.vibrate?.(n?60:250);n--;setTimeout(step,n<0?1000:800)};step()}
function onFix(p){pos={lat:p.coords.latitude,lng:p.coords.longitude,acc:p.coords.accuracy,at:Date.now()};mk?.setLatLng(pos);$('gpserr').style.display='none'}
function onGpsError(e){const b=$('gpserr');b.textContent=t(e.code==1?'gpsdenied':'gpsweak');b.style.display='block'}
const seeZone=()=>{if(!gm)return;gm.invalidateSize();gm.fitBounds(zc.getBounds(),{paddingTopLeft:[16,130],paddingBottomRight:[16,$('dock').offsetHeight+10]})};
const seeMe=()=>pos&&gm.setView(pos,17);

function roleUI(){const h=me.role=='hider',hiders=P.filter(p=>p.role=='hider');
 document.body.classList.toggle('hunter',!h);document.body.classList.toggle('hider',h);
 const escaped=me.out_reason=='extracted';$('role').textContent=!me.alive?t(escaped?'r_extracted':'dead'):t(h?'xr':'hr');$('spec').textContent=t(escaped?'youescaped':'spectator');$('role').style.background=!me.alive?'#555':'';
 $('hider').style.display=h&&me.alive?'':'none';$('hunter').style.display=!h&&me.alive?'block':'none';$('spec').style.display=me.alive?'none':'block';
 $('stopb').style.display=G.host==uid?'':'none';$('shb').classList.toggle('off',!sharing);$('shb').setAttribute('aria-pressed',sharing);
 $('al').textContent=hiders.filter(p=>p.alive).length+'/'+hiders.length;
 const out=hiders.filter(p=>!p.alive);$('feed').style.display=out.length&&(!h||!me.alive)?'block':'none';
 put($('feed'),'<h4>'+icon('target')+' '+t(G.extract?'outlist':'foundlist')+' ('+out.length+'/'+hiders.length+')</h4>'+out.map(p=>'<p><span>'+esc(p.name)+'</span><small>'+t('r_'+(p.out_reason||'found'))+'</small></p>').join(''))}
function toggleShare(){sharing=!sharing;if(!sharing)sb.from('positions').delete().eq('player_id',me.id).then();toast(t(sharing?'gpson':'gpsoff'),4000);roleUI()}

// ---------- Zone ----------
function zone(){const el=(now()-Date.parse(G.started_at))/1000,step=G.shrink_sec||240,ph=Math.floor(el/step),r=n=>Math.max(30,G.radius*Math.pow(.7,n));
 const fixed=G.extract||rule('f_shrink')===false,k=fixed?0:ph;  // zone fixe : Extraction, ou rétrécissement désactivé
 const mt=rule('m_time')||240;
 return{el,ph,fixed,r:r(k+(until(G.confine_until)>0?1:0)),nr:fixed?G.radius:r(ph+1),next:step-el%step,slot:Math.floor(el/mt),mnext:mt-el%mt}}
function shrinkFx(){const e=$('shrinkfx');e.className='';void e.offsetWidth;e.className='on';toast(t('shrunk'),5000,'shrink');navigator.vibrate?.([400,100,400]);setTimeout(seeZone,200)}
function outUI(z){const b=$('out'),d=pos?dist(pos.lat,pos.lng,G.lat,G.lng)-z.r:0,left=until(me.out_until),out=me.alive&&z.el>=G.head_start_sec&&(d>0||!!me.out_until);
 $('edge').textContent=pos?(d>0?'+':'')+fmt(Math.abs(d))+' ↔':t('gpswait');
 b.style.display=out?'block':'none';const pen=rule('zone_penalty')||'out';
 if(out)put(b,'<strong>'+icon('alert')+' '+t('out')+'</strong>'+(me.out_until?'<b>'+mm(left)+'</b>':'')+'<small>'+t(pen=='none'?'outwarn':!me.out_until?(sharing?'outwait':'outnogps'):pen=='points'?'outpts':'outsafe')+'</small>');
 if(out&&!wasOut)navigator.vibrate?.([300,100,300,100,300]);wasOut=out;
 // Hors zone : on force une mesure GPS fraîche, pour ne jamais éliminer sur une vieille position
 if(out&&Date.now()-lastFix>4000){lastFix=Date.now();navigator.geolocation.getCurrentPosition(onFix,onGpsError,{enableHighAccuracy:true,maximumAge:0,timeout:8000})}}

function loop(){if(!G||!me||G.status!='running'||cur!='game')return;const z=zone(),real=Date.now();
 drad+=(z.r-drad)*.12;zc.setRadius(drad);nc.setRadius(z.nr);
 const left=G.duration_min*60-z.el;$('tl').textContent=mm(left);
 if(!G.extract){const n=z.fixed?z.mnext:z.next;$('nxl').textContent=t(z.fixed?'nextm':'next');$('nx2').textContent=rule('missions')===false&&z.fixed?'—':mm(n);$('nx2').parentNode.classList.toggle('soon',!z.fixed&&n<=30)}
 if(!z.fixed&&lastPh!=null&&z.ph>lastPh)shrinkFx();lastPh=z.ph;
 if(!z.fixed&&z.next<=30&&warned!=z.ph){warned=z.ph;fx('shrink');toast(t('warn'),5000,'alert');navigator.vibrate?.([300,100,300])}
 outUI(z);banUI();nc.setStyle({opacity:z.fixed?0:1});detectLoop(z);discretionUI();xLoop(z);
 const lk=me.role=='hunter'&&me.alive&&z.el<G.head_start_sec;$('lock').style.display=lk?'flex':'none';$('lockt').textContent=mm(G.head_start_sec-z.el);
 pwUI();effectsUI();
 for(const [c,k] of [['shielded','shield_until'],['cloaked','cloak_until'],['hacked','hack_until'],['blackout','blackout_until']])$('game').classList.toggle(c,until(me[k])>0);
 if(rule('f_hint')!==false&&me.role=='hunter'&&me.alive&&!lk&&!window.sh1&&z.el<G.head_start_sec+20){window.sh1=1;startHint()}
 // Immobile, un téléphone peut ne plus envoyer de mesure : on en redemande une (sans alarmer si rien ne revient)
 if(sharing&&me.alive&&real-lastFix>8000&&(!pos||real-pos.at>8000)){lastFix=real;navigator.geolocation.getCurrentPosition(onFix,()=>{},{enableHighAccuracy:true,maximumAge:0,timeout:8000})}
 // Position envoyée toutes les 4 s ; une mesure trop ancienne est signalée comme imprécise
 if(pos&&sharing&&real-lastUp>4000&&me.alive){lastUp=real;sb.from('positions').upsert({player_id:me.id,game_id:gid,role:me.role,lat:pos.lat,lng:pos.lng,acc:real-pos.at<180000?pos.acc:999,age:Math.round((real-pos.at)/1000),updated_at:new Date(now()).toISOString()}).then(({error})=>{if(error&&!window.pe){window.pe=1;toast('GPS: '+error.message,6000,'alert')}})}
 if(real-lastChk>5000){lastChk=real;sb.rpc('check_end',{p_game:gid}).then()}
 if(me.role=='hider'&&me.alive)missions(z);else{put($('mis'),'');put($('coop'),'');$('mis')._k=$('coop')._k=null}}

// Effets en cours : temps restant, puis notification quand ils se terminent
const EFFECTS=[['cloak_until','silence','fx_cloak'],['shield_until','shield','fx_shield'],['hack_until','hack','fx_hack'],['reveal_until','hijack','fx_reveal'],['lock_until','lock','fx_arrow'],['pierce_until','pierce','fx_pierce'],['blackout_until','blackout','fx_blackout'],['sprint_until','sprint','fx_sprint'],['track_until','track','fx_track'],['confine_until','confine','fx_confine']];
function effectsUI(){const on=EFFECTS.map(([k,i,l])=>({k,i,l,s:until(k=='confine_until'?G[k]:me[k])})).filter(e=>e.s>0);
 put($('effects'),on.map(e=>'<span class="'+e.k+'">'+icon(e.i)+esc(t(e.l))+' <b>'+mm(e.s)+'</b></span>').join(''));
 for(const [k,i,l] of EFFECTS){const active=on.some(e=>e.k==k);if(prevFx[k]&&!active)toast(t(l)+' : '+t('over'),2500,i);prevFx[k]=active}}

async function getHint(){const {data}=await sb.rpc('hunter_hint',{p_game:gid});if(!data)return toast(t('nohint'));
 if(hc)gm.removeLayer(hc);hc=L.circle([data.lat,data.lng],{radius:300,color:'#ff7a00',dashArray:'4 6'}).addTo(gm);setTimeout(()=>hc&&gm.removeLayer(hc),30000)}

// ---------- Effets à l'écran ----------
function fx(ic,emoji){const f=$('fx');f.innerHTML='<div class="fxi">'+(emoji?'<span>'+emoji+'</span>':icon(ic))+'</div>'+Array.from({length:14},(_,i)=>'<i style="--a:'+i*360/14+'deg"></i>').join('');f.className='';void f.offsetWidth;f.className='on'}

// ---------- Indice de lancement ----------
function drawArea(d,col){if(hc)gm.removeLayer(hc);const c=hc=L.layerGroup().addTo(gm);
 L.circle([d.lat,d.lng],{radius:d.r,color:col,fillOpacity:.2,dashArray:'4 6'}).addTo(c);
 const px=Math.max(40,2*d.r/(156543.03*Math.cos(d.lat*Math.PI/180)/Math.pow(2,gm.getZoom())));
 L.marker([d.lat,d.lng],{interactive:false,icon:L.divIcon({className:'',iconSize:[px,px],iconAnchor:[px/2,px/2],html:'<div class="sweep" style="width:'+px+'px;height:'+px+'px;border-color:'+col+'"></div>'})}).addTo(c);
 setTimeout(()=>gm.hasLayer(c)&&gm.removeLayer(c),d.sec*1000)}
async function startHint(){const {data}=await sb.rpc('start_hint',{p_game:gid});if(!data)return toast(t('nosig'));fx('scanall');drawArea(data,'#ff0000');gm.setView([data.lat,data.lng],16);toast(t('hint5'),5000,'scanall')}

// ---------- Pouvoirs (les règles sont vérifiées par le serveur) ----------
const ERR={'Téléphone piraté !':'e_hack','Chasse pas encore ouverte':'early','Recharge en cours':'e_cd','Déjà utilisé':'e_used',"Pose d'abord un piège":'e_trap'};
const ab=s=>CH[me.hero][me.role=='hunter'?'h':'x'][s-1];
const cdl=a=>cooldown(a)-(now()-Date.parse(me.skill_at||0))/1000;
function pwUI(){const b=$('pw');if(G.mode!='powers'||!me.hero||!me.alive){b.style.display='none';return}b.style.display='block';
 [1,2].forEach(s=>{const a=ab(s),e=$('b'+s),cd=cdl(a);let st,p=100,uses;
  if(a=='camera'||a=='alarm'){st=myCam()?t('active'):until(me.cam_ready_at)>0?mm(until(me.cam_ready_at)):t('open');e.disabled=false;uses=POINTS.length+'/'+(G.cam_points||3)+' '+t('points').toLowerCase()}
  else if(s==1){st=cd>0?mm(cd):t('avail');p=cd>0?100*(1-cd/cooldown(a)):100;e.disabled=cd>0;uses=t('reload')+' '+mm(cooldown(a))}
  else{const max=rule('ult_uses')||1,left=me.ult_used?0:Math.max(0,max-(me.ult_count||0));st=t(left?'ult':'used');p=100*left/max;e.disabled=!left;uses=left+'/'+max}
  put(e,'<span class="ring">'+icon(a)+'</span><i>'+an(a)+'</i><em>'+st+'</em><small>'+uses+'</small>');e.style.setProperty('--p',p)});
 put($('who'),'<div class="wa">'+avatar(me.hero)+'</div><div><b>'+CH[me.hero].n+'</b><small>'+[1,2].map(s=>an(ab(s))+' : '+ad(ab(s))).join(' · ')+'</small></div>')}
async function useSk(s){if(['camera','alarm'].includes(ab(s)))return openTool('sentry');const {data,error}=await sb.rpc('use_skill',{p_game:gid,p_slot:s});
 if(error)return toast(t(ERR[error.message]||error.message),4000,'alert');if(!data)return toast(t('nosig'));if(data.fail)return toast(t(data.fail),6000,'alert');
 const k=data.kind;if(s==1)me.skill_at=new Date(now()).toISOString();else{me.ult_count=(me.ult_count||0)+1;me.ult_used=me.ult_count>=(rule('ult_uses')||1)}fx(k);navigator.vibrate?.(100);
 if(k=='purge')prevFx.hack_until=prevFx.blackout_until=false;
 let msg=ad(k);const count=()=>data.count?data.count+' '+t('near'):t('nobody');
 if(k=='sprint')sprintDist(30);else if(k=='lock'||k=='spy')lockArrow(10);else if(k=='track')trackHider(60);else if(k=='hijack')liveHunters(30);else if(k=='scanall')drawPts(data.pts,10);
 else if(k=='battue'||k=='chain'){drawPts(data.pts,15);if(!data.pts.length)msg=t('nobody')}
 else if(k=='drone'){drawRange(150,15);msg=count()}else if(k=='jam'){drawRange(100,8);msg=count()}
 else if(k=='dome'){drawRange(30,10);msg=data.count+' '+t('protected')}else if(k=='emp'){drawRange(80,8);msg=data.count+' '+t('disabled')}
 else if(k=='recharge'||k=='sabotage')msg=data.count+' '+t('affected');else if(k=='prints'){drawPts(data.pts,20);if(!data.pts.length)msg=t('nobody')}else if(k=='flare')drawAllies(data.pts,20)
 toast(an(k)+' : '+msg,6000,k);load()}
function drawPts(a,sec){if(hc)gm.removeLayer(hc);const c=hc=L.layerGroup().addTo(gm);a.forEach(p=>L.circle([p.lat,p.lng],{radius:90,color:'#ff7a00',fillOpacity:.25}).addTo(c));setTimeout(()=>gm.hasLayer(c)&&gm.removeLayer(c),sec*1000)}
function drawAllies(a,sec){const c=L.layerGroup().addTo(gm);a.forEach(p=>L.circleMarker([p.lat,p.lng],{radius:8,color:'#fff',fillColor:'#2eff6a',fillOpacity:1}).bindTooltip(esc(p.name),{permanent:true}).addTo(c));setTimeout(()=>gm.removeLayer(c),sec*1000)}
// Portée d'un pouvoir autour de moi
function drawRange(r,sec){if(!pos)return;const c=L.circle(pos,{radius:r,color:'#00d4ff',dashArray:'5 6',fillOpacity:.1}).addTo(gm);setTimeout(()=>gm.removeLayer(c),sec*1000)}
function trackHider(sec){clearInterval(tt);const end=Date.now()+sec*1000,g=L.layerGroup().addTo(gm);
 const f=async()=>{if(Date.now()>end){clearInterval(tt);gm.removeLayer(g);return}const {data}=await sb.rpc('track_pos',{p_game:gid});if(!data)return;if(!g.getLayers().length)gm.setView([data.lat,data.lng],17);
  g.eachLayer(l=>l.setStyle({opacity:.35,fillOpacity:.04}));L.circle([data.lat,data.lng],{radius:75,color:'#ff7a00',fillOpacity:.3}).addTo(g);
  while(g.getLayers().length>5)g.removeLayer(g.getLayers()[0])};f();tt=setInterval(f,4000)}
function liveHunters(sec){clearInterval(lt);const end=Date.now()+sec*1000,g=L.layerGroup().addTo(gm);
 const f=async()=>{if(Date.now()>end){clearInterval(lt);gm.removeLayer(g);return}const {data}=await sb.rpc('live_hunters',{p_game:gid});g.clearLayers();(data||[]).forEach(p=>L.circleMarker([p.lat,p.lng],{radius:9,color:'#fff',fillColor:'#e10600',fillOpacity:1}).addTo(g))};f();lt=setInterval(f,2500)}
function sprintDist(sec){clearInterval(kt);const end=Date.now()+sec*1000,a=$('arrow');a.className='nodir';a.lastChild.textContent='…';a.style.display='block';
 const f=async()=>{if(Date.now()>end){clearInterval(kt);a.style.display='none';return}const {data}=await sb.rpc('sprint_dist',{p_game:gid});
  a.lastChild.textContent=data?'~'+data.dist+' m':'—'};f();kt=setInterval(f,2000)}
function lockArrow(sec){clearInterval(kt);const end=Date.now()+sec*1000,a=$('arrow');a.className='';a.style.display='block';
 const f=async()=>{if(Date.now()>end){clearInterval(kt);a.style.display='none';return}const {data}=await sb.rpc('lock_dir',{p_game:gid});
  if(!data){clearInterval(kt);a.style.display='none';return}a.firstChild.style.transform='rotate('+data.ang+'deg)';a.lastChild.textContent='~'+data.dist+' m'};f();kt=setInterval(f,2000)}
function drawTraps(a){if(!gm)return;if(tg)gm.removeLayer(tg);tg=L.layerGroup().addTo(gm);
 a.filter(x=>until(x.expires_at)>0).forEach(x=>L.circle([x.lat,x.lng],{radius:x.r,color:'#00d4ff',dashArray:'5 6',fillOpacity:.12}).bindTooltip(an(x.kind)).addTo(tg))}
function drawSignal(e){if(!gm||e.lat==null)return;const c=L.layerGroup().addTo(gm);
 L.circle([e.lat,e.lng],{radius:45,color:'#ffd400',fillOpacity:.3}).addTo(c);
 L.marker([e.lat,e.lng],{interactive:false,icon:L.divIcon({className:'',iconSize:[90,90],iconAnchor:[45,45],html:'<div class="sweep" style="width:90px;height:90px;border-color:#ffd400"></div>'})}).addTo(c);
 setTimeout(()=>gm.removeLayer(c),15000)}
// Faux Chasseur laissé par l'Épouvantail
function drawScare(e){if(!gm||e.lat==null)return;const c=L.circleMarker([e.lat,e.lng],{radius:9,color:'#fff',fillColor:'#e10600',fillOpacity:1}).addTo(gm);setTimeout(()=>gm.removeLayer(c),30000)}
function onEvent(e){if(!me||e.team!=me.role||(e.player_id&&e.player_id!=me.id))return;if(e.msg=='signal')drawSignal(e);if(e.msg=='scare')drawScare(e);if(['confine','blackout','revive','recharge','sabotage'].includes(e.msg))load();if(e.msg=='coop')lastCo=0;if(e.msg=='extract'){lastX=0;return}if(e.msg=='escaped')lastX=0;
 fx({signal:'scanall',battue:'battue',confine:'confine',jam:'jam',silence:'silence',cordon:'cordon',tripwire:'tripwire',camera:'camera',revive:'revive',recharge:'recharge',sabotage:'sabotage',blackout:'blackout',coop:'users',escaped:'exit'}[e.msg]||'alarm');toast(t('ev_'+e.msg),6000);navigator.vibrate?.([200,100,200,100,200])}
// ---------- Chasse ----------
async function found(){const c=$('fc').value.trim();if(!c)return;const {data}=await sb.rpc('eliminate',{p_game:gid,p_code:c});$('fc').value='';if(data=='ok'){fx('target');load()}toast(t(data||'invalid'),3000,data=='ok'?'check':'alert')}

// ---------- Résultats ----------
function endGame(){const first=cur!='end';if(first){show('end');navigator.geolocation.clearWatch(watch);clearInterval(window.tk);wake?.release().catch(()=>{});$('lock').style.display='none'}
 const t0=Date.parse(G.started_at),t1=Date.parse(G.ended_at),hiders=P.filter(p=>p.role=='hider');
 const rows=P.filter(p=>p.role).map(p=>{const s=((p.found_at?Date.parse(p.found_at):t1)-t0)/1000;return{...p,s,tot:p.score+(p.role=='hider'?Math.floor(s/10):0)}}).sort((a,b)=>b.tot-a.tot);
 const gone=hiders.filter(p=>p.out_reason=='extracted').length;
 // Extraction : chaque fugitif gagne pour lui-même ; les chasseurs gagnent si moins de la moitié s'échappe
 const need=rule('x_win')||'half',alive=hiders.filter(p=>p.alive).length;
 const winner=G.extract?((need=='any'?gone>0:need=='all'?gone==hiders.length:gone*2>=hiders.length)?'hider':'hunter'):((rule('win')=='half'?alive*2>=hiders.length:alive>0)?'hider':'hunter'),won=G.extract&&me.role=='hider'?me.out_reason=='extracted':me.role==winner;
 $('verdict').textContent=t(won?'victory':'defeat');$('end').classList.toggle('lost',!won);$('win').textContent=G.extract?gone+'/'+hiders.length+' '+t('escapedn'):t(winner=='hider'?'wx':'wh');
 put($('stats'),[[mm((t1-t0)/1000),'duration'],[hiders.filter(p=>p.out_reason=='found').length+'/'+hiders.length,'foundn'],[P.reduce((a,p)=>a+p.missions,0),'mis'],G.extract?[gone+'/'+hiders.length,'escapedn']:[hiders.filter(p=>p.out_reason=='zone').length,'zoneouts']].map(([v,k])=>'<div><b>'+v+'</b><small>'+t(k)+'</small></div>').join(''));
 const bh=rows.find(r=>r.role=='hunter'),bx=rows.find(r=>r.role=='hider');
 put($('best'),icon('target')+' '+t('bh')+' : <b>'+esc(bh?.name||'-')+'</b><br>'+icon('eye-off')+' '+t('bx')+' : <b>'+esc(bx?.name||'-')+'</b>');
 put($('rank'),'<tr><th>#</th><th></th><th>'+t('surv')+'</th><th>'+t('kills')+'</th><th>'+t('mis')+'</th><th>'+t('pts')+'</th></tr>'+rows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(r.name)+'<small>'+t(r.role=='hunter'?'hr':'xr')+' · '+t(r.alive?(G.extract&&r.role=='hider'?'notout':'survived'):'r_'+(r.out_reason||'found'))+'</small></td><td>'+mm(r.s)+'</td><td>'+(r.role=='hunter'?r.kills:'–')+'</td><td>'+r.missions+'</td><td>'+r.tot+'</td></tr>').join(''));
 const host=G.host==uid,b=$('again');b.disabled=!host&&!G.next_code;
 put(b,icon('play')+'<span>'+t(G.next_code?'joinagain':host?'again':'waithost')+'</span>');
 if(first){fx3d.celebrate(won);navigator.vibrate?.(won?[100,60,100,60,300]:400)}}
// Revanche : même zone, mêmes réglages
async function playAgain(){let code=G.next_code;if(!code){const {data,error}=await sb.rpc('rematch',{p_game:gid});if(error)return toast(t(error.message));code=data}
 if(!code)return;const {data,error}=await sb.rpc('join_game',{p_code:code,p_name:me.name});if(error)return toast(t(error.message));localStorage.g=data;location.href=location.pathname}
function toMenu(){delete localStorage.g;location.href=location.pathname}

// ---------- Connexion, navigation, démarrage ----------
addEventListener('popstate',e=>{if(cur=='config'){history.pushState({s:cur},'');return closeConfig()}if(cur=='lobby'||cur=='game'){history.pushState({s:cur},'');return toast(t('usebtn'))}
 if(cur=='end')return toMenu();show(e.state?.s||'home',true)});
addEventListener('offline',()=>$('net').style.display='block');
addEventListener('online',()=>{$('net').style.display='none';load()});
document.addEventListener('visibilitychange',()=>{if(document.hidden||!gid)return;syncClock();load();if(cur=='game')lockScreen()});
(async()=>{setL(LG);intro();show('home',true);
 let {data:{session}}=await sb.auth.getSession();if(!session){const r=await sb.auth.signInAnonymously();session=r.data.session;if(r.error)toast(r.error.message,6000,'alert')}
 uid=session?.user.id;syncClock();if(localStorage.n)$('pname').value=$('pname2').value=localStorage.n;
 const c=new URLSearchParams(location.search).get('c');
 if(c){history.replaceState(null,'',location.pathname);show('join');$('jcode').value=c.toUpperCase()}
 else if(localStorage.g)enter(localStorage.g)})();
// Animation d'ouverture, une fois par visite (un appui la passe)
function intro(){const e=$('intro');if(sessionStorage.seen||localStorage.g||location.search)return e.remove();sessionStorage.seen=1;e.onclick=()=>e.remove();setTimeout(()=>e.remove(),2300)}
