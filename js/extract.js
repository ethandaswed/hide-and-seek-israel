// Sons et vibrations, détection des chasseurs, discrétion des fugitifs, mode Extraction.
// Le serveur décide de tout : ici on affiche seulement ce qu'il autorise ce joueur à savoir.

// ---------- Sons et vibrations (désactivables) ----------
const prefs={snd:localStorage.snd!='0',vib:localStorage.vib!='0'};
const rawVib=navigator.vibrate?.bind(navigator);
if(rawVib)navigator.vibrate=p=>prefs.vib&&rawVib(p);
let actx;addEventListener('pointerdown',()=>{try{actx||=new AudioContext();actx.resume()}catch{}});
const SOUNDS={near1:[[440,.12]],near2:[[660,.1],[660,.1]],near3:[[880,.09],[1180,.09],[880,.09],[1180,.09]],alert:[[520,.22],[390,.22],[520,.22]],point:[[520,.1],[780,.18]],gone:[[500,.14],[300,.26]],win:[[523,.11],[659,.11],[784,.11],[1047,.3]]};
function sound(n){sound.last=n;if(!prefs.snd||!actx)return;let at=actx.currentTime;
 for(const [f,d] of SOUNDS[n]){const o=actx.createOscillator(),v=actx.createGain();o.type=n=='near1'?'sine':'triangle';o.frequency.value=f;v.gain.setValueAtTime(n=='near1'?.07:.2,at);v.gain.exponentialRampToValueAtTime(.001,at+d);o.connect(v).connect(actx.destination);o.start(at);o.stop(at+d);at+=d+.04}}
function prefUI(){for(const [id,k] of [['psnd','snd'],['pvib','vib']]){$(id).classList.toggle('off',!prefs[k]);$(id).setAttribute('aria-pressed',prefs[k])}}
function togglePref(k){prefs[k]=!prefs[k];localStorage[k]=prefs[k]?'1':'0';prefUI();if(prefs[k])k=='snd'?sound('point'):navigator.vibrate?.(80)}

// Grand message animé
function banner(msg,ic){const e=$('banner');e.innerHTML=icon(ic)+'<b></b>';e.lastChild.textContent=msg;e.className='';void e.offsetWidth;e.className='on';clearTimeout(e.t);e.t=setTimeout(()=>e.className='',4200)}

// ---------- Détection : réservée aux chasseurs, sans position ni direction ----------
let lastDet=0,detPeak=0,detAt=0;
function detectLoop(z){const on=G.detect&&me.role=='hunter'&&me.alive&&z.el>=G.head_start_sec;
 if(!on){detPeak=0;put($('detect'),'');$('detect').className='';$('game').classList.remove('threat');return}
 if(Date.now()-lastDet>2500){lastDet=Date.now();sb.rpc('detect',{p_game:gid}).then(({data,error})=>{if(!error&&data&&me.role=='hunter')onDetect(data)})}}
function onDetect(d){const lvl=d.level||0,e=$('detect');
 // Anti-spam : on ne prévient que si la menace monte, ou si elle dure depuis 30 s
 if(lvl&&(lvl>detPeak||Date.now()-detAt>(rule('det_every')||30)*1000)){detPeak=lvl;detAt=Date.now();
  if(rule('det_notif')!==false&&(lvl==3||$('toast').style.display!='flex'))toast(t('det'+lvl),3500,'target');
  if(rule('det_sound')!==false)sound('near'+lvl);if(rule('det_vib')!==false)navigator.vibrate?.([[80],[160,80,160],[400,100,400,100,600]][lvl-1])}
 else if(lvl<detPeak&&Date.now()-detAt>15000)detPeak=lvl;
 e.className='l'+lvl;$('game').classList.toggle('threat',lvl==3);
 put(e,lvl?'<i class="ping"></i><div><b>'+t('det'+lvl)+'</b><small>'+(d.count!=null?d.count+' '+t(d.count>1?'fugm':'fug1')+' · ':'')+t('threat')+' : '+t('lvl'+lvl)+'</small></div>'
  :'<i class="ping"></i><div><small>'+t(d.off?'detoff':'detnone')+'</small></div>')}

