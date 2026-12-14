// Configuration de la partie (organisateur) : réglages, préréglages, lieux et contrôle avant lancement.
// Le serveur valide tout ; les limites viennent de sa liste unique (hs_spec).
let SPEC=null,CFG_ERR=[],PRESETS=[],PLACES=[],pending={},saveT,pmap,pLayer,placing=null,banR=40;
const COLS=['mode','hunters','hiders','duration_min','head_start_sec','shrink_sec','radius','detect','det_r','det_l2','det_l3','x_base','mission_dist','cam_points','cam_range','cam_duration','cam_cooldown'];
// Réglages propres à la partie : un préréglage « intégré » ne les change pas
const OWN=['hunters','hiders','radius','public','auto_min','heroes'];
const val=k=>k in pending?pending[k]:k=='mode'?(G.extract?'extract':G.mode):k=='name'?G.name:COLS.includes(k)?G[k]:G.cfg?.[k];
const rule=k=>G.cfg?.[k];
const UNIT={duration_min:'min',m_time:'s',det_r:'m',det_l2:'m',det_l3:'m',det_every:'s',det_min:'m',disc_step:'%',x_points_at:'min',x_drop_at:'min',x_reveal_at:'min',x_base:'s',x_dist:'m',radius:'m',gps_tol:'m',mission_dist:'m',head_start_sec:'s',shrink_sec:'s',cd_mult:'%',cam_range:'m',cam_duration:'s',cam_cooldown:'s',retry:'s',pts_mult:'%'};
const STEP={radius:50,det_r:5,det_l2:5,det_l3:1,m_time:30,shrink_sec:30,head_start_sec:5,cd_mult:25,pts_mult:25,pts_found:10,pts_escape:25,cam_duration:30,cam_cooldown:10,x_base:5,disc_step:5,det_every:5};
const isX=()=>val('mode')=='extract',isP=()=>val('mode')!='classic';
// Catégorie : [identifiant, icône, réglages, visible ?]
const CATS=[
 ['general','flag',['name','mode','public','hunters','hiders','max','duration_min','auto_start','auto_min']],
 ['teams','users',['role_mode','hero_mode','hero_change','heroes']],
 ['det','target',['detect','det_r','det_l2','det_l3','det_notif','det_sound','det_vib','det_every','det_count','#discretion','disc','disc_every','disc_step','det_min','coop_disc']],
 ['mis','bolt',['missions','m_solo','m_coop','m_time','coop_need','m_random','m_repeat','reward','clue_per']],
 ['ext','exit',['duration_min','x_points_at','x_fakes','x_drop_at','x_reveal_at','x_base','x_speed','x_dist','x_leave','x_min','x_notify','clue_max','clue_level','x_win'],isX],
 ['geo','pin',['#zone','radius','#places','gps_tol','mission_dist','only_safe']],
 ['rules','shield',['diff','head_start_sec','f_shrink','shrink_sec','f_hint','cd_mult','ult_uses','cam_points','cam_range','cam_duration','cam_cooldown','win','last_one','zone_penalty','retry','pts_found','pts_escape','pts_mult']]];
// Réglages qui ne s'appliquent pas toujours
const WHEN={auto_min:()=>val('auto_start'),hero_mode:isP,hero_change:()=>isP()&&val('hero_mode')=='choice',heroes:isP,
 det_r:()=>val('detect'),det_l2:()=>val('detect'),det_l3:()=>val('detect'),det_notif:()=>val('detect'),det_sound:()=>val('detect'),det_vib:()=>val('detect'),det_every:()=>val('detect'),det_count:()=>val('detect'),
 disc:()=>val('detect'),disc_every:()=>val('detect')&&val('disc'),disc_step:()=>val('detect')&&val('disc'),det_min:()=>val('detect')&&val('disc'),coop_disc:()=>val('detect')&&val('disc'),
 m_solo:()=>val('missions'),m_coop:()=>val('missions'),m_time:()=>val('missions'),coop_need:()=>val('missions'),m_random:()=>val('missions'),m_repeat:()=>val('missions'),reward:()=>val('missions'),clue_per:()=>val('missions')&&isX(),
 x_drop_at:()=>val('x_fakes')>1,shrink_sec:()=>!isX()&&val('f_shrink'),f_shrink:()=>!isX(),cd_mult:isP,ult_uses:isP,cam_points:isP,cam_range:isP,cam_duration:isP,cam_cooldown:isP,
 win:()=>!isX(),last_one:()=>!isX(),pts_escape:isX,duration_min:()=>true};

