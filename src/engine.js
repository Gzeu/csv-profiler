/* Deterministic ingest -> normalize -> analyze -> score pipeline. Pure ESM. */
import { TOOL, VERSION, scoreReport, rulesFromFindings } from './rules.js';

export const analyze = function(raw) {
      const lines = String(raw || "").split(/\r?\n/).filter(l => l.trim());
      const delim = (lines[0] || "").includes("\t") ? "\t" : (lines[0] || "").includes(";") ? ";" : ",";
      const split = l => l.split(delim).map(x => x.trim().replace(/^"(.*)"$/, "$1"));
      const head = lines.length ? split(lines[0]) : [];
      const typeCount = head.map(() => ({number:0, boolean:0, empty:0, string:0}));
      const rows = new Set(), items = [];
      let badWidth = 0;
      lines.slice(1).forEach((line, i) => {
        const cells = split(line);
        if (cells.length !== head.length) { badWidth++; items.push({id:"WIDTH_MISMATCH", level:"high", where:"row " + (i+2), message:"Expected " + head.length + " columns, got " + cells.length}); }
        const key = cells.join("\u0001");
        if (rows.has(key)) items.push({id:"DUPLICATE_ROW", level:"warn", where:"row " + (i+2), message:"Identical row already present"});
        rows.add(key);
        cells.forEach((c, j) => {
          if (!typeCount[j]) return;
          if (!c) typeCount[j].empty++;
          else if (/^-?\d+(\.\d+)?$/.test(c)) typeNum(typeCount[j], "number");
          else if (/^(true|false)$/i.test(c)) typeNum(typeCount[j], "boolean");
          else typeNum(typeCount[j], "string");
        });
      });
      function typeNum(o, t) { o[t]++; }
      const inferred = head.map((h, i) => {
        const c = typeCount[i] || {number:0, boolean:0, empty:0, string:0};
        return {column:h || ("col" + (i+1)), type:c.string > c.number ? "string" : c.number > c.boolean ? "number" : c.boolean ? "boolean" : "empty", empty:c.empty};
      });
      return {
        tool: "csv-profiler",
        summary: "Profiled " + Math.max(0, lines.length - 1) + " rows × " + head.length + " columns (" + delimName(delimiterChar(delim)) + ").",
        metrics: {rows:Math.max(0, lines.length - 1), columns:head.length, badWidth, duplicates:items.filter(x => x.id === "DUPLICATE_ROW").length, columnsInferred:inferred},
        items
      };
      function delimiterChar(d) { return d === "\t" ? "TAB" : d === ";" ? "semicolon" : "comma"; }
      function delimName(n) { return n; }
    };

export function normalizeInput(raw, opts){
  let text = String(raw == null ? '' : raw).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const maxLines = Math.max(1, Number(opts && opts.maxLines) || 100000);
  const lines = text.split('\n');
  const truncated = lines.length > maxLines;
  return { text: truncated ? lines.slice(0, maxLines).join('\n') : text, truncated: truncated };
}

export function checksum(text){
  let h = 2166136261;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function ingest(raw, opts){
  const norm = normalizeInput(raw, opts);
  const bytes = new TextEncoder().encode(norm.text).length;
  return { text: norm.text, bytes: bytes, lines: norm.text ? norm.text.split('\n').length : 0, checksum: checksum(norm.text), truncated: norm.truncated };
}

export function analyzeDocument(raw, opts){
  const input = ingest(raw, opts);
  const parsed = analyze(input.text, opts) || { summary: '', metrics: {}, items: [] };
  const sc = scoreReport(parsed);
  const items = Array.isArray(parsed.items) ? parsed.items : [];
  return {
    tool: TOOL,
    version: VERSION,
    summary: parsed.summary || '',
    metrics: Object.assign({}, parsed.metrics || {}, {
      bytes: input.bytes, lines: input.lines, checksum: input.checksum,
      findings: items.length, score: sc.score, grade: sc.grade,
      high: sc.counts.high, warn: sc.counts.warn, info: sc.counts.info
    }),
    score: sc.score,
    grade: sc.grade,
    counts: sc.counts,
    items: items,
    rules: rulesFromFindings(parsed)
  };
}
