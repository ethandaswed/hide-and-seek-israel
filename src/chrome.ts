// Interface discrète : la carte prend presque tout l'écran. Barre du haut repliable, boutons sur les bords,
// volets qui se ferment d'un appui à côté, « mode carte » qui ne garde que le chrono et le talkie-walkie.
import { $, mm, t } from './core';
import { state } from './state';
import { closeSheet } from './ui';

/** Replie ou déplie la barre du haut (chrono, rôle, objectif) */
export function foldBar(force?: boolean) {
  state.barFolded = force ?? !state.barFolded;
  localStorage.fold = state.barFolded ? '1' : '';
  barUI();
}

/** Mode carte : tout est caché sauf le talkie-walkie et le chrono. Un appui sur le chrono ramène l'interface. */
export function mapMode(force?: boolean) {
  state.mapOnly = force ?? !state.mapOnly;
  closeSheet();
  barUI();
}

export function barUI() {
  document.body.classList.toggle('mapmode', state.mapOnly);
  document.body.classList.toggle('barfold', state.barFolded);
  $('barfold').setAttribute('aria-expanded', String(!state.barFolded));
  // la carte reprend la place libérée
  state.gm?.invalidateSize();
}

/** Le chrono du mode carte (même valeur que la barre du haut) */
export function mapTimeUI(text: string) {
  const e = $('maptime');
  if (e.textContent !== text) e.textContent = text;
}

/** Le compte à rebours pour se cacher / avant la première élimination */
export function hideChipUI(left: number, label: string) {
  const c = $('hidechip');
  if (left <= 0) {
    c.style.display = 'none';
    return;
  }
  c.style.display = 'flex';
  const txt = label + ' ' + mm(left);
  if (c.textContent !== txt) c.textContent = txt;
  c.classList.toggle('soon', left <= 10);
}

let wired = false;
/** À brancher une fois : un appui à côté d'un volet le ferme ; la touche Échap aussi */
export function initChrome() {
  if (wired) return;
  wired = true;
  document.querySelectorAll<HTMLElement>('.drawer').forEach((d) =>
    d.addEventListener('pointerdown', (e) => {
      if (e.target === d) closeSheet();
    }),
  );
  addEventListener('keydown', (e) => e.key == 'Escape' && closeSheet());
  state.barFolded = !!localStorage.fold;
  const sf = localStorage.sf;
  if (sf) state.specFilter = sf;
}

/** Classes du <body> qui adaptent l'interface au rôle (spectateur, imposteur…) */
export function roleClasses() {
  const me = state.me;
  if (!me) return;
  const spec = !me.alive || me.role == 'spectator';
  document.body.classList.toggle('spectating', spec);
  document.body.classList.toggle('imposter', !!state.G?.imposter);
  document.body.classList.toggle('pure-spec', me.role == 'spectator');
}

export const roleLabel = () => {
  const me = state.me;
  if (me.role == 'spectator') return t('spec_role');
  if (state.G.imposter) return t('ir_' + (state.imp?.irole || 'civil'));
  return '';
};
