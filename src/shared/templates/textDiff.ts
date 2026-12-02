export type DiffRowKind = 'equal' | 'added' | 'removed' | 'changed';

export interface LineDiffRow {
  kind: DiffRowKind;
  leftLineNumber: number | null;
  rightLineNumber: number | null;
  leftText: string;
  rightText: string;
}

export interface LineDiffResult {
  rows: LineDiffRow[];
  stats: {
    equal: number;
    added: number;
    removed: number;
    changed: number;
  };
}

/**
 * Calcula comparação linha a linha (LCS + agrupamento de alterações) entre duas versões de minuta/contrato.
 */
export function computeLineDiff(leftRaw: string, rightRaw: string): LineDiffResult {
  const left = leftRaw.split(/\r?\n/);
  const right = rightRaw.split(/\r?\n/);

  if (left.length * right.length > 400_000) {
    const maxLen = Math.max(left.length, right.length);
    const rows: LineDiffRow[] = [];
    const stats = { equal: 0, added: 0, removed: 0, changed: 0 };
    for (let i = 0; i < maxLen; i += 1) {
      const l = left[i];
      const r = right[i];
      if (l !== undefined && r !== undefined) {
        if (l === r) {
          stats.equal += 1;
          rows.push({ kind: 'equal', leftLineNumber: i + 1, rightLineNumber: i + 1, leftText: l, rightText: r });
        } else {
          stats.changed += 1;
          rows.push({ kind: 'changed', leftLineNumber: i + 1, rightLineNumber: i + 1, leftText: l, rightText: r });
        }
      } else if (l !== undefined) {
        stats.removed += 1;
        rows.push({ kind: 'removed', leftLineNumber: i + 1, rightLineNumber: null, leftText: l, rightText: '' });
      } else if (r !== undefined) {
        stats.added += 1;
        rows.push({ kind: 'added', leftLineNumber: null, rightLineNumber: i + 1, leftText: '', rightText: r });
      }
    }
    return { rows, stats };
  }

  const m = left.length;
  const n = right.length;
  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));

  for (let i = m - 1; i >= 0; i -= 1) {
    const row = dp[i]!;
    const nextRow = dp[i + 1]!;
    for (let j = n - 1; j >= 0; j -= 1) {
      if (left[i] === right[j]) {
        row[j] = (nextRow[j + 1] ?? 0) + 1;
      } else {
        row[j] = Math.max(nextRow[j] ?? 0, row[j + 1] ?? 0);
      }
    }
  }

  type Op =
    | { kind: 'equal'; l: number; r: number; text: string }
    | { kind: 'removed'; l: number; text: string }
    | { kind: 'added'; r: number; text: string };

  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (left[i] === right[j]) {
      ops.push({ kind: 'equal', l: i + 1, r: j + 1, text: left[i] ?? '' });
      i += 1;
      j += 1;
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      ops.push({ kind: 'removed', l: i + 1, text: left[i] ?? '' });
      i += 1;
    } else {
      ops.push({ kind: 'added', r: j + 1, text: right[j] ?? '' });
      j += 1;
    }
  }
  while (i < m) {
    ops.push({ kind: 'removed', l: i + 1, text: left[i] ?? '' });
    i += 1;
  }
  while (j < n) {
    ops.push({ kind: 'added', r: j + 1, text: right[j] ?? '' });
    j += 1;
  }

  const rows: LineDiffRow[] = [];
  const stats = { equal: 0, added: 0, removed: 0, changed: 0 };
  let idx = 0;

  while (idx < ops.length) {
    const current = ops[idx]!;
    if (current.kind === 'equal') {
      stats.equal += 1;
      rows.push({
        kind: 'equal',
        leftLineNumber: current.l,
        rightLineNumber: current.r,
        leftText: current.text,
        rightText: current.text,
      });
      idx += 1;
      continue;
    }

    const removedBatch: Array<{ l: number; text: string }> = [];
    const addedBatch: Array<{ r: number; text: string }> = [];

    while (idx < ops.length && ops[idx]!.kind !== 'equal') {
      const op = ops[idx]!;
      if (op.kind === 'removed') removedBatch.push({ l: op.l, text: op.text });
      else if (op.kind === 'added') addedBatch.push({ r: op.r, text: op.text });
      idx += 1;
    }

    const maxPair = Math.max(removedBatch.length, addedBatch.length);
    for (let k = 0; k < maxPair; k += 1) {
      const rem = removedBatch[k];
      const add = addedBatch[k];
      if (rem && add) {
        stats.changed += 1;
        rows.push({
          kind: 'changed',
          leftLineNumber: rem.l,
          rightLineNumber: add.r,
          leftText: rem.text,
          rightText: add.text,
        });
      } else if (rem) {
        stats.removed += 1;
        rows.push({
          kind: 'removed',
          leftLineNumber: rem.l,
          rightLineNumber: null,
          leftText: rem.text,
          rightText: '',
        });
      } else if (add) {
        stats.added += 1;
        rows.push({
          kind: 'added',
          leftLineNumber: null,
          rightLineNumber: add.r,
          leftText: '',
          rightText: add.text,
        });
      }
    }
  }

  return { rows, stats };
}