// ---------- Discrétion : chaque mission réduit la distance à laquelle on est détecté ----------
const detR=m=>rule('disc')===false?G.det_r:Math.min(G.det_r,Math.max(rule('det_min')||25,Math.round(G.det_r*(1-(rule('disc_step')||20)/100*Math.floor(Math.max(0,m)/(rule('disc_every')||1))))));
let prevM=null;
function discretionUI(){const e=$('disc');if(!G.detect||rule('disc')===false||me.role!='hider'||!me.alive){put(e,'');return}
 const every=rule('disc_every')||1,max=Math.max(0,Math.ceil((G.det_r-(rule('det_min')||25))/(G.det_r*(rule('disc_step')||20)/100))),m=me.missions+(me.bonus||0),l=Math.min(max,Math.floor(Math.max(0,m)/every));
 if(prevM!=null&&m>prevM&&detR(m)<detR(prevM))setTimeout(()=>{toast(t('discup').replace('{m}',detR(m)),5000,'eye-off');fx('eye-off')},2500);
 prevM=m;
 put(e,'<div class="disc"><div class="mh">'+icon('eye-off')+'<b>'+t('discretion')+' '+l+'/'+max+'</b><span class="rew">'+detR(m)+' m</span></div><div class="bar"><i style="width:'+(max?100*l/max:0)+'%"></i></div><small>'+me.missions+' '+t('mdone')+' · '+(l<max?t('nextup')+' '+detR((l+1)*every)+' m':t('maxdisc'))+'</small></div>')}

// ---------- Mode Extraction ----------
// Les rendez-vous de la partie : apparition, suppressions des faux points, révélation
function xEvents(){const c=G.cfg||{},a=(c.x_points_at||12)*60,d=(c.x_drop_at||20)*60,r=(c.x_reveal_at||25)*60,n=c.x_fakes||2;
 const drops=[];for(let i=0;i<n-1;i++)drops.push([Math.round(d+(r-d)*i/(n-1)),'xn_drop']);
 return [[a,'xn_points'],...drops,[r,'xn_reveal'],[G.duration_min*60,'xn_end']]}
let X=null,lastX=0,xPhase=null,xTrying=0,xAlertAt=0,xAll={},xMarks={},xLayer;
function xLoop(z){if(!G.extract){put($('xpanel'),'');put($('xalert'),'');return}
 if(Date.now()-lastX>(X?.try?1000:2500)){lastX=Date.now();sb.rpc('x_sync',{p_game:gid}).then(({data,error})=>{if(!error&&data)onX(data)})}
 const ev=xEvents(),[at,label]=ev.find(([s])=>z.el<s)||ev[ev.length-1];$('nxl').textContent=t(label);$('nx2').textContent=mm(at-z.el);$('nx2').parentNode.classList.toggle('soon',at-z.el<=30);
 xPanel()}
function onX(d){const was=X;X=d;
 if(xPhase!=null&&d.phase==xPhase&&d.phase<3&&was&&d.points.length<was.points.length){banner(t('xe_drop'),'alert');sound('gone');navigator.vibrate?.([300,100,300])}
 if(xPhase!=null&&d.phase>xPhase){banner(t(['','xe_points','xe_drop','xe_reveal'][d.phase]),d.phase==2?'alert':'exit');sound(d.phase==2?'gone':'point');navigator.vibrate?.([300,100,300])}
 xPhase=d.phase;d.points.forEach(p=>xAll[p.id]=p);drawExits();
 if(me.role=='hunter'){const n=d.trying||0;if(n>xTrying&&Date.now()-xAlertAt>8000){xAlertAt=Date.now();banner(t(n>1?'xa_many':'xa_one'),'alert');sound('alert');navigator.vibrate?.([500,150,500,150,500])}xTrying=n;
  put($('xalert'),n?'<div class="xa">'+icon('alert')+'<div><b>'+t(n>1?'xa_many':'xa_one')+'</b><small>'+n+' '+t(n>1?'fugm':'fug1')+'</small></div></div>':'')}
 if(d.broke)toast(t('xbroke'),4000,'alert');
 if(d.done&&was&&!was.done){fx('exit');sound('win');fx3d.celebrate(true);load()}
 xPanel()}

// Les points ont tous la même apparence ; le vrai n'est mis en avant que quand il reste seul
function drawExits(){if(!gm)return;xLayer||=L.layerGroup().addTo(gm);const ids=X.points.map(p=>p.id);
 for(const id in xMarks)if(!ids.includes(id)){const m=xMarks[id];delete xMarks[id];m.c.remove();m.m.getElement()?.classList.add('gone');setTimeout(()=>m.m.remove(),900)}
 for(const p of X.points){if(!xMarks[p.id])xMarks[p.id]={c:L.circle([p.lat,p.lng],{radius:rule('x_dist')||25,color:'#ff9d00',weight:3,fillOpacity:.2,interactive:false}).addTo(xLayer),
   m:L.marker([p.lat,p.lng],{interactive:false,zIndexOffset:500,icon:L.divIcon({className:'xm',html:'<b>'+icon('exit')+p.id+'</b>',iconSize:[44,44],iconAnchor:[22,22]})}).addTo(xLayer)};
  xMarks[p.id].m.getElement()?.classList.toggle('real',X.phase==3)}}

