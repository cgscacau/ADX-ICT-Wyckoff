// Exporta waypoints/decoração/tema das fases em JSON (usado por scripts/gen_maps.py para pintar os mapas).
import { LEVELS } from '../src/core/data';
import { Sim } from '../src/core/sim';
const out = LEVELS.map((lv) => { const s = new Sim(lv); return { id: lv.id, name: lv.name, waypoints: lv.waypoints, theme: lv.theme, seed: lv.decorSeed, decor: [...s.decor.keys()], path: [...s.pathTiles] }; });
console.log(JSON.stringify(out));
