// 入口・出口・ジャンクションの読み分けと、分岐で進まない側の道の向きの試験。ブラウザなしで動く。リポジトリ直下で `node tests/ramps.mjs`
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, a); return html.slice(i, j); };
const code = cut('const kmhOf=', 'async function names(') + cut('const sideWord=', "\n$('play')");
const util = cut('const toM=', 'const fromGeo=');
const lib = new Function('said', 'set', 'spoken', `const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));${util}const speak=t=>spoken.push(t);${code};return{guide,announce,nth,landmark,spot}`);

// OSRMのstepsを組み立てる。cls: その区間の道の種別（motorway/toll）
const P = [135.9, 35.0];
const step = (type, modifier, km, kmh, cls = [], extra = {}) => ({
  distance: km * 1000, duration: kmh ? km * 3600 / kmh : 0, name: '',
  maneuver: { type, modifier, location: P }, intersections: [{ classes: cls }], ...extra });
const MW = ['motorway', 'toll'];

const run = (steps, gaps = [2000, 200]) => {
  const spoken = [], { guide, announce } = lib({}, { voice: true }, spoken);
  const man = guide(steps);
  man.forEach((t, i) => { t.s = i * 1e5; for (const g of (t.hw ? gaps : [300, 80])) announce(t, g); });
  return { man, spoken };
};
const only = (man, type) => man.filter(t => t.exit || t.entry || t.hw)[0];

