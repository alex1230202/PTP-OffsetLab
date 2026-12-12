const fs = require("node:fs"),
  m = require("./src/model");
const csv = (rows) =>
  [
    Object.keys(rows[0]).join(","),
    ...rows.map((x) => Object.values(x).join(",")),
  ].join("\n") + "\n";
const all = [],
  summary = [];
fs.mkdirSync("results", { recursive: true });
for (const [scenario, c] of Object.entries(m.scenarios)) {
  for (let seed = 101; seed <= 150; seed++) {
    const p = m.trace(c, seed);
    for (const method of m.strategies) {
      const rows = m.run(c, p, method);
      all.push({ scenario, method, seed, ...m.metrics(c, rows) });
      if (seed === 101 && scenario === "calibrated" && method === "PI")
        fs.writeFileSync("results/timestamps.csv", csv(rows));
    }
  }
  for (const method of m.strategies) {
    const g = all.filter((x) => x.method === method && x.scenario === scenario);
    const col = (k) => g.map((x) => x[k]).filter((x) => x !== null);
    const med = (k) => m.quantile(col(k), 0.5);
    summary.push({
      scenario,
      method,
      n: g.length,
      bias: med("bias"),
      p95: med("p95"),
      p95_q10: m.quantile(col("p95"), 0.1),
      p95_q90: m.quantile(col("p95"), 0.9),
      observed: med("observed"),
      raw: med("raw"),
      recovered: col("recovery").length,
      recovery: med("recovery"),
      lost: med("lost"),
      rejected: med("rejected"),
    });
  }
}
fs.writeFileSync("results/runs.csv", csv(all));
fs.writeFileSync("results/summary.csv", csv(summary));
fs.writeFileSync(
  "results/scenarios.json",
  JSON.stringify(m.scenarios, null, 2) + "\n",
);
const read = (f) => fs.readFileSync(f, "utf8");
fs.writeFileSync(
  "PTP-OffsetLab.html",
  read("src/view.html")
    .replace("/*MODEL*/", () => read("src/model.js"))
    .replace("/*SUMMARY*/", () => JSON.stringify(summary))
    .replace("/*UI*/", () => read("src/ui.js")),
);
