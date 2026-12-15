// Présentation « Découvrir le jeu » : textes de chaque scène. Sert aussi à fabriquer la voix off (audio/demo/*.mp3).
// Chaque réplique : [sous-titre fr, en, he, prononciation facultative pour la voix]
export const SCENES = [
  {
    id: 'intro',
    min: 15,
    title: ['Bienvenue dans Hide & Seek Israel', 'Welcome to Hide & Seek Israel', 'ברוכים הבאים ל-Hide & Seek Israel'],
    text: ["Un cache-cache comme tu ne l'as jamais vécu.", 'Hide and seek like you have never played it.', 'מחבואים כמו שעוד לא חוויתם.'],
    lines: [
      [
        'Bienvenue dans Hide & Seek Israel.',
        'Welcome to Hide & Seek Israel.',
        'ברוכים הבאים ל-Hide & Seek Israel.',
        'Bienvenue dans Haïde ènde Sik, Israël !',
      ],
      ["Un cache-cache comme tu ne l'as jamais vécu.", 'Hide and seek like you have never played it.', 'מחבואים כמו שעוד לא חוויתם.'],
      [
        'Ta ville devient le terrain de jeu. Prépare-toi.',
        'Your city becomes the playground. Get ready.',
        'העיר שלך הופכת לזירת המשחק. תתכוננו.',
      ],
    ],
  },
  {
    id: 'zone',
    min: 19,
    title: ['La ville et la zone', 'City and play area', 'העיר ואזור המשחק'],
    text: [
      'Choisis ta ville et définis ton terrain de jeu.',
      'Choose your city and define your playground.',
      'בחרו עיר והגדירו את אזור המשחק.',
    ],
    lines: [
      [
        "Tout commence avec l'organisateur. Il choisit une ville, ou la cherche.",
        'It all starts with the organiser, who picks a city or searches for it.',
        'הכול מתחיל במארגן, שבוחר עיר או מחפש אותה.',
      ],
      [
        'Il déplace la zone de jeu sur la carte, ajuste sa taille, puis la confirme.',
        'They move the play area on the map, set its size, then confirm it.',
        'הוא מזיז את אזור המשחק על המפה, קובע את גודלו ומאשר.',
      ],
      ['Toujours dans un lieu public et autorisé.', 'Always in a public, permitted place.', 'תמיד במקום ציבורי ומותר.'],
      [
        'Les joueurs rejoignent avec un code, et apparaissent sur le terrain.',
        'Players join with a code and appear on the field.',
        'השחקנים מצטרפים עם קוד ומופיעים בשטח.',
      ],
    ],
  },
  {
    id: 'chars',
    min: 40,
    title: ['Les personnages', 'The characters', 'הדמויות'],
    text: [
      '10 personnages uniques. Un personnage par joueur.',
      '10 unique characters. One per player.',
      '10 דמויות ייחודיות. אחת לכל שחקן.',
    ],
    lines: [
      [
        'Dix personnages uniques. Un seul exemplaire de chacun par partie.',
        'Ten unique characters. Only one of each per game.',
        'עשר דמויות ייחודיות. אחת מכל סוג במשחק.',
      ],
      [
        'La Sentinelle. Elle enregistre des points, et veille sur le terrain avec ses caméras.',
        'The Sentinel saves points and watches the field through cameras.',
        'הזקיף שומר נקודות ומשגיח על השטח עם מצלמות.',
      ],
      [
        'Le Spectre. Il traque ses cibles, ou devient indétectable.',
        'The Spectre hunts targets down, or becomes undetectable.',
        'הרוח עוקבת אחר מטרות, או נעלמת לגמרי.',
      ],
      [
        "L'Éclaireur. Il repère de loin, et disparaît des radars.",
        'The Scout spots from afar and drops off the radar.',
        'הסייר מזהה מרחוק ונעלם מהמכ״ם.',
      ],
      [
        'Le Leurre. La confusion est son arme : faux signaux et piratage.',
        "The Decoy's weapon is confusion: fake signals and hacking.",
        'הפתיון נלחם בבלבול: אותות מזויפים ופריצה.',
      ],
      [
        'Le Lièvre. Vitesse et diversion : il attire les regards et force les autres à courir.',
        'The Hare: speed and diversion. It draws attention and makes others run.',
        'הארנבת: מהירות והסחה. מושכת תשומת לב ומריצה את כולם.',
      ],
      [
        "L'Artificier. Il trace des cordons, et déclenche des réactions en chaîne.",
        'The Demolitionist lays cordons and sets off chain reactions.',
        'החבלן פורס מחסומים ומפעיל תגובות שרשרת.',
      ],
      [
        'Le Gardien. Un robot de soins qui abrite son équipe et ramène un coéquipier.',
        'The Guardian, a medic robot, shelters the team and brings a teammate back.',
        'השומר, רובוט חובש, מגן על הקבוצה ומחזיר חבר.',
      ],
      [
        "L'Ingénieur. Il coupe le matériel adverse, et recharge son équipe.",
        'The Engineer shuts down enemy gear and recharges the team.',
        'המהנדס מנטרל ציוד יריב וטוען את הקבוצה.',
      ],
      [
        'Le Pisteur. Il lit les traces, et sabote les compétences adverses.',
        'The Tracker reads trails and sabotages enemy skills.',
        'הגשש קורא עקבות ומחבל ביכולות היריב.',
      ],
      [
        'Et le Commandant. Il repère ses alliés, et plonge les ennemis dans le noir.',
        'And the Commander locates allies and plunges enemies into darkness.',
        'והמפקד מאתר את בני בריתו ומחשיך את האויבים.',
      ],
      [
        'Chacun choisit le sien, et voit ceux qui sont déjà réservés.',
        'Everyone picks their own and sees which are already taken.',
        'כל אחד בוחר, ורואה מי כבר תפוס.',
      ],
      [
        'Pas de choix ? Un personnage encore libre est tiré au sort au lancement.',
        'No pick? A free character is drawn at random at the start.',
        'לא בחרתם? דמות פנויה תוגרל בתחילת המשחק.',
      ],
    ],
  },
  {
    id: 'roles',
    min: 28,
    title: ['Deux équipes', 'Two teams', 'שתי קבוצות'],
    text: ['Les chasseurs cherchent. Les joueurs cachés survivent.', 'Hunters seek. Hiders survive.', 'הציידים מחפשים. המסתתרים שורדים.'],
    lines: [
      ["Deux équipes s'affrontent.", 'Two teams face off.', 'שתי קבוצות מתמודדות.'],
      [
        'Les chasseurs doivent retrouver les joueurs cachés avant la fin de la partie.',
        'Hunters must find the hidden players before the game ends.',
        'הציידים חייבים למצוא את המסתתרים לפני סוף המשחק.',
      ],
      [
        'Quand ils en trouvent un, ils saisissent son code. Et un signal les avertit quand une cible est proche.',
        'When they find one, they enter their code. A signal warns them when a target is near.',
        'כשמוצאים מישהו, מקלידים את הקוד שלו. אות מזהיר כשמטרה קרובה.',
      ],
      [
        "Les joueurs cachés partent avec une avance pour se mettre à l'abri.",
        'Hiders get a head start to take cover.',
        'המסתתרים מקבלים זמן התחלה להסתתר.',
      ],
      [
        'Cache-toi, accomplis tes missions, et échappe aux chasseurs !',
        'Hide, complete your missions and escape the hunters!',
        'הסתתרו, בצעו משימות והתחמקו מהציידים!',
      ],
      [
        "En mode Extraction, il faut en plus s'enfuir par le véritable point de sortie.",
        'In Extraction mode, you must also escape through the real exit point.',
        'במצב חילוץ צריך גם לברוח דרך נקודת היציאה האמיתית.',
      ],
      [
        'Certains personnages jouent un rôle à part. Comme la Sentinelle.',
        'Some characters play a special part. Like the Sentinel.',
        'לחלק מהדמויות תפקיד מיוחד. כמו הזקיף.',
      ],
    ],
  },
  {
    id: 'sentry',
    min: 27,
    title: ['La Sentinelle et ses caméras', 'The Sentinel and its cameras', 'הזקיף והמצלמות'],
    text: [
      '3 à 4 points de surveillance maximum. Une seule caméra active à la fois.',
      '3 to 4 surveillance points at most. One active camera at a time.',
      '3 עד 4 נקודות מעקב לכל היותר. מצלמה פעילה אחת בכל פעם.',
    ],
    lines: [
      [
        'La Sentinelle enregistre des points de surveillance pendant son parcours.',
        'The Sentinel saves surveillance points along the way.',
        'הזקיף שומר נקודות מעקב לאורך הדרך.',
      ],
      [
        "Trois points, ou quatre si l'organisateur le décide. Jamais plus.",
        'Three points, or four if the organiser allows it. Never more.',
        'שלוש נקודות, או ארבע אם המארגן מחליט. לא יותר.',
      ],
      [
        "Depuis la carte, elle choisit un point : une caméra virtuelle s'y active.",
        'From the map, the Sentinel picks a point and a virtual camera switches on there.',
        'מהמפה בוחרים נקודה, ומצלמה וירטואלית מופעלת שם.',
      ],
      [
        'Dès qu’un adversaire entre dans son champ, toute l’équipe est prévenue.',
        'As soon as an opponent enters its range, the whole team is warned.',
        'ברגע שיריב נכנס לטווח, כל הקבוצה מקבלת התראה.',
      ],
      [
        'Une seule caméra à la fois. Elle coupe celle-ci, puis en active une autre.',
        'Only one camera at a time. Switch this one off, then another one on.',
        'מצלמה אחת בכל פעם. מכבים אותה ומפעילים אחרת.',
      ],
    ],
  },
  {
    id: 'missions',
    min: 23,
    title: ['Les missions solo', 'Solo missions', 'משימות יחיד'],
    text: [
      'Déplace-toi, trouve les objectifs et accomplis tes missions.',
      'Move, find the objectives and complete your missions.',
      'זוזו, מצאו את היעדים ובצעו את המשימות.',
    ],
    lines: [
      ['Les joueurs cachés reçoivent des missions.', 'Hidden players receive missions.', 'המסתתרים מקבלים משימות.'],
      [
        "Un objectif apparaît sur la carte. Déplace-toi jusqu'à lui.",
        'An objective appears on the map. Go to it.',
        'יעד מופיע על המפה. התקדמו אליו.',
      ],
      [
        'Une fois sur place, active-le et réussis le mini-jeu.',
        'Once there, activate it and beat the mini-game.',
        'כשמגיעים, מפעילים ומנצחים במשחקון.',
      ],
      [
        'Terminal à pirater, objet à récupérer, énigme, coffre verrouillé, ou point de contrôle.',
        'A terminal to hack, an item to collect, a riddle, a locked chest or a checkpoint.',
        'מסוף לפריצה, חפץ לאיסוף, חידה, תיבה נעולה או נקודת ביקורת.',
      ],
      [
        'Chaque réussite rapporte une récompense, et te rend plus difficile à détecter.',
        'Each success brings a reward and makes you harder to detect.',
        'כל הצלחה מזכה בפרס ומקשה לגלות אתכם.',
      ],
    ],
  },
  {
    id: 'coop',
    min: 18,
    title: ["Les missions d'équipe", 'Team missions', 'משימות קבוצתיות'],
    text: ['Ensemble, vous êtes plus forts.', 'Together, you are stronger.', 'ביחד אתם חזקים יותר.'],
    lines: [
      ["Parfois, la mission concerne toute l'équipe.", 'Sometimes the mission involves the whole team.', 'לפעמים המשימה היא של כל הקבוצה.'],
      [
        "Se rassembler, tenir une zone, activer deux points, ou réunir les chiffres d'un code.",
        'Gather, hold an area, activate two points, or combine the digits of a code.',
        'להתאסף, להחזיק אזור, להפעיל שתי נקודות או לחבר ספרות של קוד.',
      ],
      [
        'La progression est partagée, et chaque participant est récompensé.',
        'Progress is shared and every participant is rewarded.',
        'ההתקדמות משותפת וכל משתתף מתוגמל.',
      ],
      ['Ensemble, vous êtes plus forts.', 'Together, you are stronger.', 'ביחד אתם חזקים יותר.'],
    ],
  },
  {
    id: 'shrink',
    min: 18,
    title: ['La zone rétrécit', 'The area shrinks', 'האזור מתכווץ'],
    text: [
      'Toutes les 4 minutes, la zone rétrécit. Reste dans la zone pour continuer la partie.',
      'Every 4 minutes the area shrinks. Stay inside to keep playing.',
      'כל 4 דקות האזור מתכווץ. הישארו בפנים כדי להמשיך.',
    ],
    lines: [
      ['Attention : la zone de jeu rétrécit.', 'Watch out: the play area is shrinking.', 'זהירות: אזור המשחק מתכווץ.'],
      [
        'Toutes les quatre minutes, par défaut, ses limites se resserrent.',
        'Every four minutes, by default, its borders close in.',
        'כל ארבע דקות, כברירת מחדל, הגבולות מתהדקים.',
      ],
      [
        'Tu es dehors ? Un compte à rebours démarre. Reviens vite !',
        'Outside? A countdown starts. Get back fast!',
        'בחוץ? ספירה לאחור מתחילה. חזרו מהר!',
      ],
      [
        "Sinon, c'est l'élimination, sauf si l'organisateur a choisi une autre pénalité.",
        'Otherwise you are eliminated, unless the organiser chose another penalty.',
        'אחרת תודחו, אלא אם המארגן בחר עונש אחר.',
      ],
    ],
  },
  {
    id: 'powers',
    min: 26,
    title: ['Les 10 personnages en action', 'All 10 characters in action', 'עשר הדמויות בפעולה'],
    text: [
      'Deux pouvoirs par personnage, différents selon le rôle.',
      'Two powers per character, depending on the role.',
      'שני כוחות לכל דמות, לפי התפקיד.',
    ],
    lines: [
      [
        'Place aux pouvoirs ! Chaque personnage en a deux, différents selon son rôle.',
        'Time for the powers! Each character has two, depending on the role.',
        'ועכשיו הכוחות! לכל דמות שניים, לפי התפקיד.',
      ],
      [
        "Le premier se recharge. Le second, l'ultime, ne sert qu'une fois par partie.",
        'The first recharges. The second, the ultimate, works once per game.',
        'הראשון נטען מחדש. השני, האולטימטיבי, פעם אחת במשחק.',
      ],
      [
        "Sentinelle, côté chasseur : la Caméra prévient l'équipe quand un fugitif entre dans son champ. Le Confinement, lui, resserre la zone.",
        'Hunting Sentinel: the Camera warns the team when a fugitive walks into it. Lockdown tightens the area.',
        'הזקיף כצייד: המצלמה מתריעה כשנמלט נכנס לטווח. הסגר מצמצם את האזור.',
      ],
      [
        "Côté caché : l'Alarme surveille de la même façon, et les Caméras piratées révèlent tous les chasseurs.",
        'Hiding: the Alarm watches the same way, and Hacked cameras reveals every hunter.',
        'כמסתתר: האזעקה משגיחה באותה דרך, והמצלמות הפרוצות חושפות את כל הציידים.',
      ],
      [
        'Spectre chasseur : le Verrouillage pointe le fugitif le plus proche. Le Radar scanne autour de chaque cible.',
        'Hunting Spectre: Lock-on points to the nearest fugitive. Radar scans around every target.',
        'הרוח כציידת: הנעילה מצביעה על הנמלט הקרוב. המכ״ם סורק סביב כל מטרה.',
      ],
      [
        "Spectre caché : le Brouillage pirate les téléphones proches. Le Silence satellite rend toute l'équipe invisible.",
        'Hiding Spectre: Jamming hacks nearby phones. Satellite blackout hides the whole team.',
        'הרוח כמסתתרת: השיבוש פורץ לטלפונים קרובים. החשכת הלוויין מסתירה את כל הקבוצה.',
      ],
      [
        "Éclaireur chasseur : le Drone compte les fugitifs proches. Le Pistage suit la zone de l'un d'eux.",
        'Hunting Scout: the Drone counts nearby fugitives. Tracking follows one of them.',
        'הסייר כצייד: הרחפן סופר נמלטים קרובים. העקבות עוקבים אחר אחד מהם.',
      ],
      [
        "Éclaireur caché : la Longue vue indique le chasseur le plus proche. La Déconnexion l'efface des scans.",
        'Hiding Scout: the Spyglass points to the nearest hunter. Disconnect wipes the Scout off scans.',
        'הסייר כמסתתר: המשקפת מראה את הצייד הקרוב. הניתוק מוחק אותו מהסריקות.',
      ],
      [
        "Leurre chasseur : l'Épouvantail laisse un faux chasseur. Le Piratage bloque les téléphones adverses.",
        "Hunting Decoy: the Scarecrow leaves a fake hunter. Hack locks the opponents' phones.",
        'הפתיון כצייד: הדחליל משאיר צייד מזויף. הפריצה חוסמת את טלפוני היריבים.',
      ],
      [
        "Leurre caché : l'Écho envoie trois faux signaux, et le Piratage reste son ultime.",
        'Hiding Decoy: Echo sends three fake signals, and Hack remains the ultimate.',
        'הפתיון כמסתתר: ההד שולח שלושה אותות מזויפים, והפריצה נשארת האולטימטיבית.',
      ],
      [
        'Lièvre chasseur : la Pointe donne en direct la distance du fugitif le plus proche. La Battue alerte et localise les fugitifs.',
        'Hunting Hare: Sprint gives the live distance to the nearest fugitive. Flush out alerts and locates fugitives.',
        'הארנבת כציידת: הספרינט נותן מרחק חי לנמלט הקרוב. הסריקה מתריעה ומאתרת.',
      ],
      [
        'Lièvre caché : Regardez moi crée un faux signal. Le Grand Show dévoile sa vraie position, contre des points bonus.',
        'Hiding Hare: Look at me creates a fake signal. The Big Show reveals the real position for bonus points.',
        'הארנבת כמסתתרת: תסתכלו עליי יוצר אות מזויף. המופע הגדול חושף מיקום אמיתי תמורת נקודות.',
      ],
      [
        'Artificier chasseur : le Cordon piège un cercle de vingt cinq mètres. La Réaction en chaîne réactive les pièges.',
        'Hunting Demolitionist: the Cordon traps a 25 metre circle. Chain reaction rearms the traps.',
        'החבלן כצייד: המחסום ממלכד עיגול של 25 מטר. תגובת השרשרת מפעילה מחדש.',
      ],
      [
        'Artificier caché : le Fil piège prévient son équipe, avec la même Réaction en chaîne.',
        'Hiding Demolitionist: the Tripwire warns the team, with the same Chain reaction.',
        'החבלן כמסתתר: חוט המלכודת מזהיר את הקבוצה, עם אותה תגובת שרשרת.',
      ],
      [
        'Gardien chasseur : la Purge nettoie piratage et panne. La Percée élimine même un joueur protégé.',
        'Hunting Guardian: Purge clears hacking and blackout. Pierce takes out even a shielded player.',
        'השומר כצייד: הטיהור מנקה פריצה והחשכה. החדירה מדיחה גם שחקן מוגן.',
      ],
      [
        'Gardien caché : le Dôme protège ses voisins. Le Second souffle ramène un éliminé.',
        'Hiding Guardian: the Dome shields neighbours. Second wind brings an eliminated player back.',
        'השומר כמסתתר: הכיפה מגינה על הסמוכים. נשימה שנייה מחזירה מודח.',
      ],
      [
        "Ingénieur, dans les deux camps : l'Impulsion détruit les pièges proches, et le Survoltage recharge ses alliés.",
        'Engineer, on both sides: the Pulse destroys nearby traps and Overcharge recharges allies.',
        'המהנדס, בשני הצדדים: הפולס הורס מלכודות קרובות וטעינת העל טוענת את הצוות.',
      ],
      [
        'Pisteur : les Empreintes montrent où étaient les ennemis, et le Sabotage relance leurs recharges.',
        'Tracker: Footprints shows where enemies were, and Sabotage restarts their cooldowns.',
        'הגשש: העקבות מראים היכן היו האויבים, והחבלה מאפסת את הטעינה שלהם.',
      ],
      [
        'Commandant : la Fusée montre ses alliés, et la Panne générale éteint la carte adverse.',
        'Commander: the Flare shows allies, and Blackout turns off the enemy map.',
        'המפקד: הזיקוק מציג את בני הברית, וההאפלה מכבה את מפת היריב.',
      ],
    ],
  },
  {
    id: 'end',
    min: 18,
    title: ['Fin de partie', 'Game over', 'סוף המשחק'],
    text: ['Prêt à jouer à Hide & Seek Israel ?', 'Ready to play Hide & Seek Israel?', 'מוכנים לשחק ב-Hide & Seek Israel?'],
    lines: [
      [
        "Fin de la partie. Chasseurs ou joueurs cachés : qui l'emporte ?",
        'The game ends. Hunters or hiders: who wins?',
        'המשחק נגמר. ציידים או מסתתרים: מי מנצח?',
      ],
      [
        'Durée, missions, joueurs retrouvés : toutes les statistiques s’affichent.',
        'Duration, missions, players found: all the stats are shown.',
        'משך, משימות, שחקנים שנמצאו: כל הנתונים מוצגים.',
      ],
      [
        'Prêt à jouer à Hide & Seek Israel ?',
        'Ready to play Hide & Seek Israel?',
        'מוכנים לשחק ב-Hide & Seek Israel?',
        'Prêt à jouer à Haïde ènde Sik, Israël ?',
      ],
      ['Rassemble tes amis. La chasse commence !', 'Gather your friends. The hunt begins!', 'אספו חברים. הציד מתחיל!'],
    ],
  },
];

// Scène des pouvoirs : à partir de la 3e réplique, une réplique par personnage et par rôle (h = chasseur, x = caché, hx = les deux)
export const PW = [
  ['sentinelle', 'h'],
  ['sentinelle', 'x'],
  ['spectre', 'h'],
  ['spectre', 'x'],
  ['eclaireur', 'h'],
  ['eclaireur', 'x'],
  ['leurre', 'h'],
  ['leurre', 'x'],
  ['lievre', 'h'],
  ['lievre', 'x'],
  ['artificier', 'h'],
  ['artificier', 'x'],
  ['gardien', 'h'],
  ['gardien', 'x'],
  ['ingenieur', 'hx'],
  ['pisteur', 'hx'],
  ['commandant', 'hx'],
];
