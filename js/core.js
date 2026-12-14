// Base commune : connexion, utilitaires, langue, navigation, personnages et pouvoirs.
// ====== CONFIG: colle ici l'URL et la clé anon de ton projet Supabase ======
const SB_URL='https://qnkfaageigatrqvyipqc.supabase.co', SB_KEY='sb_publishable_srT-45y3dJ3jqYDDTRzwhg_NLrQAwUh';
const sb=supabase.createClient(SB_URL,SB_KEY);
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let LG=+localStorage.l||0,uid,gid,G,P=[],me,ch,cur='home',pos,sharing=true,clockOff=0,online=null;

// Heure du serveur (le téléphone peut être en avance ou en retard)
const now=()=>Date.now()+clockOff;
async function syncClock(){const a=Date.now();const {data}=await sb.rpc('hs_now');if(data)clockOff=Date.parse(data)-(a+Date.now())/2}
const until=ts=>ts?(Date.parse(ts)-now())/1000:0;

const t=k=>T[k]?T[k][LG]:k;
const fmt=m=>m<1000?Math.round(m)+' m':(m/1000).toFixed(1)+' km';
const mm=s=>{s=Math.max(0,Math.ceil(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
function dist(a,b,c,d){const R=6371000,r=Math.PI/180,x=(c-a)*r,y=(d-b)*r*Math.cos((a+c)*r/2);return R*Math.hypot(x,y)}
const icon=(n,cls='')=>'<svg class="ic '+cls+'" aria-hidden="true"><use href="#i-'+n+'"/></svg>';
// N'écrit dans la page que si le contenu change
const put=(e,h)=>{if(e._h!==h){e._h=h;e.innerHTML=h}};
const map=(id,opt)=>{const m=L.map(id,opt);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(m);return m};

function toast(m,ms=3000,ic){const e=$('toast');e.innerHTML=(ic?icon(ic):'')+'<span></span>';e.lastChild.textContent=m;e.style.display='flex';clearTimeout(e.t);e.t=setTimeout(()=>e.style.display='none',ms)}

// ---------- Personnages ----------
const CH={
sentinelle:{n:'Sentinelle',e:'🎥',c:'#2a8cff',h:['camera','confine'],x:['alarm','hijack']},
spectre:{n:'Spectre',e:'👤',c:'#b0b0c0',h:['lock','scanall'],x:['jam','silence']},
eclaireur:{n:'Éclaireur',e:'🔭',c:'#9b5cff',h:['drone','track'],x:['spy','disconnect']},
leurre:{n:'Leurre',e:'🎭',c:'#ff4fa3',h:['scare','hack'],x:['echo','hack']},
lievre:{n:'Lièvre',e:'🐇',c:'#ff9d2e',h:['sprint','battue'],x:['decoy','show']},
artificier:{n:'Artificier',e:'💣',c:'#ff3b30',h:['cordon','chain'],x:['tripwire','chain']}};
const CD={camera:180,alarm:180,lock:600}; // recharge en secondes (180 par défaut)
const an=a=>t('a_'+a).split(' — ')[0],ad=a=>t('a_'+a).split(' — ')[1]||'';
function avatar(k){const v=CH[k];return '<svg viewBox="0 0 100 100" class="av" aria-hidden="true"><defs><radialGradient id="g'+k+'" cx="50%" cy="35%"><stop offset="0" stop-color="'+v.c+'" stop-opacity=".55"/><stop offset="1" stop-color="#0a0a0b"/></radialGradient></defs><rect width="100" height="100" rx="18" fill="url(#g'+k+')"/><path d="M12 100c2-24 18-34 38-34s36 10 38 34z" fill="#15151a" stroke="'+v.c+'" stroke-width="2"/><circle cx="50" cy="40" r="20" fill="#1b1b22" stroke="'+v.c+'" stroke-width="2"/><path d="M33 38h34v9c0 4-3 6-6 6H39c-3 0-6-2-6-6z" fill="'+v.c+'" opacity=".9"/><text x="50" y="92" font-size="20" text-anchor="middle">'+v.e+'</text></svg>'}
function codex(){$('cgrid').innerHTML=Object.entries(CH).map(([k,v])=>{const col=(h,l)=>'<div class="side '+h+'"><h4>'+l+'</h4>'+v[h].map((a,i)=>'<p><b>'+icon(a)+' '+an(a)+'</b><em>'+(i?t('once'):t('reload')+' '+mm(CD[a]||180))+'</em><small>'+ad(a)+'</small></p>').join('')+'</div>';
 return '<div class="cc" style="--c:'+v.c+'">'+avatar(k)+'<h3>'+v.n+'</h3><p class="tg">'+t('d_'+k)+'</p><div class="two">'+col('h',t('hr'))+col('x',t('xr'))+'</div></div>'}).join('')}

// ---------- Langue et navigation ----------
function setL(i){LG=i;localStorage.l=i;document.documentElement.lang=['fr','en','he'][i];document.documentElement.dir=i==2?'rtl':'ltr';
 document.querySelectorAll('[data-i]').forEach(e=>e.textContent=t(e.dataset.i));$('fc').placeholder='00000';$('fc').setAttribute('aria-label',t('found'));$('grip').setAttribute('aria-label','Menu');
 $('city').placeholder=t('city');
 document.querySelectorAll('.lang button').forEach((b,j)=>{b.classList.toggle('on',j==i);b.setAttribute('aria-pressed',j==i)});if(cur=='codex')codex();if(cur=='create')zoneLabels();if(G)render(true)}
function show(id,np){const was=cur;cur=id;if(!np&&history.state?.s!=id)history.pushState({s:id},'');document.querySelectorAll('section').forEach(s=>s.classList.toggle('on',s.id==id));if(was!=id)scrollTo(0,0);
 if(id=='create')initCreate();if(id=='codex')codex();document.body.classList.toggle('notabs',!['home','codex','create','join'].includes(id));document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.s==id));
 window.scene3d?.(id)}
