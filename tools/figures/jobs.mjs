/**
 * What is rendered for a person. A stance is a way of holding things; the weapon itself is not in the pictures, the
 * game draws it into the hand (client/src/game/art/figure.ts, stanceOf must know the same names).
 * An animation missing in a stance is taken from "none".
 */
const MOVE = ['idle', 'walk', 'run', 'guard', 'dodge'];
export const JOBS = [
  { name: 'none', weapon: 'none', anims: [...MOVE, 'attack', 'hurt', 'reach'] },
  { name: 'life', weapon: 'none', anims: ['cast', 'death', 'sleep', 'sit', 'seat', 'eat', 'talk', 'tend', 'swim', 'float'] },
  { name: 'one', weapon: 'sword', anims: MOVE },
  { name: 'one_swing', weapon: 'sword', anims: ['attack', 'back', 'sweep', 'chop', 'thrust'] },
  { name: 'shield', weapon: 'sword', shield: true, anims: MOVE },
  { name: 'shield_swing', weapon: 'sword', shield: true, anims: ['attack', 'back', 'sweep', 'chop', 'thrust'] },
  { name: 'heavy', weapon: 'greatsword', anims: MOVE },
  { name: 'heavy_swing', weapon: 'greatsword', anims: ['attack', 'back', 'sweep', 'chop', 'thrust'] },
  { name: 'pole', weapon: 'spear', anims: MOVE },
  { name: 'pole_swing', weapon: 'spear', anims: ['attack', 'back', 'sweep', 'chop', 'thrust'] },
  { name: 'staff_swing', weapon: 'staff', anims: ['attack'] },
  { name: 'wand_swing', weapon: 'wand', anims: ['attack'] },
  { name: 'knife_swing', weapon: 'knife', anims: ['attack'] },
  { name: 'dual', weapon: 'dual', anims: MOVE },
  { name: 'dual_swing', weapon: 'dual', anims: ['attack', 'back', 'sweep', 'chop', 'thrust'] },
  { name: 'bow', weapon: 'bow', anims: [...MOVE, 'attack'] },
  { name: 'crossbow', weapon: 'crossbow', anims: [...MOVE, 'attack'] },
  { name: 'book', weapon: 'grimoire', anims: [...MOVE, 'attack'] },
  { name: 'sack', weapon: 'sack', anims: ['idle', 'walk', 'run'] },
];
