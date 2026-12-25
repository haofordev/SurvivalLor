/** What the big map shows, remembered in the browser. */
export interface MapPrefs {
  land: boolean;
  routes: boolean;
  quests: boolean;
}
const KEY = 'wso_map';
function load(): MapPrefs {
  const d: MapPrefs = { land: true, routes: true, quests: true };
  try {
    return { ...d, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<MapPrefs>) };
  } catch {
    return d;
  }
}
export const mapPrefs: MapPrefs = load();
export function setMapPref(k: keyof MapPrefs, v: boolean): void {
  mapPrefs[k] = v;
  try {
    localStorage.setItem(KEY, JSON.stringify(mapPrefs));
  } catch {
    /* private mode */
  }
}
export const prefSig = (): string => `${+mapPrefs.land}${+mapPrefs.routes}${+mapPrefs.quests}`;
