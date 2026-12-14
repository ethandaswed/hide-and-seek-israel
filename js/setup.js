// Avant la partie : choix de la zone, création, rejoindre, salon.
let pend,createZone,lobbyZone,zoneOk=false,joined=null,rulesSeen=null,autoT=null;
function ask(cb){if(localStorage.ok)cb();else{pend=cb;$('consent').style.display='flex'}}

// ---------- Zone sur la carte : centre et bord déplaçables ----------
function zoneEditor(el,onChange){
 const m=map(el).setView([31.8,35.0],8);
 let c=null,r=800,edit=true,circle,center,edge;
 const dot=cls=>L.divIcon({className:'zh '+cls,iconSize:[34,34],iconAnchor:[17,17]});
 const east=()=>L.latLng(c.lat,c.lng+r/(111320*Math.cos(c.lat*Math.PI/180)));
 function draw(){if(!c)return;
  if(!circle){circle=L.circle(c,{radius:r,color:'#e10600',weight:3,fillOpacity:.14}).addTo(m);
   center=L.marker(c,{draggable:true,icon:dot('c'),title:t('move')}).addTo(m);edge=L.marker(east(),{draggable:true,icon:dot('e'),title:t('resize')}).addTo(m);
   center.on('drag',()=>{c=center.getLatLng();circle.setLatLng(c);edge.setLatLng(east())}).on('dragend',()=>onChange());
   edge.on('drag',()=>{r=Math.round(Math.min(3000,Math.max(200,m.distance(c,edge.getLatLng())))/50)*50;circle.setRadius(r);onChange(true)}).on('dragend',()=>{edge.setLatLng(east());onChange()})}
  circle.setLatLng(c).setRadius(r);center.setLatLng(c);edge.setLatLng(east());
  [center,edge].forEach(h=>edit?h.addTo(m):h.remove())}
 m.on('click',e=>{if(!edit)return;c=e.latlng;draw();onChange()});
 return {m,get:()=>c&&{lat:c.lat,lng:c.lng,radius:r},
  set(lat,lng,radius,fit){c=L.latLng(lat,lng);r=radius||r;draw();if(fit)m.fitBounds(circle.getBounds(),{padding:[20,20]})},
  radius(v){r=v;draw()},editable(v){edit=v;draw()},refresh(fit){setTimeout(()=>{m.invalidateSize();if(fit&&circle)m.fitBounds(circle.getBounds(),{padding:[20,20]})},80)}};
}

// ---------- Création ----------
const CITIES=[['Tel Aviv','תל אביב',32.0809,34.7806],['Jérusalem','ירושלים',31.7767,35.2226],['Haïfa','חיפה',32.8053,34.9896],['Beer-Sheva','באר שבע',31.2520,34.7915],['Netanya','נתניה',32.3286,34.8567],['Ashdod','אשדוד',31.8014,34.6435],['Rishon LeZion','ראשון לציון',31.9730,34.7925],['Eilat','אילת',29.5577,34.9519]];
function initCreate(){
 if(!createZone){createZone=zoneEditor('cmap',live=>{if(!live)zoneOk=false;$('rad').value=createZone.get().radius;zoneLabels()});
  $('cities').innerHTML=CITIES.map((c,i)=>'<button type="button" class="chip" onclick="pickCity('+i+')"></button>').join('')}
 zoneLabels();createZone.refresh()}
function zoneLabels(){const z=createZone?.get();$('radv').textContent=fmt(+$('rad').value);
 [...$('cities').children].forEach((b,i)=>b.textContent=CITIES[i][LG==2?1:0]);
 const b=$('zok');b.disabled=!z;b.classList.toggle('done',zoneOk);put(b,icon(zoneOk?'check':'pin')+'<span>'+esc(t(zoneOk?'zoneok':'zoneconfirm'))+'</span>')}
