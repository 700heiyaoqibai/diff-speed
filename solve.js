// Fast drop-in for makefun-diff 1.0.0: same edit script (prefix/suffix trim, then Myers's greedy
// search, furthest-x with the deletion winning ties, no edge pruning, snakes over equal lines),
// same patch format. Optimized: lines are interned to integer ids, the search runs on typed
// arrays with a compact per-d trace, and no path objects are allocated.

const FORMAT = 'makefun-diff/1';
const CONTEXT = 3;
const KEEP = 0, DELETE = 1, INSERT = 2;
const NEG = -1073741824;

/** Tokenize both texts, interning lines (with their "\n", or lack of it) to integer ids. */
function tokenizePair(oldText, newText) {
  const map = new Map();
  let nextId = 0;
  const intern = (s) => {
    let id = map.get(s);
    if (id === undefined) { id = nextId++; map.set(s, id); }
    return id;
  };
  const cut = (text) => {
    const lines = [];
    const ids = [];
    let pos = 0;
    const len = text.length;
    while (pos < len) {
      const nl = text.indexOf('\n', pos);
      if (nl === -1) { const s = text.slice(pos); lines.push(s); ids.push(intern(s)); break; }
      const s = text.slice(pos, nl + 1);
      lines.push(s); ids.push(intern(s));
      pos = nl + 1;
    }
    return { lines, ids: Uint32Array.from(ids) };
  };
  const a = cut(oldText);
  const b = cut(newText);
  return { aLines: a.lines, aIds: a.ids, bLines: b.lines, bIds: b.ids };
}

/**
 * The edit ops of aIds -> bIds (the middle, after prefix/suffix trim), as three parallel
 * arrays in forward order: kind (KEEP/DELETE/INSERT) and the index into aIds / bIds.
 */
function middleOps(a, b) {
  const N = a.length, M = b.length;
  if (N === 0 && M === 0) return null;
  if (N === 0) {
    const kinds = new Uint8Array(M).fill(INSERT);
    return { kinds, total: M };
  }
  if (M === 0) {
    const kinds = new Uint8Array(N).fill(DELETE);
    return { kinds, total: N };
  }
  const maxD = N + M;
  const W = 2 * maxD + 3;
  const off = maxD + 1;
  let vPrev = new Int32Array(W).fill(NEG);
  // d = 0: the snake from (0,0).
  let x0 = 0;
  while (x0 < N && x0 < M && a[x0] === b[x0]) x0++;
  vPrev[off] = x0;
  // trace[d] = compact copy of V after d edits, indices k=-d..d (step 2) at [k+d].
  const trace = [Int32Array.of(x0)];
  let D = -1;
  if (x0 >= N && x0 >= M) D = 0;
  let vCurr = new Int32Array(W);
  for (let d = 1; D < 0 && d <= maxD; d++) {
    vCurr.fill(NEG, off - d - 2, off + d + 3);
    for (let k = -d; k <= d; k += 2) {
      // Candidates from V_{d-1}: deletion (prev diagonal k-1) and insertion (prev diagonal k+1).
      let x;
      if (k === -d) {
        const xp = vPrev[off + k + 1];
        if (xp === NEG || xp - (k + 1) >= M) { vCurr[off + k] = NEG; continue; }
        x = xp; // insertion: x unchanged, y grows by 1
      } else if (k === d) {
        const xp = vPrev[off + k - 1];
        if (xp === NEG || xp >= N) { vCurr[off + k] = NEG; continue; }
        x = xp + 1; // deletion
      } else {
        const xd = vPrev[off + k - 1];
        const xi = vPrev[off + k + 1];
        const canD = xd !== NEG && xd < N;
        const canI = xi !== NEG && xi - (k + 1) < M;
        if (!canD && !canI) { vCurr[off + k] = NEG; continue; }
        // Furthest into the old text wins; the deletion wins a tie (candidate x equal).
        if (canD && (!canI || xd + 1 >= xi)) x = xd + 1;
        else x = xi;
      }
      let y = x - k;
      while (x < N && y < M && a[x] === b[y]) { x++; y++; }
      vCurr[off + k] = x;
      if (x >= N && y >= M) { D = d; break; }
    }
    const row = new Int32Array(2 * d + 1);
    row.set(vCurr.subarray(off - d, off + d + 1));
    trace.push(row);
    const t = vPrev; vPrev = vCurr; vCurr = t;
  }
  if (D < 0) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack from (N, M) through the trace, mirroring the forward choices.
  const total = N + M;
  const kinds = new Uint8Array(total);
  let fill = total; // we write ops backwards from the end; the used part is kinds[fill..]
  let cx = N, cy = M;
  const vp = (d, k) => {
    if (k < -d || k > d) return NEG;
    return trace[d][k + d];
  };
  for (let d = D; d >= 1; d--) {
    const k = cx - cy;
    let prevK, isInsert;
    if (k === -d) { prevK = k + 1; isInsert = true; }
    else if (k === d) { prevK = k - 1; isInsert = false; }
    else {
      const xd = vp(d - 1, k - 1);
      const xi = vp(d - 1, k + 1);
      const canD = xd !== NEG && xd < N;
      const canI = xi !== NEG && xi - (k + 1) < M;
      if (canD && (!canI || xd + 1 >= xi)) { prevK = k - 1; isInsert = false; }
      else { prevK = k + 1; isInsert = true; }
    }
    const xp = vp(d - 1, prevK);
    const yp = xp - prevK;
    const sx = isInsert ? xp : xp + 1; // point right after the edit, before the snake
    const sy = isInsert ? yp + 1 : yp;
    // The snake from (sx, sy) to (cx, cy): keeps, written backwards.
    let keeps = cx - sx;
    while (keeps-- > 0) kinds[--fill] = KEEP;
    kinds[--fill] = isInsert ? INSERT : DELETE;
    cx = xp; cy = yp;
  }
  // The d = 0 snake: the remaining keeps at the start.
  let keeps = cx;
  while (keeps-- > 0) kinds[--fill] = KEEP;
  return { kinds: kinds.subarray(fill), total: total - fill };
}

