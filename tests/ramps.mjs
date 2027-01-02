// 入口・出口・ジャンクションの読み分けと、分岐で進まない側の道の向きの試験。ブラウザなしで動く。リポジトリ直下で `node tests/ramps.mjs`
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i >= 0 && j > i, a); return html.slice(i, j); };
const code = cut('const kmhOf=', 'async function names(') + cut('const sideWord=', "\n$('play')");
const lib = new Function('said', 'set', 'spoken', `const speak=t=>spoken.push(t);${code};return{guide,announce}`);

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
console.log('OK');
