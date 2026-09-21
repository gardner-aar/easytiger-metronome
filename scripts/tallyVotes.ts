// Tallies the Color Explorer votes testers send back (see docs/color-explorer.md).
//
//   node scripts/tallyVotes.ts votes-*.txt     files, each holding one or more exports
//   pbpaste | node scripts/tallyVotes.ts       or paste them on stdin
//
// A tester who shared more than once is counted once, by their LATEST export
// (same `id:` line). Scores: up +1, meh 0, down -1; means are per vote.

import { readFileSync } from 'node:fs';
import { ALL_PALETTES } from '../src/settings/explorerPalettes.ts';
import { parseVoteExports, type ParsedExport } from '../src/colorExplorer/voteExport.ts';

const SCORE = { up: 1, meh: 0, down: -1 } as const;
type Vote = keyof typeof SCORE;

const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const text = files.length ? files.map((f) => readFileSync(f, 'utf8')).join('\n') : readFileSync(0, 'utf8');

// Latest export per tester id (an export with no id is its own tester).
const latest = new Map<string, ParsedExport>();
parseVoteExports(text).forEach((e, i) => {
  const id = e.id || `anon-${i}`;
  const prev = latest.get(id);
  if (!prev || e.exported >= prev.exported) latest.set(id, e);
});
const testers = [...latest.values()];

interface Tally {
  n: number;
  up: number;
  meh: number;
  down: number;
}
const blank = (): Tally => ({ n: 0, up: 0, meh: 0, down: 0 });
const add = (t: Tally, v: Vote) => {
  t.n++;
  t[v]++;
};
const mean = (t: Tally) => (t.up - t.down) / t.n;
const fmt = (t: Tally) => `${mean(t).toFixed(2).padStart(5)}  n=${String(t.n).padStart(3)}  +${t.up} =${t.meh} -${t.down}`;
const label = (k: string) => (ALL_PALETTES as Record<string, { label: string }>)[k]?.label ?? k;

const matched = { L: new Map<string, Tally>(), D: new Map<string, Tally>() };
const asMain = new Map<string, Tally>();
const asAnim = new Map<string, Tally>();
const combos = new Map<string, Tally>();
const bump = (m: Map<string, Tally>, k: string, v: Vote) => {
  if (!m.has(k)) m.set(k, blank());
  add(m.get(k)!, v);
};

let total = 0;
for (const t of testers) {
  for (const [key, v] of Object.entries(t.votes)) {
    const [main, anim, mode] = key.split('|');
    total++;
    bump(asMain, main, v);
    bump(asAnim, anim, v);
    bump(combos, key, v);
    if (main === anim) bump(matched[mode as 'L' | 'D'], main, v);
  }
}

function table(title: string, m: Map<string, Tally>, name: (k: string) => string, limit = Infinity) {
  const rows = [...m.entries()].sort((a, b) => mean(b[1]) - mean(a[1]) || b[1].n - a[1].n);
  console.log(`\n${title}`);
  for (const [k, t] of rows.slice(0, limit)) console.log(`  ${name(k).padEnd(42)} ${fmt(t)}`);
}

console.log(`${testers.length} tester(s), ${total} vote(s)`);
for (const t of testers) console.log(`  ${t.id || '(no id)'}  ${Object.keys(t.votes).length} votes  build ${t.build}  using ${t.using}`);

table('Same palette on both areas -- Light', matched.L, label);
table('Same palette on both areas -- Dark', matched.D, label);
table('As MAIN area (any animation, any mode)', asMain, label);
table('As ANIMATION area (any main, any mode)', asAnim, label);
const comboName = (k: string) => {
  const [main, anim, mode] = k.split('|');
  return `${label(main)} + ${label(anim)} (${mode === 'L' ? 'Light' : 'Dark'})`;
};
const mixed = new Map([...combos].filter(([k]) => k.split('|')[0] !== k.split('|')[1]));
table('Best mixed combinations', mixed, comboName, 15);
console.log('\nWorst mixed combinations');
for (const [k, t] of [...mixed.entries()].sort((a, b) => mean(a[1]) - mean(b[1]) || b[1].n - a[1].n).slice(0, 15)) {
  console.log(`  ${comboName(k).padEnd(42)} ${fmt(t)}`);
}
