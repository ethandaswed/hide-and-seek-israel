// Ce que le serveur (Supabase) envoie au jeu.
export type Role = 'hunter' | 'hider';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Position extends LatLng {
  acc: number; // précision en mètres
  at: number; // heure de la mesure (ms)
  v?: number | null; // vitesse donnée par le GPS du téléphone (m/s)
}

export interface Game {
  id: string;
  code: string;
  name: string;
  city: string | null;
  lat: number;
  lng: number;
  radius: number;
  hunters: number;
  hiders: number;
  duration_min: number;
  head_start_sec: number;
  shrink_sec: number;
  status: 'lobby' | 'running' | 'ended';
  host: string;
  mode: 'classic' | 'powers';
  extract: boolean;
  detect: boolean;
  det_r: number;
  det_l2: number;
  det_l3: number;
  mission_dist: number;
  cam_points: number;
  cam_range: number;
  cam_duration: number;
  cam_cooldown: number;
  x_base: number;
  started_at: string | null;
  ended_at: string | null;
  confine_until?: string | null;
  battue_until?: string | null; // Battue du Lièvre en cours
  next_code?: string | null;
  winner?: Role | null;
  zone_plan?: { lat: number; lng: number; r: number }[] | null; // un cercle par étape, tiré par le serveur au lancement
  cfg: Record<string, any>;
}

export interface Player {
  id: string;
  game_id: string;
  user_id: string;
  name: string;
  role: Role | null;
  hero: string | null;
  want: Role | null;
  ready: boolean;
  alive: boolean;
  score: number;
  missions: number;
  bonus: number;
  kills: number;
  found_at: string | null;
  out_until: string | null;
  out_reason: 'found' | 'zone' | 'left' | 'extracted' | null;
  shield_until: string | null;
  skill_at: string | null;
  ult_used: boolean;
  ult_count: number;
  [k: string]: any; // effets en cours : cloak_until, hack_until…
}
