// The copy of a page that goes to students: every ask(...) call keeps its question but loses its answer,
// so the answers never reach a student's browser. The teacher's browser checks the answers.
// Works on the source text: strings ("…", where \" is the only escape) and comments are skipped, and inside an
// ask( … ) call, `answer: <value>` at the top of its options object becomes `answer: ""`. Line numbers don't change.

/** the source with every ask() answer replaced by "" (no answer) */
export function redactAnswers(src: string): string {
  let out = '', i = 0;
  const n = src.length;
  /** index just past the string or comment starting at j, or -1 if there is none */
  const skip = (j: number): number => {
    if (src[j] === '"') { j++; while (j < n && src[j] !== '"') j += src[j] === '\\' && src[j + 1] === '"' ? 2 : 1; return Math.min(n, j + 1); }
    if (src[j] === '/' && src[j + 1] === '/') { while (j < n && src[j] !== '\n') j++; return j; }
    if (src[j] === '/' && src[j + 1] === '*') { const e = src.indexOf('*/', j + 2); return e < 0 ? n : e + 2; }
    return -1;
  };
  const idAt = (j: number) => /[A-Za-z_]/.test(src[j] ?? '') && !/[A-Za-z0-9_]/.test(src[j - 1] ?? '');
  while (i < n) {
    const e = skip(i);
    if (e >= 0) { out += src.slice(i, e); i = e; continue; }
    if (idAt(i) && src.startsWith('ask', i) && !/[A-Za-z0-9_]/.test(src[i + 3] ?? '')) {
      let j = i + 3; while (j < n && /[ \t]/.test(src[j])) j++;
      if (src[j] === '(') { const end = callEnd(j); out += redactCall(src.slice(i, end)); i = end; continue; }
    }
    out += src[i++];
  }
  return out;

  /** index just past the ) that closes the ( at j (or the end of the text) */
  function callEnd(j: number): number {
    let depth = 0;
    while (j < n) {
      const e = skip(j); if (e >= 0) { j = e; continue; }
      const c = src[j];
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') { depth--; if (depth === 0) return j + 1; }
      j++;
    }
    return n;
  }
}

/** one ask( … ) call: `answer:` keys directly inside a {…} at depth 2 (the options object) become "" */
function redactCall(call: string): string {
  let out = '', i = 0, depth = 0; const n = call.length;
  const stack: string[] = [];
  const skipAt = (j: number): number => {
    if (call[j] === '"') { j++; while (j < n && call[j] !== '"') j += call[j] === '\\' && call[j + 1] === '"' ? 2 : 1; return Math.min(n, j + 1); }
    if (call[j] === '/' && call[j + 1] === '/') { while (j < n && call[j] !== '\n') j++; return j; }
    if (call[j] === '/' && call[j + 1] === '*') { const e = call.indexOf('*/', j + 2); return e < 0 ? n : e + 2; }
    return -1;
  };
  while (i < n) {
    const e = skipAt(i);
    if (e >= 0) { out += call.slice(i, e); i = e; continue; }
    const c = call[i];
    if (c === '(' || c === '[' || c === '{') { stack.push(c); depth++; out += c; i++; continue; }
    if (c === ')' || c === ']' || c === '}') { stack.pop(); depth--; out += c; i++; continue; }
    // `answer` key in the options object: ask( → depth 1, { → depth 2
    if (depth === 2 && stack[1] === '{' && /[A-Za-z_]/.test(c) && !/[A-Za-z0-9_]/.test(call[i - 1] ?? '')) {
      const m = /^(answer)(\s*):/.exec(call.slice(i));
      if (m) {
        out += m[0] + ' ""'; i += m[0].length;
        // skip the value: up to the next , or } at this depth (strings, comments and brackets inside are skipped whole)
        let d = 0;
        while (i < n) {
          const e2 = skipAt(i);
          if (e2 >= 0) { out += call.slice(i, e2).replace(/[^\n]/g, ''); i = e2; continue; }
          const ch = call[i];
          if (d === 0 && (ch === ',' || ch === '}')) break;
          if (ch === '(' || ch === '[' || ch === '{') d++; else if (ch === ')' || ch === ']' || ch === '}') d--;
          if (ch === '\n') out += '\n';
          i++;
        }
        continue;
      }
    }
    out += c; i++;
  }
  return out;
}