// ---------- Ouvrir, enregistrer ----------
async function openConfig(){if(!isHost()||G.status!='lobby')return;
 if(!SPEC){const {data,error}=await sb.rpc('hs_spec');if(error||!data)return toast(error?.message||'?',4000,'alert');SPEC=data}
 show('config');$('cfgbody')._lg=null;configUI();loadPresets();loadPlaces();refreshErrors()}
async function closeConfig(){await flush();placing=null;show('lobby');joined=null;render()}
function commit(k,v){if(k=='max'){k='hiders';v=Math.max(1,Math.min(40,v-val('hunters')))}
 pending[k]=v;saveState('saving');configUI();clearTimeout(saveT);saveT=setTimeout(flush,400)}
async function flush(){clearTimeout(saveT);const p={...pending};if(!Object.keys(p).length)return true;
 const {data,error}=await sb.rpc('config_save',{p_game:gid,p_cfg:p});
 if(error){pending={};saveState('failed');toast(t(error.message),4000,'alert');await load();return false}
 CFG_ERR=data||[];await load();for(const k in p)if(pending[k]===p[k])delete pending[k];
 saveState(Object.keys(pending).length?'saving':'saved');configUI();errorsUI();if('radius'in p||'mode'in p)loadPlaces();return true}
const saveState=s=>{$('csave').textContent=t('s_'+s);$('csave').className=s};

// ---------- Contrôle avant lancement ----------
let errAt=0;
async function refreshErrors(){errAt=Date.now();const {data}=await sb.rpc('config_check',{p_game:gid});if(data){CFG_ERR=data;errorsUI()}}
const errText=e=>t('err_'+e.k).replace('{n}',e.n??'');
function errorsUI(){const h=CFG_ERR.length?'<div class="errs" role="alert"><b>'+icon('alert')+t('err_title')+'</b><ul>'+CFG_ERR.map(e=>'<li>'+esc(errText(e))+'</li>').join('')+'</ul>'
  +(CFG_ERR.some(e=>e.k=='v_exits'||e.k=='v_objs')?'<button class="sm" onclick="suggestPlaces()">'+icon('search')+t('suggest')+'</button>':'')+'</div>'
  :'<p class="allok">'+icon('check')+t('err_none')+'</p>';
 for(const id of ['cerr','lerr'])put($(id),isHost()?h:'')}

// ---------- L'écran ----------
const label=k=>esc(t('p_'+k)+(UNIT[k]?' ('+UNIT[k]+')':'')),desc=k=>'<small>'+esc(t('pd_'+k))+'</small>';
function control(k){if(k[0]=='#')return k=='#zone'?'<div data-row="#zone"><p class="hint">'+t('zonehint')+'</p><div id="pmap" class="map zmap"></div></div>'
   :k=='#places'?'<div data-row="#places" id="places"></div>':'<h3 data-row="#discretion">'+t('discretion')+'</h3>';
 const s=SPEC[k];
 if(k=='name')return '<label class="fld" data-row="name"><b>'+label(k)+'</b><input data-k="name" maxlength="40"></label>';
 if(k=='max')return '<label class="fld" data-row="max"><b>'+label(k)+'</b>'+desc(k)+'<input data-k="max" type="number" inputmode="numeric" min="2" max="50"></label>';
 if(k=='heroes')return '<div class="fld" data-row="heroes"><b>'+label(k)+' <span id="hcount"></span></b>'+desc(k)+'<div class="hgrid">'+Object.entries(CH).map(([h,v])=>'<button type="button" class="chip" data-h="'+h+'" style="--c:'+v.c+'">'+v.e+' '+v.n+'</button>').join('')+'</div></div>';
 if(typeof s.d=='boolean')return '<label class="sw" data-row="'+k+'"><span><b>'+label(k)+'</b>'+desc(k)+'</span><input type="checkbox" data-k="'+k+'"><i></i></label>';
 if(s.o)return '<label class="fld" data-row="'+k+'"><b>'+label(k)+'</b>'+desc(k)+'<select data-k="'+k+'">'+s.o.map(v=>'<option value="'+v+'">'+esc(t('opt_'+k+'_'+v))+'</option>').join('')+'</select></label>';
 return '<div class="fld" data-row="'+k+'"><b>'+label(k)+'</b>'+desc(k)+'<div class="rng"><input type="range" data-k="'+k+'" min="'+s.min+'" max="'+s.max+'" step="'+(STEP[k]||1)+'" aria-label="'+label(k)+'"><input type="number" inputmode="numeric" data-k="'+k+'" min="'+s.min+'" max="'+s.max+'" aria-label="'+label(k)+'"></div></div>'}