// 1. 国道バイパス（trunk）から高速の入口。OSRMは off ramp を返すが、読み上げは「入口」
{
  const { man, spoken } = run([
    step('depart', '', 2, 60),
    step('turn', 'left', 3, 70),                                   // 国道バイパス（trunk）: 種別なし
    step('off ramp', 'slight left', 0.8, 40, MW, { destinations: 'E1: 名古屋' }),
    step('fork', 'slight right', 0.5, 40, MW),
    step('merge', 'slight left', 20, 90, MW),
    step('arrive', '', 0, 0)]);
  const t = only(man);
  assert.equal(t.entry, true); assert.equal(t.exit, false);
  assert(spoken.some(s => s.includes('入口')) && !spoken.some(s => s.includes('出口')), spoken);
}
// 2. 高速から一般道へ降りる出口
{
  const { man, spoken } = run([
    step('depart', '', 1, 90, MW),
    step('off ramp', 'slight left', 0.7, 40, MW, { destinations: '大津' }),
    step('end of road', 'right', 2, 30),
    step('arrive', '', 0, 0)]);
  const t = only(man);
  assert.equal(t.exit, true); assert.equal(t.entry, false);
  assert(spoken.some(s => s.includes('出口')), spoken);
}
// 3. ジャンクション（高速から高速へ）は「分岐」
{
  const { man, spoken } = run([
    step('depart', '', 5, 90, MW),
    step('off ramp', 'slight right', 1.5, 60, MW, { destinations: 'E1A: 新名神' }),
    step('merge', 'slight left', 10, 90, MW),
    step('arrive', '', 0, 0)]);
  const t = only(man);
  assert.equal(t.exit, false); assert.equal(t.entry, false);
  assert(spoken.some(s => s.includes('分岐')) && !spoken.some(s => /出口|入口/.test(s)), spoken);
}
// 4. 市街地の交差点から入口へ曲がる（on ramp）。曲がり角として案内し「入口」と添える
{
  const { man, spoken } = run([
    step('depart', '', 1, 30),
    step('on ramp', 'left', 0.6, 40, MW, { destinations: 'E1: 大阪' }),
    step('merge', 'slight right', 10, 90, MW),
    step('arrive', '', 0, 0)]);
  const t = man[0];
  assert.equal(t.entry, true); assert.equal(t.hw, false);
  assert(spoken.some(s => s.includes('左、入口です') && s.includes('大阪方面')), spoken);
}
// 5. 種別が返らないとき（速さで推定）
{
  const bare = s => s.map(x => ({ ...x, intersections: [{}] }));
  const e = run(bare([step('depart', '', 2, 40), step('off ramp', 'slight left', 0.8, 40), step('merge', 'slight left', 20, 90), step('arrive', '', 0, 0)]));
  assert.equal(only(e.man).entry, true);
  const x = run(bare([step('depart', '', 5, 90), step('off ramp', 'slight left', 0.7, 40), step('end of road', 'right', 2, 30), step('arrive', '', 0, 0)]));
  assert.equal(only(x.man).exit, true);
  const j = run(bare([step('depart', '', 5, 90), step('off ramp', 'slight right', 1.5, 60), step('merge', 'slight left', 10, 90), step('arrive', '', 0, 0)]));
  assert.equal(only(j.man).exit, false); assert.equal(only(j.man).entry, false);
}
// 6. 入口の直後に方面の分岐が続いても、入口のあとの道を見て決める
{
  const { man } = run([
    step('depart', '', 2, 50),
    step('off ramp', 'slight left', 0.4, 40, MW),
    step('fork', 'slight left', 0.3, 40, MW),
    step('fork', 'slight right', 0.3, 40, MW),
    step('merge', 'slight left', 10, 90, MW),
    step('arrive', '', 0, 0)]);
  assert.equal(man[0].entry, true);
}
// 7. 分岐で進まない側の道の向き（画面に描く）。来た道と真横より後ろの道は入れない
{
  const it = { classes: MW, bearings: [180, 345, 15, 90], in: 0, out: 1 };
  const { man } = run([
    step('depart', '', 5, 90, MW),
    step('fork', 'slight left', 3, 90, MW, { intersections: [it] }),
    step('arrive', '', 0, 0)]);
  assert.deepEqual(man[0].br, [+(15 * Math.PI / 180).toFixed(3)]);
  const { man: m2 } = run([step('depart', '', 1, 30), step('turn', 'right', 1, 30, [], { intersections: [{ bearings: [180, 90, 0], in: 0, out: 1 }] }), step('arrive', '', 0, 0)]);
  assert.equal(m2[0].br, null); // ふつうの曲がり角には描かない
}
// 8. 一般道の曲がり角。進まない道と、手前150mの脇道を拾い、何本目かを数える
{
  const d = x => +(x * Math.PI / 180).toFixed(3), at = m => [135.9, 35 + m / 110950];   // 北へ m メートル
  const it = (m, bearings, i, o, entry) => ({ location: at(m), bearings, in: i, out: o, entry: entry || bearings.map((_, j) => j !== i) });
  const mk = (ps, corner) => guideOf([
    { ...step('depart', '', .3, 30), maneuver: { type: 'depart', location: at(0) }, intersections: [{ location: at(0), bearings: [0], out: 0, entry: [true] }, ...ps] },
    { ...step('turn', 'left', .3, 30), maneuver: { type: 'turn', modifier: 'left', location: at(300) }, intersections: [corner] },
    step('arrive', '', 0, 0)])[0];
  const { guide: guideOf, nth } = lib({}, {}, []);
  const corner = it(300, [0, 90, 180, 270], 2, 3, [true, false, false, true]), west = m => it(m, [0, 180, 270], 1, 0);
  const t = { ...mk([west(100), west(200), it(250, [0, 90, 180], 2, 0)], corner), s: 300 };
  assert.deepEqual(t.cr, { i: 0, o: d(270), r: [[0, 1], [d(90), 0]] });     // 直進は灰色、右は進入できない
  assert.deepEqual(t.sd.map(q => Math.round(q.b)), [50, 100]);                // 200m手前の道は入れない
  assert.equal(t.br, null);
  assert.equal(nth(t, 160), 2);                                               // 右の脇道は数えない
  assert.equal(nth(t, 195), 0);                                               // 脇道の真横では出さない
  assert.equal(nth(t, 230), 0);                                               // 次の道なら「1本目」とは出さない
  assert.equal(nth({ ...mk([west(200), west(212)], corner), s: 300 }, 160), 0); // 道どうしが近い
  const five = it(300, [0, 180, 225, 270], 1, 3);
  assert.equal(nth({ ...mk([west(200)], five), s: 300 }, 160), 0);            // 同じ側に2本ある五差路
  assert.equal(mk([], { location: at(300), bearings: [180, 270], in: 0, out: 1 }).cr, null); // ただの曲がり道
}
// 9. 目印。進行方向から見た位置と、選び方
{
  const spoken = [], { landmark, spot, announce } = lib({}, { voice: true, lm: true }, spoken), H = Math.PI / 2;
  const el = (e, n, tags) => ({ lat: 35 + n / 110950, lon: 135.9 + e / (111320 * Math.cos(35 * Math.PI / 180)), tags });
  const m = { p: [35, 135.9], cr: { i: H, o: 0, r: [[Math.PI, 1]] } };             // 東へ進んで北（左）へ曲がる丁字路
  const shop = el(-20, 20, { shop: 'convenience', name: '見本 大津店', brand: '見本' });
  const bank = el(-12, -12, { amenity: 'bank', name: '銀行' });
  const lm = landmark([bank, shop, el(5, 5, { shop: 'clothes', name: '服' }), el(60, 0, { amenity: 'fuel', name: '遠い' })], m);
  assert.deepEqual(lm, { n: '見本', f: -20, r: -20 });                             // 少し遠くてもコンビニ。店名より系列名
  const t = { ...m, lm, s: 300, right: false };
  assert.equal(spot(t).w, '左手前');
  assert.equal(spot({ ...t, lm: { n: 'x', f: 20, r: 1 } }).w, '正面');
  assert.equal(spot({ ...t, cr: { ...m.cr, r: [[H, 1]] }, lm: { n: 'x', f: 20, r: 1 } }), null); // 直進の道がある
  assert.equal(spot({ ...t, lm: { n: 'x', f: 1, r: 20 } }), null);
  assert.equal(landmark([], m), null);
  announce(t, 290); announce(t, 75);
  assert(spoken[0].includes('目印は、左手前の見本です') && !spoken[1].includes('目印'), spoken);
  const off = []; lib({}, { voice: true, lm: false }, off).announce(t, 290); assert(!off[0].includes('目印'));
}
console.log('OK');
