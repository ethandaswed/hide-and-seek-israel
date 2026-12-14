// Les 10 personnages : dessins, fiches, choix dans le salon, présentation au lancement.
let preview=null;

// Chaque personnage a sa silhouette : coiffe, visage et accessoire propres
const ART={
 sentinelle:c=>'<circle cx="50" cy="42" r="20" fill="#1b1b22" stroke="'+c+'" stroke-width="2"/><circle cx="50" cy="42" r="11" fill="#06060a" stroke="'+c+'" stroke-width="3"/><circle cx="50" cy="42" r="4" fill="'+c+'"/><circle cx="53" cy="39" r="1.5" fill="#fff"/><path d="M64 28 76 13" stroke="'+c+'" stroke-width="2"/><circle cx="77" cy="12" r="3.5" fill="'+c+'"/>',
 spectre:c=>'<path d="M25 66c-6-32 6-52 25-52s31 20 25 52c-8-7-14-9-25-9s-17 2-25 9z" fill="#23232c" stroke="'+c+'" stroke-width="2"/><ellipse cx="50" cy="42" rx="15" ry="18" fill="#050507"/><path d="M40 40l7 3M60 40l-7 3" stroke="'+c+'" stroke-width="3" stroke-linecap="round"/>',
 eclaireur:c=>'<circle cx="50" cy="43" r="19" fill="#c99a7a"/><path d="M29 34c2-24 40-24 42 0l11 3v4H29z" fill="'+c+'"/><g fill="#101015" stroke="'+c+'" stroke-width="3"><circle cx="41" cy="46" r="8"/><circle cx="59" cy="46" r="8"/></g><path d="M38 43h3M56 43h3" stroke="#fff" stroke-width="2"/>',
 leurre:c=>'<path d="M30 24h40v20c0 14-10 24-20 24S30 58 30 44z" fill="#f1ece4"/><path d="M50 24h20v20c0 14-10 24-20 24z" fill="'+c+'"/><path d="M37 39q5-6 10 0M53 39q5-6 10 0" stroke="#111" stroke-width="2.5" fill="none"/><path d="M39 53q11 9 22-1" stroke="#111" stroke-width="2.5" fill="none"/>',
 lievre:c=>'<g fill="#2a2a33" stroke="'+c+'" stroke-width="2"><ellipse cx="39" cy="18" rx="6" ry="17" transform="rotate(-10 39 18)"/><ellipse cx="61" cy="18" rx="6" ry="17" transform="rotate(10 61 18)"/></g><circle cx="50" cy="45" r="19" fill="#1b1b22" stroke="'+c+'" stroke-width="2"/><path d="M32 39h36v8H32z" fill="'+c+'"/><path d="M46 56h8l-4 4zM30 55l12 2M30 61l12-1M70 55l-12 2M70 61l-12-1" stroke="#fff" stroke-width="1.5" fill="#fff"/>',
 artificier:c=>'<circle cx="50" cy="44" r="19" fill="#c99a7a"/><path d="M28 42c0-31 44-31 44 0v3H28z" fill="'+c+'"/><rect x="31" y="42" width="38" height="11" rx="5" fill="#101015" stroke="#ffd400" stroke-width="2"/><path d="M50 19c0-9 10-4 14-12" stroke="#ddd" stroke-width="2" fill="none"/><path d="M65 1l2 5 5 1-4 3 1 5-4-3-5 2 2-5-3-4h5z" fill="#ffd400"/>',
 gardien:c=>'<path d="M29 20h42v27c0 11-9 17-21 22-12-5-21-11-21-22z" fill="#b9c2cc" stroke="'+c+'" stroke-width="2"/><path d="M46 8h8v24h-8z" fill="'+c+'"/><path d="M34 40h13v5H34zM53 40h13v5H53zM48 48h4v14h-4z" fill="#15151a"/><path d="M50 72l13 4v9c0 7-6 11-13 14-7-3-13-7-13-14v-9z" fill="'+c+'" stroke="#fff" stroke-width="2"/>',
 ingenieur:c=>'<circle cx="50" cy="45" r="19" fill="#c99a7a"/><path d="M29 38c1-28 41-28 42 0z" fill="'+c+'"/><path d="M45 12h10v24H45z" fill="#fff" opacity=".55"/><path d="M25 37h50v5H25z" fill="'+c+'"/><g fill="#8fe9ff" stroke="#15151a" stroke-width="3"><rect x="33" y="44" width="15" height="11" rx="4"/><rect x="52" y="44" width="15" height="11" rx="4"/></g><path d="M72 92 86 70m-3-4a8 8 0 1 0 10 9l-7 1-4-4z" stroke="#ddd" stroke-width="4" fill="none" stroke-linecap="round"/>',
 pisteur:c=>'<circle cx="50" cy="44" r="19" fill="#c99a7a"/><path d="M33 31c2-22 32-22 34 0z" fill="'+c+'"/><ellipse cx="50" cy="32" rx="33" ry="6" fill="'+c+'"/><path d="M34 28h32v4H34z" fill="#3a2715"/><path d="M39 41h6M55 41h6" stroke="#111" stroke-width="3" stroke-linecap="round"/><path d="M31 48h38L50 71z" fill="#3f6b3a" stroke="'+c+'" stroke-width="1.5"/>',
 commandant:c=>'<circle cx="50" cy="44" r="19" fill="#c99a7a"/><path d="M28 34c-2-19 40-27 46-7 2 7-6 8-14 8z" fill="#7d1010"/><path d="M29 33h38v5H29z" fill="#15151a"/><path d="M62 16l3 6 6 1-5 4 1 6-5-3-6 3 1-6-4-4 6-1z" fill="'+c+'"/><path d="M38 45h7M55 45h7M42 57q8 3 16 0" stroke="#111" stroke-width="2.5" fill="none"/><path d="M31 46c-6 0-6 12 0 12m0-2q4 12 16 10" stroke="'+c+'" stroke-width="3" fill="none"/><circle cx="48" cy="66" r="3" fill="'+c+'"/>'
};
function avatar(k){const v=CH[k],g='g'+k+(avatar.n=(avatar.n||0)+1);return '<svg viewBox="0 0 100 100" class="av" aria-hidden="true"><defs><radialGradient id="'+g+'" cx="50%" cy="35%" r="65%"><stop offset="0" stop-color="'+v.c+'" stop-opacity=".55"/><stop offset="1" stop-color="#0a0a0b"/></radialGradient></defs><rect width="100" height="100" rx="18" fill="url(#'+g+')"/><path d="M12 100c2-24 18-33 38-33s36 9 38 33z" fill="#17171d" stroke="'+v.c+'" stroke-width="2"/>'+ART[k](v.c)+'</svg>'}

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
function reveal(){if(G.mode!='powers'||!me.hero)return;const v=CH[me.hero],h=me.role=='hunter',e=$('reveal');
 e.style.setProperty('--c',v.c);
 e.innerHTML='<div class="rv"><div class="rart">'+avatar(me.hero)+'</div><h2>'+v.n+'</h2><p class="pill">'+t(h?'hr':'xr')+'</p><p class="tg">'+t('d_'+me.hero)+'</p>'
  +v[h?'h':'x'].map(power).join('')+(h?'<small class="hint">'+t('hunterwait')+'</small>':'')+'<button class="red cta">'+t('letsgo')+'</button></div>';
 e.style.display='block';e.scrollTop=0;const close=()=>{e.style.display='none';clearTimeout(e.t)};e.querySelector('button').onclick=close;e.t=setTimeout(close,25000)}