function buildConfig(){const b=$('cfgbody'),open=[...b.querySelectorAll('details[open]')].map(d=>d.dataset.cat);
 pmap?.m.remove();pmap=null;pLayer=null;
 b.innerHTML=CATS.map(([id,ic,keys])=>'<details class="panel cat" data-cat="'+id+'"'+(open.includes(id)||(!open.length&&id=='general')?' open':'')+'><summary>'+icon(ic)+'<span>'+t('cat_'+id)+'</span></summary><div class="cbody">'+keys.map(control).join('')+'</div></details>').join('');
 b.querySelectorAll('details').forEach(d=>d.addEventListener('toggle',()=>{if(d.open&&d.dataset.cat=='geo')placesMap()}));
 if(open.includes('geo'))placesMap()}
function configUI(){if(cur!='config'||!G||!SPEC)return;if(!isHost()||G.status!='lobby')return;const b=$('cfgbody');
 if(b._lg!==LG){b._lg=LG;buildConfig();b._h=null}
 for(const [id,,,when] of CATS)b.querySelector('[data-cat="'+id+'"]').hidden=!!when&&!when();
 b.querySelectorAll('[data-row]').forEach(e=>{const k=e.dataset.row;e.hidden=WHEN[k]?!WHEN[k]():false});
 b.querySelectorAll('[data-k]').forEach(e=>{const k=e.dataset.k;if(e==document.activeElement)return;const v=k=='max'?val('hunters')+val('hiders'):val(k);
  if(e.type=='checkbox')e.checked=!!v;else if(e.value!=String(v??''))e.value=v??''});
 const allowed=val('heroes')||[];b.querySelectorAll('[data-h]').forEach(e=>{const on=allowed.includes(e.dataset.h);e.classList.toggle('on',on);e.setAttribute('aria-pressed',on)});
 const c=b.querySelector('#hcount');if(c)c.textContent=allowed.length+'/10';
 $('cprev').innerHTML=summary();if(pmap&&!placing){const z=[G.lat,G.lng,G.radius].join();if(pmap.k!=z){pmap.k=z;pmap.set(G.lat,G.lng,G.radius);pmap.refresh(true)}}placesUI()}

// Aperçu des règles : le même dans la configuration et dans le salon
function summary(){const x=isX(),row=(k,v)=>'<div><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>',on=v=>t(v?'on':'offw');
 const host=P.find(p=>p.user_id==G.host);
 let h=row(t('mode'),t('opt_mode_'+val('mode')))+row(t('dur'),val('duration_min')+' min')+row(t('players'),P.length+' / '+(val('hunters')+val('hiders')))
  +row(t('hunters')+' · '+t('hiders'),val('hunters')+' · '+val('hiders'))+row(t('host'),host?.name||'-')+row(t('p_role_mode'),t('opt_role_mode_'+val('role_mode')))
  +(isP()?row(t('p_hero_mode'),t('opt_hero_mode_'+val('hero_mode'))):'')+row(t('p_radius'),fmt(val('radius')))+row(t('head'),val('head_start_sec')+' s')+row(t('p_diff'),t('opt_diff_'+val('diff')))
  +row(t('p_detect'),val('detect')?val('det_r')+' / '+val('det_l2')+' / '+val('det_l3')+' m':t('offw'))+row(t('p_missions'),on(val('missions')));
 if(x)h+=row(t('sum_x'),val('x_points_at')+' · '+(val('x_fakes')>1?val('x_drop_at')+' · ':'')+val('x_reveal_at')+' min')+row(t('p_x_base'),val('x_base')+' s');
 return '<div class="sum">'+h+'</div>'}

