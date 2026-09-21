// The text a tester shares back (share sheet or clipboard) and the parser
// scripts/tallyVotes.ts reads it with. Plain text on purpose: there's no
// backend, and it pastes into any email or chat.
//
//   M4T-COLOR-VOTES v1
//   id: k3j9x2
//   build: <git sha>
//   device: <userAgent>
//   exported: <ISO time>
//   using: <main>|<animation>|<Theme setting>
//   votes: 37
//   apricot|apricot|L|+          main|animation|Light or Dark|+ up, = meh, - down
//
// No imports at runtime (only types, which node strips), so the tally script
// can load this file directly.

import type { ExplorerState, Vote } from './explorerState.ts';

export const EXPORT_HEADER = 'M4T-COLOR-VOTES v1';

const VOTE_CODE: Record<Vote, string> = { up: '+', meh: '=', down: '-' };
const CODE_VOTE: Record<string, Vote> = { '+': 'up', '=': 'meh', '-': 'down' };

export interface ExportMeta {
  build: string;
  userAgent: string;
  // What the tester is actually running right now -- the strongest signal of
  // all: what they chose to keep.
  using: string;
  now: Date;
}

export function buildVoteExport(state: ExplorerState, meta: ExportMeta): string {
  // combo keys are already `main|anim|L`, so a vote line is just key|code.
  const lines = Object.keys(state.votes)
    .sort()
    .map((k) => `${k}|${VOTE_CODE[state.votes[k]]}`);
  return [
    EXPORT_HEADER,
    `id: ${state.testerId}`,
    `build: ${meta.build}`,
    `device: ${meta.userAgent}`,
    `exported: ${meta.now.toISOString()}`,
    `using: ${meta.using}`,
    `votes: ${lines.length}`,
    ...lines,
    '',
  ].join('\n');
}

export interface ParsedExport {
  id: string;
  build: string;
  device: string;
  exported: string;
  using: string;
  // comboKey (`main|anim|L`) -> vote
  votes: Record<string, Vote>;
}

const VOTE_LINE = /^([\w-]+\|[\w-]+\|[LD])\|([+=-])$/;

// Every export block found in `text` (a file may hold several pasted one after
// another). Lines that aren't part of the format are ignored.
export function parseVoteExports(text: string): ParsedExport[] {
  const out: ParsedExport[] = [];
  let cur: ParsedExport | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === EXPORT_HEADER) {
      cur = { id: '', build: '', device: '', exported: '', using: '', votes: {} };
      out.push(cur);
      continue;
    }
    if (!cur) continue;
    const vote = VOTE_LINE.exec(line);
    if (vote) {
      cur.votes[vote[1]] = CODE_VOTE[vote[2]];
      continue;
    }
    const field = /^(id|build|device|exported|using): (.*)$/.exec(line);
    if (field) cur[field[1] as 'id' | 'build' | 'device' | 'exported' | 'using'] = field[2];
  }
  return out;
}
