const m = require("./src/model");
const c = m.scenarios.reroute,
  p = m.trace(c, 101),
  pi = m.run(c, p, "PI"),
  cal = m.run(c, p, "CalPI");
const x = (t) => 75 + (t - 60) * 8.7,
  y = (v) => 286 - v * 3.2;
let svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="520" viewBox="0 0 1080 520"><rect width="1080" height="520" rx="16" fill="#f5f8fc"/><g font-family="Arial,sans-serif" fill="#19334a">';
function label(x, y, t, size = 15, attr = "") {
  svg +=
    '<text x="' +
    x +
    '" y="' +
    y +
    '" font-size="' +
    size +
    '" ' +
    attr +
    ">" +
    t +
    "</text>";
}
label(
  36,
  39,
  "PTP OFFSETLAB    /    ROUTE CHANGE     +40 μs → −40 μs",
  14,
  'font-weight="bold" fill="#394cc2"',
);
label(
  36,
  80,
  "The servo reads zero. The clocks are 40 μs apart.",
  31,
  'font-weight="bold"',
);
for (let v = -40; v <= 40; v += 10) {
  svg += '<path d="M75 ' + y(v) + 'H1020" stroke="#d7dfe8"/>';
  label(60, y(v) + 5, v, 15, 'text-anchor="end"');
}
for (let t = 60; t <= 160; t += 20)
  label(x(t), 464, t + " s", 14, 'text-anchor="middle"');
svg += '<path d="M423 115V435" stroke="#58728d" stroke-dasharray="5 4"/>';
label(434, 123, "Path reversal", 14);
const lines = [
  [pi, "truth", "#be421f", "PI · true offset", 20],
  [cal, "truth", "#324cb4", "Stale calibration · true offset", 40],
  [cal, "error", "#00776a", "Calibrated servo reading", 0],
];
for (const [data, k, color, title, value] of lines) {
  let d = "",
    pen = false;
  for (const r of data.filter((r) => r.t >= 60 && r.t <= 160)) {
    if (r[k] === null) {
      pen = false;
      continue;
    }
    d += (pen ? "L" : "M") + x(r.t).toFixed(1) + " " + y(r[k]).toFixed(1);
    pen = true;
  }
  svg +=
    '<path d="' +
    d +
    '" stroke="' +
    color +
    '" fill="none" stroke-width="2.7"/>';
  label(
    747,
    y(value) - 12,
    title,
    16,
    'fill="' + color + '" font-weight="bold"',
  );
}
label(
  37,
  499,
  "Offset (μs)   •   One simulated run, seed 101   •   External calibration held at +40 μs   •   2 Hz sampling",
  15,
);
require("node:fs").writeFileSync("results/offset.svg", svg + "</g></svg>");