// ---------- Préréglages ----------
const BUILTIN={classic:{mode:'classic'},competitive:{mode:'powers',diff:'hard',det_count:false,f_hint:false,head_start_sec:60,pts_mult:150},
 quick:{mode:'powers',duration_min:12,head_start_sec:45,shrink_sec:150,m_time:150,cd_mult:50},extract:{mode:'extract',duration_min:30}};
const defaults=()=>Object.fromEntries(Object.entries(SPEC).filter(([k])=>!OWN.includes(k)).map(([k,s])=>[k,s.d]));
const snapshot=()=>Object.fromEntries([...Object.keys(SPEC),'heroes'].map(k=>[k,val(k)]));
async function loadPresets(){const {data}=await sb.from('presets').select();PRESETS=(data||[]).sort((a,b)=>a.name.localeCompare(b.name));presetsUI()}
function presetsUI(sel){const s=$('pres'),v=sel||s.value;
 s.innerHTML=Object.keys(BUILTIN).map(k=>'<option value="b:'+k+'">'+esc(t('pre_'+k))+'</option>').join('')
  +(PRESETS.length?'<optgroup label="'+esc(t('pre_mine'))+'">'+PRESETS.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('')+'</optgroup>':'');
 if([...s.options].some(o=>o.value==v))s.value=v;presetButtons()}
function presetButtons(){const own=!$('pres').value.startsWith('b:');document.querySelectorAll('#presbox .own').forEach(b=>b.disabled=!own)}
async function applyData(data){await flush();pending={...data};const ok=await flush();if(ok)toast(t('pre_loaded'),2500,'check')}
function loadPreset(){const v=$('pres').value;
 if(v.startsWith('b:'))return applyData({...defaults(),...BUILTIN[v.slice(2)]});
 const p=PRESETS.find(p=>p.id==v);if(p)applyData(p.data)}
async function resetDefaults(){if(confirm(t('pre_reset_ask')))await applyData({...defaults(),heroes:Object.keys(CH)})}
async function savePreset(mode){await flush();const p=PRESETS.find(p=>p.id==$('pres').value);if(mode!='new'&&!p)return;
 let name=p?.name;if(mode!='update'){name=(prompt(t('pre_name'),mode=='rename'?p.name:t('pre_custom'))||'').trim();if(!name)return}
 const {data,error}=await sb.rpc('preset_save',{p_id:mode=='new'?null:p.id,p_name:name,p_data:mode=='rename'?null:snapshot()});
 if(error)return toast(t(error.message),4000,'alert');toast(t('pre_saved'),2500,'check');await loadPresets();presetsUI(data)}
async function deletePreset(){const p=PRESETS.find(p=>p.id==$('pres').value);if(!p||!confirm(t('pre_del_ask')+' '+p.name+' ?'))return;
 await sb.rpc('preset_del',{p_id:p.id});await loadPresets()}

// ---------- Zone et lieux ----------
async function loadPlaces(){const {data}=await sb.from('objectives').select().eq('game_id',gid);PLACES=data||[];placesUI();drawPlaces();refreshErrors()}
function placesMap(){if(pmap||!$('pmap'))return pmap?.refresh(true);
 pmap=zoneEditor('pmap',live=>{if(!live)saveZone()});pmap.set(G.lat,G.lng,G.radius);pmap.k=[G.lat,G.lng,G.radius].join();pmap.refresh(true);
 pmap.m.on('click',e=>{if(placing)addPlace(placing,e.latlng.lat,e.latlng.lng)});pmap.editable(!placing);drawPlaces()}
