// Surveillance de la Sentinelle : points enregistrés, une seule caméra active à la fois.
let POINTS=[],sentryLayer,tool=null,toolTimer,toolMap,toolLayer;
const rows=async table=>(await sb.from(table).select().eq('game_id',gid)).data||[];

// ---------- En partie ----------
const isSentry=()=>G.mode=='powers'&&me.hero=='sentinelle';
async function loadSentry(){POINTS=isSentry()?await rows('sentry_points'):[];POINTS.sort((a,b)=>a.created_at<b.created_at?-1:1);drawSentry()}
function drawSentry(){if(!gm)return;sentryLayer?.remove();sentryLayer=L.layerGroup().addTo(gm);
 POINTS.forEach((p,i)=>L.marker([p.lat,p.lng],{icon:L.divIcon({className:'gm pt',html:'<b>'+(i+1)+'</b>',iconSize:[30,30],iconAnchor:[15,15]})}).bindTooltip(t('point')+' '+(i+1)).addTo(sentryLayer))}
const myCam=()=>TRAPS.find(x=>x.owner==me.id&&(x.kind=='camera'||x.kind=='alarm')&&until(x.expires_at)>0);

// Fenêtre de caméra : radar des détections autour de l'objectif
function radar(v){const dots=(v.blips||[]).map(b=>'<circle class="blip" cx="'+(50+b.x/v.r*44).toFixed(1)+'" cy="'+(50-b.y/v.r*44).toFixed(1)+'" r="3.5"/>').join('');
 return '<div class="feed"><svg viewBox="0 0 100 100" role="img" aria-label="'+t('camview')+'"><g class="rings"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="31"/><circle cx="50" cy="50" r="15"/><path d="M50 4v92M4 50h92"/></g><path class="beam" d="M50 50 50 4A46 46 0 0 1 82 17z"/>'+dots+'</svg><span class="rec">● '+mm(until(v.until))+'</span><b>'+(v.count?v.count+' '+t('near'):t('nobody'))+'</b></div>'}

async function openTool(){if(G.status!='running')return;tool={view:null};$('tool').style.display='flex';$('toolbody')._h=null;clearInterval(toolTimer);
 await loadSentry();await refreshTool();toolTimer=setInterval(refreshTool,2500);
 $('toolmap').style.display='block';if(!toolMap)toolMap=map('toolmap',{zoomControl:false,attributionControl:false});setTimeout(()=>{toolMap.invalidateSize();drawToolMap(true)},80)}
function closeTool(){tool=null;clearInterval(toolTimer);$('tool').style.display='none'}
async function refreshTool(){if(!tool)return;
 if(G.status!='running'||!me.alive)return closeTool();
 const {data}=await sb.rpc('sentry_view',{p_game:gid});if(!tool)return;tool.view=data;
 toolUI()}
function drawToolMap(fit){if(!toolMap||!tool)return;if(toolLayer)toolLayer.remove();toolLayer=L.layerGroup().addTo(toolMap);const all=[];
 POINTS.forEach((p,i)=>{all.push([p.lat,p.lng]);L.marker([p.lat,p.lng],{icon:L.divIcon({className:'gm pt'+(tool.view?.point==p.id?' live':''),html:'<b>'+(i+1)+'</b>',iconSize:[30,30],iconAnchor:[15,15]})}).on('click',()=>camOn(p.id)).addTo(toolLayer);
  if(tool.view?.point==p.id)L.circle([p.lat,p.lng],{radius:tool.view.r,color:'#00d4ff',fillOpacity:.15}).addTo(toolLayer)});
 if(pos){all.push([pos.lat,pos.lng]);L.circleMarker([pos.lat,pos.lng],{radius:7,color:'#fff',fillColor:'#2a8cff',fillOpacity:1}).addTo(toolLayer)}
 if(fit)all.length>1?toolMap.fitBounds(all,{padding:[30,30],maxZoom:17}):toolMap.setView(all[0]||[G.lat,G.lng],16)}
function toolUI(){if(!tool)return;const max=G.cam_points||3,wait=until(me.cam_ready_at),v=tool.view;
  const h='<h2>'+icon('camera')+' '+t('sentry')+'</h2><p class="hint">'+t('points')+' : <b>'+POINTS.length+'/'+max+'</b> · '+t('left2')+' '+(max-POINTS.length)+'</p>'
   +'<button class="red" onclick="addPoint()"'+(POINTS.length>=max?' disabled':'')+'>'+icon('pin')+t('addpoint')+'</button>'
   +(v?radar(v):'<p class="off">'+t(until(me.hack_until)>0?'e_hack':'camoff')+'</p>')
   +POINTS.map((p,i)=>{const on=v?.point==p.id;return '<div class="gi'+(on?' on':'')+'"><b class="n">'+(i+1)+'</b><span>'+t('point')+' '+(i+1)+'<small>'+(pos?fmt(dist(pos.lat,pos.lng,p.lat,p.lng)):'')+(on?' · '+t('watching'):'')+'</small></span>'
     +(on?'<button class="chip hunter" onclick="camOff()">'+t('camstop')+'</button>':'<button class="chip" onclick="camOn(\''+p.id+'\')"'+(wait>0?' disabled':'')+'>'+(wait>0?mm(wait):t('camstart'))+'</button>')+'</div>'}).join('')
   +'<p class="hint">'+condition('camera')+'</p>';
 put($('toolbody'),h);drawToolMap()}
const toolFail=(data,error)=>{if(error){toast(t(ERR[error.message]||error.message),4000,'alert');return true}if(data?.fail){toast(t(data.fail),4000,'alert');return true}return false};
async function addPoint(){const {data,error}=await sb.rpc('sentry_add',{p_game:gid});if(toolFail(data,error))return;toast(t('pointsaved'),3000,'pin');navigator.vibrate?.(60);await loadSentry();refreshTool();drawToolMap(true)}
async function camOn(id){const {data,error}=await sb.rpc('sentry_on',{p_game:gid,p_point:id});if(toolFail(data,error))return;me.cam_ready_at=new Date(now()+(G.cam_cooldown||60)*1000).toISOString();fx('camera');toast(t('camon'),3000,'camera');await load();refreshTool()}
async function camOff(){await sb.rpc('sentry_off',{p_game:gid});toast(t('camoffmsg'),3000,'camera');await load();refreshTool()}