function pickCity(i){const [fr,he,lat,lng]=CITIES[i];$('city').value=LG==2?he:fr;zoneOk=false;createZone.set(lat,lng,+$('rad').value,true);zoneLabels()}
async function searchCity(){const q=$('city').value.trim();if(!q)return;
 try{const r=await (await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=il&accept-language='+['fr','en','he'][LG]+'&q='+encodeURIComponent(q))).json();
  if(!r[0])return toast(t('nocity'));zoneOk=false;createZone.set(+r[0].lat,+r[0].lon,+$('rad').value,true);zoneLabels()}catch(e){toast(e.message)}}
function setRad(){zoneOk=false;createZone.radius(+$('rad').value);zoneLabels()}
function confirmZone(){if(!createZone.get())return toast(t('need'));zoneOk=true;zoneLabels();createZone.refresh(true);navigator.vibrate?.(60)}
function bump(id,d){const e=$(id);e.value=Math.min(+e.max,Math.max(+e.min,(+e.value||0)+d))}
const gen=()=>Array.from({length:6},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.random()*32|0]).join('');
const num=id=>{const e=$(id);return Math.min(+e.max,Math.max(+e.min,Math.round(+e.value||+e.min)))};
async function createGame(){const z=createZone?.get();if(!z)return toast(t('need'));if(!zoneOk){$('zok').scrollIntoView({block:'center'});return toast(t('confirmfirst'))}
 const md=$('md').value,ex=md=='extract';if(md!='classic'&&num('nh')+num('nx')>10)return toast(t('max10'),5000,'alert');
 const code=gen();fx3d.burst();
 const {error}=await sb.from('games').insert({code,name:$('gname').value||'Hide & Seek',city:$('city').value,lat:z.lat,lng:z.lng,radius:z.radius,hunters:num('nh'),hiders:num('nx'),duration_min:ex?30:num('dur'),head_start_sec:num('hs'),shrink_sec:ex?240:num('sh'),mode:ex?'powers':md,...(ex?{extract:true}:{})});
 if(error)return toast(error.message);joinCode(code,$('pname').value)}
async function joinCode(code,name){name=(name||'').trim()||localStorage.n||'Player'+(Math.random()*99|0);
 const {data,error}=await sb.rpc('join_game',{p_code:code,p_name:name});
 if(error)return toast(t(error.message));localStorage.n=name;localStorage.g=data;enter(data)}

// ---------- Salon ----------
function copyLink(){const u=location.origin+location.pathname+'?c='+G.code;
 if(navigator.share)navigator.share({title:'Hide & Seek Israel',text:t('invite')+' '+G.code,url:u}).catch(()=>{});else{navigator.clipboard?.writeText(u);toast(t('inv'))}}
const WANT=[null,'hunter','hider'],wantLabel=w=>t(w=='hunter'?'hr':w=='hider'?'xr':'any');
const isHost=()=>G.host==uid;
function renderLobby(){
 if(cur!='lobby'){show('lobby');joined=null;preview=null}
 const cap=G.hunters+G.hiders,host=isHost(),mode=G.extract?'extract':G.mode,powers=G.mode=='powers';
 $('lname').textContent=G.name+(G.city?' · '+G.city:'');$('lmode').textContent=t('opt_mode_'+mode);$('lcode').textContent=G.code;$('lcount').textContent=P.length+'/'+cap;
 const ids=P.map(p=>p.id);
 if(joined)P.filter(p=>!joined.includes(p.id)&&p.user_id!=uid).forEach(p=>toast(p.name+' '+t('joinedg'),2500,'users'));
 const rm=rule('role_mode'),hm=rule('hero_mode');
 put($('lpl'),[...P].sort((a,b)=>(b.user_id==G.host)-(a.user_id==G.host)||a.name.localeCompare(b.name)).map(p=>{const off=online&&!online.includes(p.user_id);
  const can=rm=='wish'?host||p.user_id==uid:rm=='host'&&host,v=powers&&p.hero&&CH[p.hero];
  return '<div class="pl'+(joined&&!joined.includes(p.id)?' new':'')+(off?' off':'')+(p.ready?' rdy':'')+'"><i class="dot" title="'+t(off?'offline':'online')+'"></i><span>'+esc(p.name)+(p.user_id==G.host?' <b>👑</b>':'')+'<small>'+t(off?'offline':p.ready?'ready':'notready')+(v?' · '+v.e+' '+v.n:'')+'</small></span>'
   +(powers&&hm=='host'&&host?'<select class="hsel" aria-label="'+esc(t('pickhero'))+'" onchange="hostHero(\''+p.id+'\',this.value)"><option value="">'+esc(t('atrandom'))+'</option>'+rule('heroes').map(k=>'<option value="'+k+'"'+(p.hero==k?' selected':'')+'>'+CH[k].n+'</option>').join('')+'</select>':'')
   +(rm=='auto'?'<span class="chip">'+t('atrandom')+'</span>':'<button class="chip '+(p.want||'')+'" '+(can?'onclick="cycleWant(\''+p.id+'\')"':'disabled')+'>'+wantLabel(p.want)+'</button>')+'</div>'}).join(''));
 joined=ids;
 $('rolehint').textContent=t('rh_'+rm);
 document.querySelectorAll('#lobby .hostonly').forEach(e=>e.style.display=host?'':'none');
 $('lsum').innerHTML=summary();
 // Les joueurs sont prévenus quand l'organisateur change les règles
 const sig=JSON.stringify([G.cfg,COLS.map(k=>G[k]),G.extract,G.lat,G.lng]);if(rulesSeen&&rulesSeen[0]==G.id&&rulesSeen[1]!=sig&&!host)toast(t('rules_changed'),3500,'shield');rulesSeen=[G.id,sig];
 pickerUI();
 const n=P.filter(p=>p.ready).length;
 $('readyb').className='cta'+(me.ready?' done':' red');put($('readyb'),icon(me.ready?'check':'flag')+'<span>'+t(me.ready?'iamready':'setready')+'</span>');
 put($('startb'),icon('play')+'<span>'+t('start')+' ('+n+'/'+P.length+' '+t('readys')+')</span>');$('startb').disabled=P.length<2;
 $('waiting').style.display=host?'none':'';
 showLobbyZone();
 if(host){if(Date.now()-errAt>4000||sig!==renderLobby.sig){renderLobby.sig=sig;refreshErrors()}else errorsUI()}else errorsUI();
 autoStart(n)}