async function saveZone(){const z=pmap.get();const {error}=await sb.rpc('update_game',{p_game:gid,p_lat:z.lat,p_lng:z.lng,p_radius:z.radius,p_hunters:G.hunters,p_hiders:G.hiders});
 if(error)toast(t(error.message),4000,'alert');pmap.k=null;await load();configUI();loadPlaces()}
const PK={obj:['flag','#2eff6a'],exit:['exit','#ff9d00'],ban:['stop','#ff2a2a']};
function drawPlaces(){if(!pmap)return;pLayer?.remove();pLayer=L.layerGroup().addTo(pmap.m);
 for(const p of PLACES){const k=p.kind||'obj';if(k=='exit'&&!isX())continue;const [ic,color]=PK[k];
  if(k=='ban')L.circle([p.lat,p.lng],{radius:p.r,color,weight:2,fillOpacity:.3,interactive:false}).addTo(pLayer);
  L.marker([p.lat,p.lng],{title:t('del'),icon:L.divIcon({className:'gm pl-'+k,html:icon(ic),iconSize:[30,30],iconAnchor:[15,15]})}).on('click',()=>delPlace(p)).addTo(pLayer)}}
function placesUI(){const e=$('places');if(!e)return;const n=k=>PLACES.filter(p=>(p.kind||'obj')==k).length;
 const kinds=['obj',...(isX()?['exit']:[]),'ban'];if(!kinds.includes(placing))placing=null;
 put(e,'<p class="hint">'+t('places_help')+'</p><div class="chips">'+kinds.map(k=>'<button type="button" class="chip'+(placing==k?' on':'')+'" aria-pressed="'+(placing==k)+'" onclick="setPlacing(\''+k+'\')">'+icon(PK[k][0])+t('pk_'+k)+' · '+n(k)+'</button>').join('')+'</div>'
  +(placing=='ban'?'<label class="fld"><b>'+t('p_banr')+' (m)</b><input type="range" min="15" max="200" step="5" value="'+banR+'" oninput="banR=+this.value;this.nextElementSibling.textContent=banR"><output>'+banR+'</output></label>':'')
  +(placing?'<p class="hint warn">'+t('tap_place')+'</p>':'')
  +'<button type="button" class="sm" onclick="suggestPlaces()">'+icon('search')+t('suggest')+'</button><p class="hint">'+t('suggest_note')+'</p>'
  +(PLACES.length?'<button type="button" class="link" onclick="clearPlaces()">'+t('clear_places')+'</button>':''))}
function setPlacing(k){placing=placing==k?null:k;placesUI();pmap?.editable(!placing);drawPlaces()}
async function addPlace(kind,lat,lng){const {error}=kind=='ban'?await sb.rpc('ban_add',{p_game:gid,p_lat:lat,p_lng:lng,p_r:banR}):await sb.rpc(kind+'_add',{p_game:gid,p_lat:lat,p_lng:lng});
 if(error)toast(t(error.message),4000,'alert');else navigator.vibrate?.(40);await loadPlaces();return !error}
async function delPlace(p){if(!confirm(t('del_place')))return;await sb.rpc('obj_del',{p_game:gid,p_id:p.id});loadPlaces()}
async function clearPlaces(){if(!confirm(t('clear_places')+' ?'))return;for(const p of PLACES)await sb.rpc('obj_del',{p_game:gid,p_id:p.id});loadPlaces()}

