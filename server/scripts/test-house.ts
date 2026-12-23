/** Player house rules (shared/interiors.ts): layouts only grow, reserved tiles, placement. The server side (rooms, raids, saves) is in house-server.ts. No network. */
import { FURNITURE_MENU, HOUSE_EXIT, HOUSE_MAX_LEVEL, HOUSE_ROOM_H, HOUSE_ROOM_W, HOUSE_STARTER, Terrain, furnitureTiles, hasRight, houseFloors, houseLayout, houseReserved, houseStairs, parseRoom, houseRoom, placeWhere, roomPlacementError, BUILDINGS, type BuildingType, type RoomObject } from '../../shared/index';

let ok = 0;
let bad = 0;
function check(name: string, pass: boolean, info = ''): void {
  if (pass) ok++;
  else {
    bad++;
    console.log(`FAIL ${name} ${info}`);
  }
}
for (let f = 0; f < 3; f++) {
  for (let l = 1; l < HOUSE_MAX_LEVEL; l++) {
    const a = houseLayout(l, f);
    const b = houseLayout(l + 1, f);
    let lost = 0;
    a.forEach((t, i) => { if (t === Terrain.RoomFloor && b[i] !== Terrain.RoomFloor) lost++; });
    check(`floor ${f} level ${l} → ${l + 1} keeps every floor tile`, lost === 0, String(lost));
  }
}
for (let l = 1; l <= HOUSE_MAX_LEVEL; l++) {
  for (const f of houseFloors(l)) {
    const t = houseLayout(l, f);
    const start = f === 0 ? HOUSE_EXIT : houseStairs(l, f)[0];
    const seen = new Set<number>([start.y * HOUSE_ROOM_W + start.x]);
    for (const i of seen) for (const d of [1, -1, HOUSE_ROOM_W, -HOUSE_ROOM_W]) if (t[i + d] === Terrain.RoomFloor) seen.add(i + d);
    check(`level ${l} floor ${f} is one connected space`, seen.size === t.filter((x) => x === Terrain.RoomFloor).length);
    for (let x = 0; x < HOUSE_ROOM_W; x++) check('floor never touches the map edge', t[x] !== Terrain.RoomFloor && t[(HOUSE_ROOM_H - 1) * HOUSE_ROOM_W + x] !== Terrain.RoomFloor);
    for (const s of houseStairs(l, f)) check(`stairs of level ${l} floor ${f} stand on the floor and are reserved`, t[s.y * HOUSE_ROOM_W + s.x] === Terrain.RoomFloor && houseReserved(f, s.x, s.y));
  }
}
const put: RoomObject[] = [];
HOUSE_STARTER.forEach((s, i) => {
  const e = roomPlacementError(1, 0, put, s.type, s.x, s.y, s.rot);
  check(`starter ${s.type} fits level 1`, !e, e ?? '');
  put.push({ id: `b${i}`, ...s });
});
// Fill at random at every level: whatever was allowed stays allowed at every later level (an upgrade never invalidates it).
let seed = 7;
const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
const kinds = [...FURNITURE_MENU, 'workbench', 'forge', 'chest', 'cook_station'] as BuildingType[];
for (let run = 0; run < 30; run++) {
  const objs = [...put];
  const level = 1 + rnd(HOUSE_MAX_LEVEL);
  for (let k = 0; k < 60; k++) {
    const type = kinds[rnd(kinds.length)];
    const o = { id: `r${k}`, type, x: rnd(HOUSE_ROOM_W), y: rnd(HOUSE_ROOM_H), rot: rnd(4) };
    if (!roomPlacementError(level, 0, objs, type, o.x, o.y, o.rot)) objs.push(o);
  }
  for (let l = level; l <= HOUSE_MAX_LEVEL; l++) {
    for (const o of objs) {
      const wall = o.type === 'painting' || o.type === 'trophy'; // the wall behind may open up; the piece stays, nothing is lost
      const e = roomPlacementError(l, 0, objs, o.type, o.x, o.y, o.rot ?? 0, o.id);
      check(`placed at ${level}, still valid at ${l}: ${o.type}`, wall || !e, e ?? '');
      const t = houseLayout(l, 0);
      check('stands on the floor', furnitureTiles(o).every((c) => t[c.y * HOUSE_ROOM_W + c.x] === Terrain.RoomFloor));
    }
  }
}
check('campfire stays outside', !!roomPlacementError(8, 0, [], 'campfire', 9, 12, 0) && placeWhere('campfire') === 'outdoor');
check('exit is reserved', !!roomPlacementError(8, 0, [], 'table', HOUSE_EXIT.x, HOUSE_EXIT.y, 0));
{
  // A full row between the door and the home chest: the last chair must be refused.
  const row: RoomObject[] = [put[0]];
  let refused = '';
  for (let x = 8; x <= 14 && !refused; x++) {
    refused = roomPlacementError(1, 0, row, 'chair', x, 13, 0) ?? '';
    if (!refused) row.push({ id: `w${x}`, type: 'chair', x, y: 13 });
  }
  check('walling off the home chest is refused', refused.startsWith('Chặn mất lối đi'), refused);
}
check('rights', hasRight(undefined, 'a', 'b', true, 'use') && !hasRight(undefined, 'a', 'b', false, 'visit') && hasRight({ visit: 'all', town: false, guests: {} }, 'a', 'b', false, 'visit') && !hasRight({ visit: 'all', town: false, guests: {} }, 'a', 'b', true, 'use') && hasRight({ visit: 'guests', town: false, guests: { b: 'build' } }, 'a', 'b', false, 'use'));
check('room ids', JSON.stringify(parseRoom(houseRoom('b12', 1))) === JSON.stringify({ kind: 'house', core: 'b12', floor: 1 }) && parseRoom('st_bd3')?.kind === 'site' && !parseRoom('dg_1'));
check('every indoor type has a definition', kinds.every((k) => !!BUILDINGS[k]));
await import('./house-server').then((m) => m.run(check));
console.log(`test-house: ${ok}/${ok + bad} passed`);
process.exit(bad ? 1 : 0);
