// solve.js -- a fast drop-in for makefun-diff 1.0.0.
//
// Written from scratch from the rule stated in the competition's
// competition.yaml (and in the reference program's own header): for an
// input { old, new } return make.fun's own patch of the two texts as one
// JSON string.
//
// Lines are cut after every "\n" only ("\r" is part of a line); a last
// line with no "\n" is a line too. The edit script keeps the common
// prefix, then the common suffix of what is left; between them Myers's
// greedy search runs from the first lines, keeping on each diagonal the
// path reaching furthest into the old text and, when a deletion and an
// insertion reach the same point, the deletion's path; it never moves
// past either text's end, prunes no edge diagonal, and follows every run
// of equal lines as far as it goes; the first path to reach both ends is
// the script. The patch is a header line
// "makefun-diff/1 old=N new=M hunks=H deleted=D inserted=I", then per
// hunk "@ os ol ns nl" and one line per covered line prefixed "=", "-"
// or "+"; each change run lists deletions before insertions and shows up
// to 3 kept lines before and after it; two runs at most 6 kept lines
// apart share a hunk. A line ending its text with no newline is written
// with one and followed by a line "%". Identical texts are the header
// line alone.
//
// Speed: lines are interned to integer ids (one Map per call), the
// Myers search runs on typed arrays with a flat V-trace (one snapshot
// per edit count, snapshot d at offset d*d; Uint16 when the line counts
// fit, else Int32), and the patch is rendered in a single pass into an
// array joined once. Backtracking replays the forward choice rule from
// the stored snapshots, so the recovered script is exactly the forward
// search's first-reaching path.

const KEEP = 0;
const DEL = 1;
const INS = 2;

/** Split text into lines (each keeping its "\n", except possibly the last). */
function splitLines(text, map, lines, ids) {
  const len = text.length;
  let start = 0;
  while (start < len) {
    const nl = text.indexOf('\n', start);
    let line;
    if (nl === -1) {
      line = text.slice(start);
      start = len;
    } else {
      line = text.slice(start, nl + 1);
      start = nl + 1;
    }
    lines.push(line);
    let id = map.get(line);
    if (id === undefined) {
      id = map.size;
      map.set(line, id);
    }
    ids.push(id);
  }
}

export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const oldText = input.old;
  const newText = input.new;

  // Fast path: identical texts are the header line alone.
  if (oldText === newText) {
    let n = 0;
    let idx = -1;
    while ((idx = oldText.indexOf('\n', idx + 1)) !== -1) n++;
    if (oldText.length > 0 && oldText.charCodeAt(oldText.length - 1) !== 10) n++;
    return `makefun-diff/1 old=${n} new=${n} hunks=0 deleted=0 inserted=0\n`;
  }

  const map = new Map();
  const oldLines = [];
  const newLines = [];
  const oldIds = [];
  const newIds = [];
  splitLines(oldText, map, oldLines, oldIds);
  splitLines(newText, map, newLines, newIds);
  const a = Int32Array.from(oldIds);
  const b = Int32Array.from(newIds);
  const n = a.length;
  const m = b.length;

  // Common prefix, then common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

  const A = a.subarray(prefix, n - suffix);
  const B = b.subarray(prefix, m - suffix);
  const N = A.length;
  const M = B.length;

  // The runs of the edit script, in order, as { kind, count }.
  const runs = [];
  const pushRun = (kind, count) => {
    if (count <= 0) return;
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === kind) last.count += count;
    else runs.push({ kind, count });
  };
  pushRun(KEEP, prefix);

  if (N === 0 && M === 0) {
    // Nothing between prefix and suffix.
  } else if (N === 0) {
    pushRun(INS, M);
  } else if (M === 0) {
    pushRun(DEL, N);
  } else {
    myersRuns(A, B, N, M, pushRun);
  }

  pushRun(KEEP, suffix);

  // The change runs: each a stretch of deletions and insertions between
  // two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DEL) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 6 kept lines apart share one.
  const hunks = [];
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i];
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 6) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (let hi = 0; hi < hunks.length; hi++) {
    const h = hunks[hi];
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = first.o - 3 > 0 ? first.o - 3 : 0;
    const newStart = first.p - (first.o - oldStart);
    const after = n - (last.o + last.dels) < 3 ? n - (last.o + last.dels) : 3;
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (let ci = 0; ci < h.length; ci++) {
      const c = h[ci];
      for (; at < c.o; at++) pushLine(out, '=', oldLines[at]);
      for (let i = 0; i < c.dels; i++) pushLine(out, '-', oldLines[c.o + i]);
      for (let i = 0; i < c.ins; i++) pushLine(out, '+', newLines[c.p + i]);
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) pushLine(out, '=', oldLines[at]);
  }
  return out.join('');
}

/** One patch line: its op, the line, a newline, and "%" on a line of its own when it had none. */
function pushLine(out, op, line) {
  out.push(op, line);
  if (line.charCodeAt(line.length - 1) !== 10) out.push('\n%\n');
}