function showLobbyZone(){
 const first=!lobbyZone;if(first)lobbyZone=zoneEditor('lmap',()=>{});
 const k=[G.lat,G.lng,G.radius].join();lobbyZone.editable(false);if(first||lobbyZone.k!=k){lobbyZone.k=k;lobbyZone.set(G.lat,G.lng,G.radius)}lobbyZone.refresh(true);$('lradv').textContent=fmt(G.radius)}
// Démarrage automatique : l'organisateur a le salon ouvert, tout le monde est prêt
function autoStart(ready){const go=isHost()&&rule('auto_start')&&ready==P.length&&P.length>=Math.max(2,rule('auto_min'));
 if(!go){if(autoT){clearTimeout(autoT);autoT=null}return}
 if(autoT)return;toast(t('autoin'),4500,'play');autoT=setTimeout(async()=>{autoT=null;if(G.status!='lobby')return;await load();if(P.every(p=>p.ready))startGame(true)},5000)}
async function cycleWant(id){const p=P.find(p=>p.id==id);await sb.rpc('set_want',{p_game:gid,p_player:id,p_want:WANT[(WANT.indexOf(p.want||null)+1)%3]});load()}
async function hostHero(id,k){const {data,error}=await sb.rpc('host_hero',{p_game:gid,p_player:id,p_hero:k||null});if(error)toast(t(error.message),4000,'alert');else if(data===false)toast(t('justtaken'),3000,'alert');await load()}
async function toggleReady(){await sb.rpc('set_ready',{p_game:gid,p_ready:!me.ready});navigator.vibrate?.(40);load()}
// Parties publiques en attente, sur l'écran « Rejoindre »
async function publicList(){const {data}=await sb.rpc('public_games');const list=data||[];$('pubbox').style.display=list.length?'':'none';
 put($('publist'),list.map(g=>'<div class="gi"><span>'+esc(g.name)+'<small>'+(g.city?esc(g.city)+' · ':'')+t('opt_mode_'+(g.extract?'extract':g.mode))+' · '+g.n+'/'+g.max+'</small></span><button class="chip" onclick="pickPublic(\''+esc(g.code)+'\')">'+t('join')+'</button></div>').join(''))}
function pickPublic(code){$('jcode').value=code;ask(()=>joinCode(code,$('pname2').value))}
let armed=0;
async function startGame(auto){if(P.length<2)return toast(t('need2'));
 // Tout le monde n'est pas prêt : un second appui confirme
 if(!auto&&P.some(p=>!p.ready&&p.user_id!=uid)&&Date.now()-armed>5000){armed=Date.now();return toast(t('notall'),5000,'alert')}
 await refreshErrors();if(CFG_ERR.length){$('lerr').scrollIntoView({block:'center'});return toast(errText(CFG_ERR[0]),5000,'alert')}
 if(G.extract&&!auto&&!confirm(t('xsafe')))return;
 const {error}=await sb.rpc('start_game',{p_game:gid});if(error)toast(error.message.startsWith('CFG:')?t('err_'+error.message.slice(4)).replace('{n}',''):t(error.message),5000,'alert');else load()}
// Extraction : durée et rétrécissement sont fixés
function modeUI(){const ex=$('md').value=='extract';$('dur').closest('div').parentNode.style.display=ex?'none':'';$('shbox').style.display=ex?'none':'';$('xnote').style.display=ex?'':'none'}
