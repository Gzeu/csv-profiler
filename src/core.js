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
export function formatText(r){
  const lines = ["=== CSV Profiler ===", r.summary || "", ""];
  if (r.metrics) lines.push("Metrics: " + Object.entries(r.metrics).filter(([,v]) => typeof v !== "object").map(([k,v]) => k + "=" + v).join(", "));
  const items = Array.isArray(r.items) ? r.items : [];
  lines.push("", "Findings (" + items.length + "):");
  items.forEach((f, i) => lines.push((i + 1) + "). [" + (f.level || "info") + "] " + (f.where || "-") + " " + (f.id || "") + ": " + (f.message || "")));
  return lines.join("\n");
}
export function formatJson(r){ return JSON.stringify(r, null, 2); }
