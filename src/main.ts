// Démarrage du jeu.
import * as allies from './allies';
import * as chrome from './chrome';
import * as compass from './compass';
import * as config from './config';
import * as core from './core';
import * as extract from './extract';
import * as fx from './fx';
import * as game from './game';
import * as gps from './gps';
import * as heroes from './heroes';
import * as i18n from './i18n';
import * as imposter from './imposter';
import * as missions from './missions';
import * as objectives from './objectives';
import * as powers from './powers';
import * as sentry from './sentry';
import * as setup from './setup';
import { state } from './state';
import { UI } from './texts-ui';
import { V16 } from './texts-v16';
import * as ui from './ui';
import * as voice from './voice';
import * as zone from './zone';

// Les boutons écrits dans le HTML (onclick="…") retrouvent les fonctions du jeu par leur nom
window.fx3d = { celebrate() {}, burst() {} };
Object.assign(window, i18n, core, heroes, setup, sentry, config, missions, extract, fx, gps, zone, powers, ui, game);
// Nouveautés : alliés, boussole, interface discrète, objectifs, talkie-walkie, mode Imposteur
Object.assign(window, allies, compass, chrome, objectives, voice, imposter);
for (const k of Object.keys(state) as (keyof typeof state)[])
  Object.defineProperty(window, k, { get: () => state[k], set: (v) => ((state as any)[k] = v), configurable: true });

i18n.init_i18n();
Object.assign(i18n.T, UI, V16);
config.init_config();
fx.init_fx();
game.init_game();

// Décor 3D : chargé à part, le jeu marche sans
import('./fx3d').catch((e) => console.warn('3D indisponible', e));
