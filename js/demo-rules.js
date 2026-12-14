// Règles de chaque pouvoir, telles que le serveur les applique (migrations v7 à v11), et textes des fiches.
// d = durée en secondes (0 = effet immédiat), r = portée en mètres, n = ce qu'il faut pour s'en servir
export const RULES = {
  camera: { d: 300, r: 50, n: ['point'], re: 60 }, alarm: { d: 300, r: 50, n: ['point'], re: 60 },
  confine: { d: 90 }, hijack: { d: 30 }, lock: { d: 10, n: ['gps', 'tgt'] }, scanall: { d: 10, n: ['tgt'] },
  jam: { d: 20, r: 100, n: ['gps'] }, silence: { d: 60 }, drone: { d: 0, r: 150, n: ['gps'] }, track: { d: 60, n: ['tgt'] },
  spy: { d: 10, n: ['gps', 'tgt'] }, disconnect: { d: 90 }, scare: { d: 30, n: ['gps'] }, hack: { d: 45 }, echo: { d: 0, n: ['gps'] },
  sprint: { d: 30, n: ['gps', 'tgt'] }, battue: { d: 15, r: 200, n: ['gps'] }, decoy: { d: 0, n: ['gps'] }, show: { d: 15, n: ['gps'] },
  cordon: { d: 600, r: 25, n: ['gps'] }, tripwire: { d: 600, r: 25, n: ['gps'] }, chain: { d: 300, n: ['trap'] },
  purge: { d: 0 }, pierce: { d: 60 }, dome: { d: 10, r: 30, n: ['gps'] }, revive: { d: 0, n: ['dead'] },
  emp: { d: 0, r: 80, n: ['gps'] }, recharge: { d: 0 }, prints: { d: 20 }, sabotage: { d: 0 }, flare: { d: 20, n: ['ally'] }, blackout: { d: 15 }
};

export const NEED = {
  gps: ['GPS actif', 'GPS on', 'GPS פעיל'], tgt: ['une cible localisée', 'a located target', 'מטרה מאותרת'],
  point: ['un point enregistré', 'a saved point', 'נקודה שמורה'], trap: ['un piège déjà posé', 'a trap already placed', 'מלכודת שהונחה'],
  ally: ['un allié localisé', 'a located ally', 'בן ברית מאותר'], dead: ['un coéquipier éliminé depuis moins de 2 min', 'a teammate out for under 2 min', 'חבר שהודח לפני פחות מ-2 דק׳']
};

export const F = {
  type1: ['Se recharge', 'Rechargeable', 'נטען מחדש'], type2: ['Ultime', 'Ultimate', 'אולטימטיבי'],
  recharge: ['Recharge', 'Cooldown', 'טעינה'], reactivate: ['Réactivation', 'Reactivation', 'הפעלה מחדש'],
  uses: ['Utilisations', 'Uses', 'שימושים'], unlimited: ['illimitées après recharge', 'unlimited after cooldown', 'ללא הגבלה אחרי טעינה'],
  once: ['1 par partie (réglable)', '1 per game (adjustable)', 'אחד למשחק (ניתן לשינוי)'],
  dur: ['Durée', 'Duration', 'משך'], now: ['Effet immédiat', 'Instant effect', 'אפקט מיידי'], range: ['Portée', 'Range', 'טווח'],
  cond: ['Conditions', 'Conditions', 'תנאים'], none: ['aucune en particulier', 'none in particular', 'ללא תנאים מיוחדים'],
  hunt: ['chasse ouverte', 'hunt open', 'הציד פתוח'], hack: ['téléphone non piraté', 'phone not hacked', 'טלפון לא פרוץ'],
  anyway: ['utilisable même piraté', 'works even while hacked', 'פועל גם כשפרוץ'],
  both: ['Chasseur et Caché', 'Hunter and Hider', 'צייד ומסתתר'], see: ['Voir en action', 'See it in action', 'לצפייה בפעולה']
};

// Petites phrases dessinées dans les animations (le français est la clé)
export const LABELS = [null, {
  '− 1 cran · 90 s': '− 1 step · 90 s', 'Équipe invisible · 60 s': 'Team invisible · 60 s', 'Invisible aux scans · 90 s': 'Off the scans · 90 s', 'FAUX CHASSEUR · 30 s': 'FAKE HUNTER · 30 s',
  'Téléphones adverses piratés · 45 s': 'Enemy phones hacked · 45 s', 'En direct · 30 s': 'Live · 30 s', 'Position visible 15 s · +150 pts': 'Visible 15 s · +150 pts', '✓ Équipe nettoyée': '✓ Team cleaned', 'Piratage · panne': 'Hacked · blackout',
  'Percée · 60 s': 'Pierce · 60 s', 'Protégés · 10 s': 'Shielded · 10 s', '✓ De retour · nouveau code': '✓ Back · new code', 'Éliminé il y a moins de 2 min': 'Out less than 2 min ago', '✓ Pièges détruits': '✓ Traps destroyed', 'Impulsion…': 'Pulse…',
  'Compétences de l’équipe rechargées': 'Team skills recharged', 'Recharges adverses remises à zéro': 'Enemy cooldowns reset', 'Carte adverse éteinte · 15 s': 'Enemy map off · 15 s'
}, {
  '− 1 cran · 90 s': 'שלב אחד · 90 שנ׳', 'Équipe invisible · 60 s': 'הקבוצה נעלמה · 60 שנ׳', 'Invisible aux scans · 90 s': 'נסתר מסריקות · 90 שנ׳', 'FAUX CHASSEUR · 30 s': 'צייד מזויף · 30 שנ׳',
  'Téléphones adverses piratés · 45 s': 'טלפוני היריב נפרצו · 45 שנ׳', 'En direct · 30 s': 'בשידור חי · 30 שנ׳', 'Position visible 15 s · +150 pts': 'נראה 15 שנ׳ · ‎+150', '✓ Équipe nettoyée': '✓ הקבוצה נוקתה', 'Piratage · panne': 'פריצה · החשכה',
  'Percée · 60 s': 'חדירה · 60 שנ׳', 'Protégés · 10 s': 'מוגנים · 10 שנ׳', '✓ De retour · nouveau code': '✓ חזר · קוד חדש', 'Éliminé il y a moins de 2 min': 'הודח לפני פחות מ-2 דק׳', '✓ Pièges détruits': '✓ המלכודות הושמדו', 'Impulsion…': 'פולס…',
  'Compétences de l’équipe rechargées': 'יכולות הקבוצה נטענו', 'Recharges adverses remises à zéro': 'טעינת היריב אופסה', 'Carte adverse éteinte · 15 s': 'מפת היריב כבתה · 15 שנ׳'
}];
