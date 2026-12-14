// Les 10 personnages : dessins, fiches, choix dans le salon, présentation au lancement.
let preview=null;

// Chaque personnage a sa silhouette : coiffe, visage et accessoire propres
// Portraits : images/h/<clé>.webp (tête) et <clé>-full.webp (corps entier)
const pic=(k,full)=>'images/h/'+k+(full?'-full':'')+'.webp?v=1';
function avatar(k){return '<img class="av" src="'+pic(k)+'" alt="" width="360" height="450">'}

// Fiche d'un pouvoir : textes et conditions réelles (celles que le serveur applique)
function condition(a,slot){const g=cur=='codex'?{}:G||{};if(a=='camera'||a=='alarm')return t('sentrycond').replace('{n}',g.cam_points||3).replace('{d}',mm(g.cam_duration||300)).replace('{c}',mm(g.cam_cooldown||60));
 const uses=g.cfg?.ult_uses||1;return slot?(uses>1?t('ntimes').replace('{n}',uses):t('once')):t('reload')+' '+mm(cooldown(a,g))}
const cooldown=(a,g=G)=>(CD[a]||180)*(g?.cfg?.cd_mult||100)/100;
const power=(a,slot)=>'<p><b>'+icon(a)+' '+an(a)+'</b><em>'+condition(a,slot)+'</em><small>'+ad(a)+'</small></p>';
function heroCard(k){const v=CH[k],col=(h,l)=>'<div class="side '+h+'"><h4>'+l+'</h4>'+v[h].map(power).join('')+'</div>';
 return '<div class="cc" style="--c:'+v.c+'">'+avatar(k)+'<h3>'+v.n+'</h3><p class="tg">'+t('d_'+k)+'</p><div class="two">'+col('h',t('hr'))+col('x',t('xr'))+'</div></div>'}
function codex(){$('cgrid').innerHTML=Object.keys(CH).map(heroCard).join('')}

// ---------- Choix dans le salon (la réservation est faite et vérifiée par le serveur) ----------
function pickerUI(){const on=G.mode=='powers';$('herobox').style.display=on?'block':'none';if(!on)return;
 const hm=rule('hero_mode'),allowed=rule('heroes'),row=$('heroes'),owner=k=>P.find(p=>p.hero==k);
 // Attribution au hasard ou par l'organisateur : rien à choisir ici
 $('hnote').textContent=t(hm=='random'?'hm_random':hm=='host'?'hm_host':rule('hero_change')?'rnd':'hm_locked');
 row.style.display=$('hprev').style.display=hm=='choice'?'':'none';if(hm!='choice')return;
 if(!row.children.length)for(const [k,v] of Object.entries(CH)){const b=document.createElement('button');b.type='button';b.dataset.k=k;b.style.setProperty('--c',v.c);b.innerHTML=avatar(k)+'<b>'+v.n+'</b><small></small>';b.onclick=()=>{preview=k;pickerUI()};row.append(b)}
 preview=allowed.includes(preview)?preview:allowed.includes(me.hero)?me.hero:allowed[0];
 for(const b of row.children){const k=b.dataset.k,o=owner(k),cls='hcard'+(k==preview?' look':'')+(o?(o.id==me.id?' mine':' taken'):'');
  if(b.className!=cls)b.className=cls;b.hidden=!allowed.includes(k);const s=o?(o.id==me.id?t('yours'):o.name):t('free');if(b.lastChild.textContent!=s)b.lastChild.textContent=s}
 const o=owner(preview),mine=o&&o.id==me.id,locked=!rule('hero_change')&&me.hero;
 put($('hprev'),heroCard(preview)+'<button class="cta '+(mine?'done':'red')+'" '+((o&&!mine)||locked?'disabled':'')+' onclick="pickHero()">'+esc(locked?t(mine?'yours':'hm_locked'):mine?t('release'):o?t('takenby')+' '+o.name:t('choose'))+'</button>')}
async function pickHero(){const k=preview,mine=me.hero==k;const {data,error}=await sb.rpc('pick_hero',{p_game:gid,p_hero:mine?null:k});
 if(error)return toast(t(error.message));if(data===false)toast(t('justtaken'),3000,'alert');else if(!mine){fx(null,CH[k].e);navigator.vibrate?.(60)}load()}

// ---------- Présentation au lancement ----------
function reveal(){if(G.mode!='powers'||!me.hero)return;const v=CH[me.hero],h=me.role=='hunter',e=$('reveal'),src=pic(me.hero,1);
 e.style.setProperty('--c',v.c);
 // Le personnage, l'objectif selon le rôle, puis ses deux pouvoirs ; le bouton reste toujours visible
 e.innerHTML='<div class="rv"><div class="rhero"><img class="rbg" src="'+src+'" alt=""><img class="rfull" src="'+src+'" alt=""></div>'
  +'<p class="pill'+(h?'':' x')+'">'+t(h?'hr':'xr')+'</p><h2>'+v.n+'</h2><p class="tg">'+t('d_'+me.hero)+'</p>'
  +'<div class="rgoal"><h4>'+icon('target')+' '+t('rv_goal')+'</h4><p>'+t(h?'rv_hunter':G.extract?'rv_escape':'rv_hider')+'</p></div>'
  +v[h?'h':'x'].map((a,i)=>'<div class="rpw'+(i?' ult':'')+'"><span class="ri">'+icon(a)+'</span><div><b>'+an(a)+'</b><em>'+(i?t('rv_ult')+' · ':'')+condition(a,i)+'</em><small>'+ad(a)+'</small></div></div>').join('')
  +'<small class="hint">'+t('rv_how')+(h?' '+t('hunterwait'):'')+'</small><div class="rgo"><button class="red cta">'+t('letsgo')+'</button><i></i></div></div>';
 e.style.display='block';e.scrollTop=0;const close=()=>{e.style.display='none';clearTimeout(e.t)};e.querySelector('button').onclick=close;e.t=setTimeout(close,30000)}