// Ce que les indices du joueur permettent d'écarter
function ruledOut(p){const all=Object.values(xAll),three=all.length==(rule('x_fakes')||2)+1,far=q=>dist(q.lat,q.lng,G.lat,G.lng);
 return X.clues.some(c=>{const yes=c.v=='true';
  if(c.k=='ns')return(p.lat>G.lat?'n':'s')!=c.v;
  if(c.k=='ew')return(p.lng>G.lng?'e':'w')!=c.v;
  if(c.k=='dist')return Math.abs(far(p)-c.v)>(rule('clue_level')=='hard'?55:30);
  if(c.k=='not')return p.id==c.v;
  if(!three)return false;
  if(c.k=='north')return(p.lat>=Math.max(...all.map(q=>q.lat)))!=yes;
  if(c.k=='east')return(p.lng>=Math.max(...all.map(q=>q.lng)))!=yes;
  return all.every(q=>far(p)<=far(q))!=yes})}
const clueText=c=>(T['cl_'+c.k+'_'+c.v]?t('cl_'+c.k+'_'+c.v):t('cl_'+c.k).replace('{v}',c.v));

// Le panneau n'est reconstruit que si son contenu change : le bouton reste sous le doigt
function xPanel(){const e=$('xpanel');if(!G.extract||!X||me.role!='hider'){put(e,'');e._k=null;return}
 if(!me.alive){put(e,X.done?'<div class="xp ok">'+icon('exit')+'<b>'+t('youescaped')+'</b></div>':'');e._k=null;return}
 const key=JSON.stringify([X.phase,X.clues,X.here,!!X.try,X.points.map(p=>p.id),LG,G.cfg]);
 if(e._k!==key){e._k=key;e._h=null;
  const pts=X.phase?['A','B','C','D','E'].slice(0,(rule('x_fakes')||2)+1).map(id=>{const p=X.points.find(q=>q.id==id),out=p&&ruledOut(p);
    return '<span class="'+(!p?'del':X.phase==3?'real':out?'out':'')+'">'+id+'<small>'+t(!p?'x_del':X.phase==3?'x_real':out?'x_out':'x_maybe')+'</small></span>'}).join(''):'';
  e.innerHTML='<div class="xp"><div class="mh">'+icon('exit')+'<b>'+t('m_x')+'</b><span class="rew">'+X.clues.length+'/'+(rule('clue_max')??7)+' '+t('clues')+'</span></div>'
   +(X.phase?'<div class="xpts">'+pts+'</div>':'<p>'+t('x_nopoint')+'</p>')
   +'<ul>'+X.clues.map(c=>'<li>'+icon(c.shared?'users':'solo')+clueText(c)+'</li>').join('')+'</ul>'
   +'<small class="md">'+Math.max(0,(rule('clue_max')??7)-X.clues.length)+' '+t('x_unknown')+' · '+t('x_how')+'</small>'
   +(X.try?'<div class="bar big2"><i></i></div><p class="xl"></p>':X.here?'<button class="red act xgo">'+icon('exit')+t('x_start')+'</button><p class="xl"></p>':'')+'</div>';
  e.querySelector('.xgo')?.addEventListener('click',xStart)}
 if(X.try){e.querySelector('.bar i').style.width=Math.min(100,X.try.progress*100)+'%';e.querySelector('.xl').textContent=X.try.paused?t('xpaused'):X.try.short?t('xshort').replace('{n}',X.try.short):Math.ceil((1-X.try.progress)*X.try.need)+' s · '+X.present+' '+t('inzone')}
 else if(X.here)e.querySelector('.xl').textContent=X.present+' '+t('inzone')}
async function xStart(){const {data,error}=await sb.rpc('x_start',{p_game:gid});if(error)return toast(t(error.message),4000,'alert');if(data.fail)return toast(t(data.fail),4000,'alert');
 toast(t('x_going'),3000,'exit');sound('point');navigator.vibrate?.(100);lastX=0}
