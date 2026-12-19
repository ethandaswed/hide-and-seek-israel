// Tout ce qui change pendant la partie, au même endroit.
import type { Game, Player, Position } from './types';

export const state = {
  // Direction du regard, alliés, spectateur, interface discrète
  heading: null as number, // direction du téléphone (degrés, 0 = nord), lissée
  allies: [] as any[], // ce que le serveur dit voir : coéquipiers, ou les deux équipes pour un spectateur
  mapK: 'none' as 'none' | 'team' | 'spec',
  specFilter: 'all',
  barFolded: false,
  mapOnly: false,
  // Objectifs, Imposteur
  hobj: null as any, // objectif des chasseurs
  imp: null as any, // ce que le serveur me dit du mode Imposteur
  meet: null as any, // réunion en cours
  // Application
  LG: +localStorage.l || 0, // 0 français, 1 anglais, 2 hébreu
  uid: undefined as string,
  gid: undefined as string,
  G: undefined as Game,
  P: [] as Player[],
  me: undefined as Player,
  ch: undefined as any, // canal temps réel
  cur: 'home', // écran affiché
  pos: undefined as Position,
  sharing: true,
  clockOff: 0, // écart avec l'heure du serveur
  online: null as string[],
  // Salon et création
  preview: null as string,
  pend: undefined as () => void,
  createZone: undefined as any,
  lobbyZone: undefined as any,
  zoneOk: false,
  joined: null as string[],
  rulesSeen: null as [string, string],
  autoT: null as any,
  armed: 0,
  // Sentinelle
  POINTS: [] as any[],
  sentryLayer: undefined as any,
  tool: null as { view: any },
  toolTimer: undefined as any,
  toolMap: undefined as any,
  toolLayer: undefined as any,
  // Configuration
  SPEC: null as Record<string, any>,
  CFG_ERR: [] as any[],
  PRESETS: [] as any[],
  PLACES: [] as any[],
  pending: {} as Record<string, any>,
  saveT: undefined as any,
  pmap: undefined as any,
  pLayer: undefined as any,
  placing: null as string,
  banR: 40,
  errAt: 0,
  searching: false,
  // Missions
  MS: null as any, // { phase, list: [missions solo de l'étape] }
  sel: -1, // numéro de la mission solo choisie
  mgIdx: 0, // mission dont le mini-jeu est ouvert
  CO: null as any,
  lastMs: 0,
  lastCo: 0,
  lastJoin: 0,
  msLayer: undefined as any,
  mgStop: null as () => void,
  // Détection et Extraction
  actx: undefined as AudioContext,
  lastDet: 0,
  detPeak: 0,
  detAt: 0,
  prevM: null as number,
  X: null as any,
  lastX: 0,
  xPhase: null as number,
  xTrying: 0,
  xAlertAt: 0,
  xAll: {} as Record<string, any>,
  xMarks: {} as Record<string, any>,
  xLayer: undefined as any,
  // Partie : carte, zone, chronos
  gm: undefined as any,
  zc: undefined as any,
  nc: undefined as any,
  mk: undefined as any,
  hc: undefined as any,
  tg: undefined as any,
  drad: 0,
  dlat: 0, // centre du cercle tel que dessiné (il glisse vers le nouveau centre)
  dlng: 0,
  watch: undefined as number,
  warned: -1,
  lastPh: null as number,
  lastChk: 0,
  loadN: 0,
  wake: undefined as any,
  follow: false, // la carte suit le joueur
  gpsError: null as string,
  wasOut: false,
  prevFx: {} as Record<string, boolean>,
  endShown: false,
  lt: undefined as any,
  kt: undefined as any,
  tt: undefined as any,
  pq: undefined as any, // suivi de la Pointe (Lièvre chasseur)
  sg: undefined as any, // calque des Fugitifs repérés
  spSeen: false,
  lastSp: 0,
  lastSi: 0,
  showKey: '',
  showKey2: '',
  stillAt: 0, // depuis quand le Fugitif est à l'arrêt pendant une Battue
  stillWarn: 0,
  TRAPS: [] as any[],
  BANS: [] as any[],
  banLayer: undefined as any,
  wasBan: false,
};