/**
 * Myers's greedy search on the interned middle sections A (N lines) and
 * B (M lines), emitting the script's runs through pushRun (which is
 * called with the runs in forward order: the d=0 keep run, then per
 * edit count d the one edit and the keep run that follows it).
 *
 * The forward pass keeps, for every edit count d, a snapshot of the
 * furthest x reached on each diagonal k (snapshot d at trace offset
 * d*d, diagonal k at d*d + d + k; SENT means the diagonal was not
 * reached). The backtrack replays the forward choice rule from those
 * snapshots, so it recovers exactly the forward search's path.
 *
 * Choice rule, per diagonal k at edit count d, from the previous
 * snapshot's diagonals k-1 (a deletion: x one past it) and k+1 (an
 * insertion: x unchanged): a candidate is out when its path was never
 * reached, when a deletion would move past the old text's end, or when
 * an insertion would move past the new text's end; of the candidates
 * left the one further into the old text wins, the deletion on a tie.
 * Written with -1 for "no candidate": del is the deletion's x, ins the
 * insertion's x, and the larger wins (equal x either way, so the tie
 * needs no separate case in the forward pass; the backtrack replays the
 * deletion-wins tie-break from the same values).
 */
function myersRuns(A, B, N, M, pushRun) {
  // Uint16 halves the trace (x is at most N) when it fits; else Int32.
  const narrow = N < 65535;
  const SENT = narrow ? 0xffff : -1;
  let capD = 4096;
  let tr = narrow ? new Uint16Array((capD + 1) * (capD + 1)) : new Int32Array((capD + 1) * (capD + 1));

  // d = 0: the snake from (0, 0). (y is x here, and past the new text's
  // end the other side reads undefined, which never equals a line id.)
  let x = 0;
  while (x < N && A[x] === B[x]) x++;
  tr[0] = x;
  let D = 0;
  let K = 0;
  let found = false;
  if (x === N && x === M) {
    pushRun(KEEP, x);
    return;
  }

  outer: for (let d = 1; d <= N + M; d++) {
    if (d > capD) {
      const ncap = capD * 2;
      const ntr = narrow ? new Uint16Array((ncap + 1) * (ncap + 1)) : new Int32Array((ncap + 1) * (ncap + 1));
      ntr.set(tr.subarray(0, d * d));
      tr = ntr;
      capD = ncap;
    }
    const basePrev = (d - 1) * (d - 1) + (d - 1);
    const baseCur = d * d + d;
    // vDown carries the previous iteration's vUp: the diagonal k-1 of
    // the previous snapshot is the diagonal k+1 read one step earlier.
    let vDown = SENT;
    let upIdx = basePrev - d + 1;
    let curIdx = baseCur - d;
    let k = -d;
    for (; k < d; k += 2, upIdx += 2, curIdx += 2) {
      const vUp = tr[upIdx];
      const del = vDown !== SENT && vDown < N ? vDown + 1 : -1;
      const ins = vUp !== SENT && vUp - 1 - k < M ? vUp : -1;
      x = del >= ins ? del : ins;
      if (x === -1) {
        tr[curIdx] = SENT;
        vDown = vUp;
        continue;
      }
      let y = x - k;
      while (x < N && A[x] === B[y]) {
        x++;
        y++;
      }
      tr[curIdx] = x;
      if (x === N && y === M) {
        D = d;
        K = k;
        found = true;
        break outer;
      }
      vDown = vUp;
    }
    // k === d: no insertion candidate, only the deletion from k-1.
    const del = vDown !== SENT && vDown < N ? vDown + 1 : -1;
    if (del === -1) {
      tr[curIdx] = SENT;
    } else {
      x = del;
      let y = x - d;
      while (x < N && A[x] === B[y]) {
        x++;
        y++;
      }
      tr[curIdx] = x;
      if (x === N && y === M) {
        D = d;
        K = k;
        found = true;
        break outer;
      }
    }
  }
  if (!found) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack: per edit count d, the keep run that follows its edit
  // (kept[d]) and the edit itself (eKind[d]: 1 delete, 2 insert).
  const kept = new Int32Array(D + 1);
  const eKind = new Int8Array(D + 1);
  x = tr[D * D + D + K];
  let k = K;
  for (let d = D; d >= 1; d--) {
    const basePrev = (d - 1) * (d - 1) + (d - 1);
    const vDown = k === -d ? SENT : tr[basePrev + k - 1];
    const vUp = k === d ? SENT : tr[basePrev + k + 1];
    const del = vDown !== SENT && vDown < N ? vDown + 1 : -1;
    const ins = vUp !== SENT && vUp - 1 - k < M ? vUp : -1;
    if (del >= ins) {
      eKind[d] = DEL;
      kept[d] = x - (vDown + 1);
      x = vDown;
      k = k - 1;
    } else {
      eKind[d] = INS;
      kept[d] = x - vUp;
      x = vUp;
      k = k + 1;
    }
  }
  kept[0] = x;

  pushRun(KEEP, kept[0]);
  for (let d = 1; d <= D; d++) {
    pushRun(eKind[d], 1);
    pushRun(KEEP, kept[d]);
  }
}
