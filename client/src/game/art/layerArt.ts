/**
 * Every hand-made drawing of the layer monsters (shared/bestiaryLayers.ts) in one table: outlaws (layerFolk.ts), creatures (layerBeasts.ts),
 * bosses (layerBosses.ts). beasts.ts asks here first and falls back to the parametric shape of the data. These files must not import beasts.ts.
 */
import type { MonsterKind } from '../../../../shared/index';
import { BEAST_ART } from './layerBeasts';
import { BOSS_ART } from './layerBosses';
import { FOLK_ART } from './layerFolk';
import type { LayerArt, LayerArtSet } from './layerKit';

export const LAYER_ART: LayerArtSet = { ...FOLK_ART, ...BEAST_ART, ...BOSS_ART };

export const layerArt = (kind: MonsterKind): LayerArt | undefined => LAYER_ART[kind];
