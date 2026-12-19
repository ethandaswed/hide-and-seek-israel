// Direction du regard : la boussole du téléphone, lissée pour que le cône ne tremble pas.
import { t, toast } from './core';
import { state } from './state';

let sx = 0; // direction lissée, en vecteur (évite le saut 359° → 0°)
let sy = 0;
let has = false;
let started = false;
let denied = false;
let lastEvent = 0;

/** Direction lissée en degrés (0 = nord), ou null si le téléphone n'a pas de boussole */
export function heading(): number | null {
  if (!has || Date.now() - lastEvent > 4000) return null;
  return (((Math.atan2(sx, sy) * 180) / Math.PI) % 360 + 360) % 360;
}

/** Plus petit écart signé entre deux angles (-180 à 180) */
export const angleDiff = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

function feed(deg: number) {
  if (!Number.isFinite(deg)) return;
  const r = (deg * Math.PI) / 180;
  if (!has) {
    sx = Math.sin(r);
    sy = Math.cos(r);
    has = true;
  } else {
    // filtre passe-bas : 15 % de la nouvelle mesure à chaque événement
    sx += (Math.sin(r) - sx) * 0.15;
    sy += (Math.cos(r) - sy) * 0.15;
  }
  lastEvent = Date.now();
  state.heading = heading();
}

/** Direction vers laquelle pointe le dessus / le dos du téléphone, à partir des trois angles du capteur */
function fromAngles(alpha: number, beta: number, gamma: number): number | null {
  if (alpha == null || beta == null || gamma == null) return null;
  const d = Math.PI / 180,
    x = beta * d,
    y = gamma * d,
    z = alpha * d,
    cY = Math.cos(y),
    cZ = Math.cos(z),
    sX = Math.sin(x),
    sY = Math.sin(y),
    sZ = Math.sin(z),
    vx = -cZ * sY - sZ * sX * cY,
    vy = -sZ * sY + cZ * sX * cY;
  let h = Math.atan(vx / vy);
  if (vy < 0) h += Math.PI;
  else if (vx < 0) h += 2 * Math.PI;
  return (h * 180) / Math.PI;
}

function onOrientation(e: DeviceOrientationEvent) {
  const ios = (e as any).webkitCompassHeading;
  if (typeof ios == 'number') return feed(ios); // iPhone : déjà le vrai nord
  // Android : seul l'événement « absolu » donne le nord ; l'autre est relatif au démarrage
  if (e.type == 'deviceorientation' && !e.absolute) return;
  const h = fromAngles(e.alpha, e.beta, e.gamma);
  if (h != null) feed(h);
}

function listen() {
  if (started) return;
  started = true;
  if ('ondeviceorientationabsolute' in window) addEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
  addEventListener('deviceorientation', onOrientation as EventListener, true);
}

/**
 * Démarre la boussole. Sur iPhone, l'autorisation doit être demandée pendant un appui du joueur :
 * on appelle donc cette fonction au premier appui sur l'écran de jeu.
 */
export async function startCompass(): Promise<boolean> {
  const D = window.DeviceOrientationEvent as any;
  if (!D) return false;
  if (typeof D.requestPermission == 'function') {
    try {
      if ((await D.requestPermission()) != 'granted') {
        denied = true;
        return false;
      }
    } catch {
      denied = true;
      return false;
    }
  }
  listen();
  return true;
}

/** Au premier appui dans le jeu : demande la boussole, et prévient si elle est refusée */
export function armCompass() {
  if (started || denied) return;
  const go = async () => {
    removeEventListener('pointerdown', go, true);
    const ok = await startCompass();
    if (!ok && state.cur == 'game') toast(t('compass_off'), 4000, 'locate');
  };
  addEventListener('pointerdown', go, true);
  // Sur Android et ordinateur, pas de permission à demander : on écoute tout de suite
  if (typeof (window.DeviceOrientationEvent as any)?.requestPermission != 'function') {
    removeEventListener('pointerdown', go, true);
    startCompass();
  }
}

// ---------- Le cône de regard du joueur (son point sur la carte) ----------
let raf = 0;
let shown: number | null = null;

/** Fait tourner doucement le cône du joueur vers sa direction actuelle */
export function aimMyCone() {
  const el = state.mk?.getElement()?.querySelector('.cone') as HTMLElement | null;
  const target = heading();
  if (!el) return;
  if (target == null) {
    el.style.opacity = '0';
    return;
  }
  shown = shown == null ? target : (shown + angleDiff(shown, target) * 0.25 + 360) % 360;
  el.style.opacity = '1';
  el.style.transform = 'rotate(' + shown + 'deg)';
}

export function startConeLoop() {
  cancelAnimationFrame(raf);
  const step = () => {
    if (state.cur == 'game') aimMyCone();
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}

export function stopConeLoop() {
  cancelAnimationFrame(raf);
}

// Le bouton « boussole » du menu relance la demande (au cas où elle a été refusée)
export async function retryCompass() {
  denied = false;
  started = false;
  const ok = await startCompass();
  toast(t(ok ? 'compass_on' : 'compass_off'), 3000, 'locate');
}