// Lieux publics connus d'OpenStreetMap (parcs, places, bancs, fontaines…) : proposés, à vérifier par l'organisateur
const OSM=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
async function publicPlaces(lat,lng,r){const a='(around:'+Math.round(r)+','+lat+','+lng+')',open='["access"!~"^(private|no|customers)$"]';
 const q='[out:json][timeout:20];(nwr'+a+'["leisure"~"^(park|playground|garden)$"]'+open+';node'+a+'["amenity"~"^(bench|drinking_water|fountain)$"]'+open+';nwr'+a+'["tourism"~"^(artwork|viewpoint|information)$"]'+open+';way'+a+'["place"="square"];);out center 200;';
 for(const url of OSM){try{const c=new AbortController(),to=setTimeout(()=>c.abort(),15000);
   const res=await fetch(url,{method:'POST',body:new URLSearchParams({data:q}),signal:c.signal});clearTimeout(to);if(!res.ok)continue;
   const j=await res.json();if(j.remark&&!j.elements?.length)continue;return (j.elements||[]).map(e=>({lat:e.lat??e.center?.lat,lng:e.lon??e.center?.lon})).filter(p=>p.lat)}catch{}}
 return nominatimPlaces(lat,lng,r)}
// Secours : la recherche d’OpenStreetMap (celle des villes), une requête par seconde au maximum
async function nominatimPlaces(lat,lng,r){const dy=r/111320,dx=dy/Math.cos(lat*Math.PI/180),box=[lng-dx,lat+dy,lng+dx,lat-dy].join(),out=[];let answered=false;
 for(const q of ['park','playground','garden','fountain','bench']){try{const res=await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=40&bounded=1&viewbox='+box+'&q='+q);
   if(res.ok){answered=true;for(const p of await res.json())if(['leisure','amenity','tourism','place'].includes(p.class))out.push({lat:+p.lat,lng:+p.lon})}}catch{}
  await new Promise(done=>setTimeout(done,1100))}
 return answered?out:null}
let searching=false;
async function suggestPlaces(){if(searching||!confirm(t('suggest_ask')))return;searching=true;toast(t('searching'),30000,'search');
 try{await loadPlaces();const all=await publicPlaces(G.lat,G.lng,G.radius);
  if(!all)return toast(t('osm_down'),6000,'alert');
  all.sort(()=>Math.random()-.5);const of=k=>PLACES.filter(p=>(p.kind||'obj')==k),bans=of('ban');let added=0;
  const fill=async(kind,want,max,gap)=>{const have=of(kind).map(p=>[p.lat,p.lng]);
   for(const p of all){if(have.length>=want)break;
    if(dist(G.lat,G.lng,p.lat,p.lng)>max||bans.some(b=>dist(b.lat,b.lng,p.lat,p.lng)<=b.r)||have.some(h=>dist(h[0],h[1],p.lat,p.lng)<gap))continue;
    const {error}=await sb.rpc(kind+'_add',{p_game:gid,p_lat:p.lat,p_lng:p.lng});if(!error){have.push([p.lat,p.lng]);added++}}};
  await fill('obj',6,G.radius*.95,40);if(G.extract)await fill('exit',Math.min(8,val('x_fakes')+2),G.radius*.68,70);
  await loadPlaces();toast(added?added+' '+t('suggested'):t('osm_none'),6000,added?'check':'alert')}
 finally{searching=false}}

// ---------- Événements de l'écran ----------
$('cfgbody').addEventListener('input',e=>{const el=e.target;if(el.type=='range'&&el.dataset.k)el.nextElementSibling.value=el.value});
$('cfgbody').addEventListener('change',e=>{const el=e.target,k=el.dataset.k;if(!k)return;
 if(el.type=='checkbox')return commit(k,el.checked);
 if(k=='name')return el.value.trim()&&commit(k,el.value.trim());
 if(el.tagName=='SELECT'){el.blur();return commit(k,el.value)}
 const n=Math.round(+el.value);if(el.value===''||!isFinite(n))return el.blur(),configUI();
 const v=Math.min(+el.max,Math.max(+el.min,n));el.blur();if(el.type=='number')el.value=v;commit(k,v)});
$('cfgbody').addEventListener('click',e=>{const b=e.target.closest('[data-h]');if(!b)return;
 const list=val('heroes'),h=b.dataset.h,next=list.includes(h)?list.filter(x=>x!=h):[...list,h];
 if(next.length<2)return toast(t('two_heroes'),3000,'alert');commit('heroes',next)});
