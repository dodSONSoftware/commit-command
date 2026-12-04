// Match words and punctuation first so shared letters in unrelated words do not
// interrupt a highlight. Trim common characters at each edit's boundaries.
export type TextRange = [start: number, end: number];

export function lineHighlights(
  before: string,
  after: string,
): [TextRange[], TextRange[]] {
  const removed: TextRange[] = [];
  const added: TextRange[] = [];
  function edit(a: number, endA: number, b: number, endB: number) {
    // Compare code points so an edited emoji keeps both halves of its surrogate pair.
    const left = Array.from(before.slice(a, endA));
    const right = Array.from(after.slice(b, endB));
    let first = 0;
    let lastA = left.length;
    let lastB = right.length;
    while (first < lastA && first < lastB && left[first] === right[first]) {
      a += left[first].length;
      b += right[first++].length;
    }
    while (
      lastA > first &&
      lastB > first &&
      left[lastA - 1] === right[lastB - 1]
    ) {
      endA -= left[--lastA].length;
      endB -= right[--lastB].length;
    }
    if (a < endA) removed.push([a, endA]);
    if (b < endB) added.push([b, endB]);
  }
  const tokens = /[\p{L}\p{N}_]+|\s+|[^\s]/gu;
  const a = before.match(tokens) ?? [];
  const b = after.match(tokens) ?? [];
  const stride = b.length + 1;
  // Bound the longest-common-subsequence table for long generated/minified lines.
  if ((a.length + 1) * stride > 16384) {
    edit(0, before.length, 0, after.length);
    return [removed, added];
  }
  const lengths = new Uint16Array((a.length + 1) * stride);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const index = i * stride + j;
      lengths[index] =
        a[i] === b[j]
          ? 1 + lengths[index + stride + 1]
          : Math.max(lengths[index + stride], lengths[index + 1]);
    }
  }
  let i = 0,
    j = 0,
    offsetA = 0,
    offsetB = 0,
    startA = 0,
    startB = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      if (startA !== offsetA || startB !== offsetB)
        edit(startA, offsetA, startB, offsetB);
      offsetA += a[i++].length;
      offsetB += b[j++].length;
      startA = offsetA;
      startB = offsetB;
    } else if (lengths[(i + 1) * stride + j] >= lengths[i * stride + j + 1]) {
      offsetA += a[i++].length;
    } else {
      offsetB += b[j++].length;
    }
  }
  edit(startA, before.length, startB, after.length);
  return [removed, added];
}