export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const { aLines, aIds, bLines, bIds } = tokenizePair(input.old, input.new);
  const n = aIds.length, m = bIds.length;
  let prefix = 0;
  while (prefix < n && prefix < m && aIds[prefix] === bIds[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && aIds[n - 1 - suffix] === bIds[m - 1 - suffix]) suffix++;

  // Op stream over the whole texts: prefix keeps, middle ops, suffix keeps.
  // We walk it once to collect change runs, exactly as the reference patch does.
  const midA = aIds.subarray(prefix, n - suffix);
  const midB = bIds.subarray(prefix, m - suffix);
  const mid = middleOps(midA, midB);

  const changes = [];
  let deleted = 0, inserted = 0;
  {
    let o = 0, p = 0;
    const note = (kind) => {
      if (kind === KEEP) { o++; p++; return; }
      let c = changes.length ? changes[changes.length - 1] : undefined;
      if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
        c = { o, p, dels: 0, ins: 0 };
        changes.push(c);
      }
      if (kind === DELETE) { c.dels++; o++; deleted++; }
      else { c.ins++; p++; inserted++; }
    };
    for (let i = 0; i < prefix; i++) note(KEEP);
    if (mid) for (let i = 0; i < mid.kinds.length; i++) note(mid.kinds[i]);
    for (let i = 0; i < suffix; i++) note(KEEP);
  }

  const hunks = [];
  for (const c of changes) {
    const h = hunks.length ? hunks[hunks.length - 1] : undefined;
    const prev = h ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  const pushLine = (op, line) => {
    if (line.charCodeAt(line.length - 1) === 10) out.push(op + line);
    else out.push(op + line + '\n%\n');
  };
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) pushLine('=', aLines[at]);
      for (let i = 0; i < c.dels; i++) pushLine('-', aLines[c.o + i]);
      for (let i = 0; i < c.ins; i++) pushLine('+', bLines[c.p + i]);
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) pushLine('=', aLines[at]);
  }
  return out.join('');
}
