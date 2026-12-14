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
artificier:{n:'Artificier',e:'💣',c:'#ff3b30',h:['cordon','chain'],x:['tripwire','chain']},
gardien:{n:'Gardien',e:'🛡',c:'#2ecc71',h:['purge','pierce'],x:['dome','revive']},
ingenieur:{n:'Ingénieur',e:'🔧',c:'#00d4ff',h:['emp','recharge'],x:['emp','recharge']},
pisteur:{n:'Pisteur',e:'🐾',c:'#c98a4b',h:['prints','sabotage'],x:['prints','sabotage']},
commandant:{n:'Commandant',e:'🎖',c:'#ffd400',h:['flare','blackout'],x:['flare','blackout']}};
const CD={camera:180,alarm:180,lock:600}; // recharge en secondes (180 par défaut)
const an=a=>t('a_'+a).split(' — ')[0],ad=a=>t('a_'+a).split(' — ')[1]||'';
// ---------- Langue et navigation ----------
function setL(i){LG=i;localStorage.l=i;document.documentElement.lang=['fr','en','he'][i];document.documentElement.dir=i==2?'rtl':'ltr';
 document.querySelectorAll('[data-i]').forEach(e=>e.textContent=t(e.dataset.i));document.querySelectorAll('[data-aria]').forEach(e=>e.setAttribute('aria-label',t(e.dataset.aria)));$('fc').placeholder='00000';$('fc').setAttribute('aria-label',t('found'));$('grip').setAttribute('aria-label','Menu');
 $('city').placeholder=t('city');
 document.querySelectorAll('.lang button').forEach((b,j)=>{b.classList.toggle('on',j==i);b.setAttribute('aria-pressed',j==i)});if(cur=='codex')codex();if(cur=='create')zoneLabels();window.demoLang?.();if(G)render(true)}
function show(id,np){const was=cur;cur=id;if(!np&&history.state?.s!=id)history.pushState({s:id},'');document.querySelectorAll('section').forEach(s=>s.classList.toggle('on',s.id==id));if(was!=id)scrollTo(0,0);
 if(id=='create')initCreate();if(id=='codex')codex();if(id=='join')publicList();document.body.classList.toggle('notabs',!['home','codex','create','join'].includes(id));document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.s==id));
 window.scene3d?.(id);if(was=='demo'&&id!='demo')window.demoStop?.()}
// Présentation « Découvrir le jeu » : chargée seulement à la demande, pour ne pas ralentir le site
async function openDemo(){show('demo');try{await (await import('./demo.js?v=15')).openDemo()}catch(e){console.error(e);show('home');toast(t('demo_fail'),4000,'alert')}}
