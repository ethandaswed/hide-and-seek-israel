// Avant la partie : choix de la zone, création, rejoindre, salon.
let pend,createZone,lobbyZone,zoneOk=false,joined=null,editing=false;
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
 const code=gen();fx3d.burst();
 const {error}=await sb.from('games').insert({code,name:$('gname').value||'Hide & Seek',city:$('city').value,lat:z.lat,lng:z.lng,radius:z.radius,hunters:num('nh'),hiders:num('nx'),duration_min:num('dur'),head_start_sec:num('hs'),shrink_sec:num('sh'),mode:$('md').value});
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
 if(cur!='lobby'){show('lobby');joined=null;editing=false}
 $('lname').textContent=G.name+(G.city?' · '+G.city:'');$('lmode').textContent=t(G.mode=='powers'?'m_p':'m_c');$('lcode').textContent=G.code;$('lcount').textContent=P.length+'/'+(G.hunters+G.hiders);
 const ids=P.map(p=>p.id);
 if(joined)P.filter(p=>!joined.includes(p.id)&&p.user_id!=uid).forEach(p=>toast(p.name+' '+t('joinedg'),2500,'users'));
 put($('lpl'),[...P].sort((a,b)=>(b.user_id==G.host)-(a.user_id==G.host)||a.name.localeCompare(b.name)).map(p=>{const off=online&&!online.includes(p.user_id);
  return '<div class="pl'+(joined&&!joined.includes(p.id)?' new':'')+(off?' off':'')+(p.ready?' rdy':'')+'"><i class="dot" title="'+t(off?'offline':'online')+'"></i><span>'+esc(p.name)+(p.user_id==G.host?' <b>👑</b>':'')+'<small>'+t(off?'offline':p.ready?'ready':'notready')+'</small></span>'
   +'<button class="chip '+(p.want||'')+'" '+(isHost()||p.user_id==uid?'onclick="cycleWant(\''+p.id+'\')"':'disabled')+'>'+wantLabel(p.want)+'</button></div>'}).join(''));
 joined=ids;
 const nh=Math.min(G.hunters,Math.max(0,P.length-1));$('nhv').textContent=G.hunters;$('nxv').textContent=G.hiders;$('teams').textContent=t('now')+' → '+t('hunters')+' : '+nh+' · '+t('hiders')+' : '+(P.length-nh);
 document.querySelectorAll('#lobby .hostonly').forEach(e=>e.style.display=isHost()?'':'none');
 $('herobox').style.display=G.mode=='powers'?'block':'none';
 const n=P.filter(p=>p.ready).length;
 $('readyb').className='cta'+(me.ready?' done':' red');put($('readyb'),icon(me.ready?'check':'flag')+'<span>'+t(me.ready?'iamready':'setready')+'</span>');
 put($('startb'),icon('play')+'<span>'+t('start')+' ('+n+'/'+P.length+' '+t('readys')+')</span>');$('startb').disabled=P.length<2;
 $('waiting').style.display=isHost()?'none':'';
 showLobbyZone()}
function showLobbyZone(){
 const first=!lobbyZone;if(first)lobbyZone=zoneEditor('lmap',()=>{$('lradv').textContent=fmt(lobbyZone.get().radius)});
 if(!editing){const k=[G.lat,G.lng,G.radius].join();lobbyZone.editable(false);if(first||lobbyZone.k!=k){lobbyZone.k=k;lobbyZone.set(G.lat,G.lng,G.radius);lobbyZone.refresh(true)}$('lradv').textContent=fmt(G.radius)}
 put($('editz'),icon(editing?'check':'pin')+'<span>'+t(editing?'zoneconfirm':'zoneedit')+'</span>')}
async function saveGame(z,h,x){const {error}=await sb.rpc('update_game',{p_game:gid,p_lat:z.lat,p_lng:z.lng,p_radius:z.radius,p_hunters:h,p_hiders:x});if(error)toast(t(error.message));await load()}
function editZone(){if(!editing){editing=true;lobbyZone.editable(true);lobbyZone.refresh();showLobbyZone();return toast(t('tap2map'))}
 editing=false;lobbyZone.k=null;saveGame(lobbyZone.get(),G.hunters,G.hiders)}
function teamSize(k,d){const h=G.hunters+(k=='h'?d:0),x=G.hiders+(k=='x'?d:0);if(h>=1&&h<=10&&x>=1&&x<=40)saveGame(G,h,x)}
async function cycleWant(id){const p=P.find(p=>p.id==id);await sb.rpc('set_want',{p_game:gid,p_player:id,p_want:WANT[(WANT.indexOf(p.want||null)+1)%3]});load()}
async function toggleReady(){await sb.rpc('set_ready',{p_game:gid,p_ready:!me.ready});navigator.vibrate?.(40);load()}
let armed=0;
async function startGame(){if(P.length<2)return toast(t('need2'));
 // Tout le monde n'est pas prêt : un second appui confirme
 if(P.some(p=>!p.ready&&p.user_id!=uid)&&Date.now()-armed>5000){armed=Date.now();return toast(t('notall'),5000,'alert')}
 const {error}=await sb.rpc('start_game',{p_game:gid});if(error)toast(t(error.message));else load()}
