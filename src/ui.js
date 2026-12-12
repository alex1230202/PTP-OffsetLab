const $ = (id) => document.getElementById(id),
  M = OffsetLab;
const names = {
  symmetric: "对称链路",
  asymmetric: "固定不对称",
  calibrated: "外部校准",
  holdover: "断链与漂移",
  congestion: "单向排队",
  combined: "复合扰动",
  reroute: "路径切换",
};
const methods = {
  P: "比例 P",
  PI: "普通 PI",
  GatePI: "门控 PI",
  CalPI: "校准 PI",
};
const specs = [
  ["delta", "正反向时延差", -100, 100, 2, "μs"],
  ["calibration", "外部校准值", -100, 100, 2, "μs"],
  ["drift", "从钟漂移", -30, 30, 1, "ppm"],
  ["jitter", "单向抖动幅度", 0, 8, 0.5, "μs"],
  ["loss", "单报文丢包率", 0, 45, 1, "%"],
  ["queue", "正向排队概率", 0, 35, 1, "%"],
];
const fmt = (v, n = 3) => (v == null ? "—" : v.toFixed(n));
const opts = (o) =>
  Object.entries(o)
    .map(([k, v]) => '<option value="' + k + '">' + v + "</option>")
    .join("");
$("method").innerHTML = opts(methods);
$("scenario").innerHTML = opts(names);
let key = "calibrated",
  c,
  rows,
  series;
for (const [id, name] of Object.entries(names)) {
  const b = document.createElement("button");
  b.id = "opt-" + id;
  b.textContent = name;
  b.onclick = () => preset(id);
  $("presets").append(b);
}
for (const [id, name, min, max, step, u] of specs) {
  $("inputs").insertAdjacentHTML(
    "beforeend",
    "<label>" +
      name +
      '<output id="o' +
      id +
      '"></output><input type="range" id="' +
      id +
      '" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '"></label>',
  );
}
function preset(k) {
  key = k;
  const x = M.scenarios[k];
  for (const [id, , , , , u] of specs)
    $(id).value = x[id] * (u === "%" ? 100 : 1);
  for (const id of ["outage", "reverse"]) $(id).checked = x[id];
  $("seed").value = 101;
  $("zoom").checked = false;
  $("method").value =
    {
      calibrated: "PI",
      congestion: "GatePI",
      combined: "CalPI",
      reroute: "CalPI",
    }[k] || "PI";
  $("scenario").value = k;
  benchmark();
  refresh();
}
function tab(headers, body) {
  return (
    "<table><thead><tr>" +
    headers.map((h) => "<th>" + h + "</th>").join("") +
    "</tr></thead><tbody>" +
    body
      .map(
        (r) =>
          '<tr class="' +
          (r[0] === methods[$("method").value] ? "chosen" : "") +
          '">' +
          r.map((x) => "<td>" + x + "</td>").join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table>"
  );
}
function benchmark() {
  const data = summary.filter((x) => x.scenario === $("scenario").value);
  $("bench").innerHTML = tab(
    [
      "策略",
      "稳态偏差 μs",
      "P95 μs",
      "P95 跨轮范围 μs",
      "达标轮数",
      "恢复时间 s",
    ],
    data.map((x) => [
      methods[x.method],
      fmt(x.bias),
      fmt(x.p95),
      fmt(x.p95_q10) + " – " + fmt(x.p95_q90),
      x.recovered + "/50",
      fmt(x.recovery, 2),
    ]),
  );
}
function refresh() {
  c = { ...M.base };
  for (const [id, , , , , u] of specs) {
    c[id] = +$(id).value / (u === "%" ? 100 : 1);
    $("o" + id).textContent = $(id).value + " " + u;
  }
  for (const id of ["outage", "reverse"]) c[id] = $(id).checked;
  for (const k of Object.keys(names))
    $("opt-" + k).classList.toggle(
      "on",
      k === key && Object.keys(c).every((v) => c[v] === M.scenarios[k][v]),
    );
  const seed = Math.max(1, Math.min(999999, Math.trunc(+$("seed").value || 1)));
  const path = M.trace(c, seed),
    alg = $("method").value,
    table = [];
  for (const method of M.strategies) {
    const data = M.run(c, path, method),
      x = M.metrics(c, data);
    table.push([
      methods[method],
      fmt(x.bias),
      fmt(x.p95),
      fmt(x.observed),
      fmt(x.recovery, 1),
      x.lost,
      x.rejected,
    ]);
    if (alg !== method) continue;
    rows = data;
    $("metrics").innerHTML = [
      ["真实偏差均值", x.bias],
      ["采纳读数均值", x.observed],
      ["绝对误差 P95", x.p95],
    ]
      .map(
        ([s, v]) =>
          "<div><small>" + s + "</small><b>" + fmt(v, 2) + "</b></div>",
      )
      .join("");
    const d = c.delta * (c.reverse ? -1 : 1),
      cal = alg === "CalPI" ? c.calibration : 0;
    $("insight").textContent =
      "固定时延差为 " +
      d +
      " μs，当前策略扣除 " +
      cal / 2 +
      " μs。" +
      (alg === "P"
        ? "比例控制还需要保留读数来抵消频差。"
        : "若无排队，PI 的理论稳态偏差为 " + (cal - d) / 2 + " μs。") +
      " 本轮 " +
      x.lost +
      " 次交换不完整，" +
      x.rejected +
      " 次被门控拒绝。";
  }
  $("live").innerHTML = tab(
    [
      "策略",
      "稳态偏差 μs",
      "P95 μs",
      "采纳读数 μs",
      "恢复时间 s",
      "丢失交换",
      "剔除样本",
    ],
    table,
  );
  document.querySelectorAll("#live tbody tr").forEach((el, i) => {
    el.style.cursor = "pointer";
    el.onclick = () => {
      $("method").value = M.strategies[i];
      refresh();
    };
  });
  benchmark();
  draw();
}
let left, start, span;
function inspect(r) {
  $("probe").textContent =
    fmt(r.t, 1) +
    " s　真值 " +
    fmt(r.truth) +
    "　读数 " +
    fmt(r.error) +
    "　调频 " +
    fmt(r.trim, 2) +
    " ppm　" +
    (r.mask ? "报文丢失" : r.used ? "已采纳" : "门控剔除");
}
function draw() {
  const chart = $("chart"),
    w = Math.max(300, Math.round(chart.getBoundingClientRect().width)),
    h = 268;
  left = 46;
  span = w - left - 12;
  start = $("zoom").checked ? 180 : 0;
  const alg = $("method").value;
  series = rows
    .filter((r) => r.t >= start)
    .map((r) => ({
      ...r,
      eq:
        ((alg === "CalPI" ? c.calibration : 0) -
          c.delta * (c.reverse && r.t >= 100 ? -1 : 1)) /
          2 +
        (alg === "P" ? r.drift / 0.45 : 0),
    }));
  const vals = series
    .flatMap((r) => [r.truth, r.error, r.eq])
    .filter((v) => v != null);
  let lo = Math.min(...vals),
    hi = Math.max(...vals);
  const pad = Math.max(0.25, (hi - lo) * 0.1);
  lo -= pad;
  hi += pad;
  const X = (t) => left + (span * (t - start)) / (240 - start),
    Y = (v) => 12 + ((hi - v) * 222) / (hi - lo);
  let s = "";
  if (!start && c.outage)
    s +=
      '<rect x="' +
      X(80) +
      '" y="12" width="' +
      (X(100) - X(80)) +
      '" height="222" fill="#f9e8ce"/>';
  if (!start && c.reverse)
    s +=
      '<path d="M' +
      X(100) +
      ' 12v222" stroke="#8c94a4" stroke-dasharray="4 4"/>';
  for (let i = 0; i <= 4; i++) {
    let v = lo + (i * (hi - lo)) / 4,
      y = Y(v);
    s +=
      '<path d="M46 ' +
      y +
      "H" +
      (w - 12) +
      '" stroke="#dce3ed"/><text x="40" y="' +
      (y + 4) +
      '" text-anchor="end">' +
      fmt(v, hi - lo < 6 ? 2 : 1) +
      "</text>";
    const t = start + (i * (240 - start)) / 4;
    s +=
      '<text x="' +
      X(t) +
      '" y="256" text-anchor="' +
      (i === 4 ? "end" : "middle") +
      '">' +
      t +
      (i === 4 ? " s" : "") +
      "</text>";
  }
  for (const [field, color] of [
    ["eq", "#354db7"],
    ["truth", "#c64c26"],
    ["error", "#00796a"],
  ]) {
    let prev = false,
      path = "";
    for (const r of series) {
      if (r[field] === null) {
        prev = false;
        continue;
      }
      path +=
        (prev ? "L" : "M") + X(r.t).toFixed(2) + " " + Y(r[field]).toFixed(2);
      prev = true;
    }
    s +=
      '<path fill="none" stroke="' +
      color +
      '" stroke-width="' +
      (field === "truth" ? 2.3 : 1.6) +
      '" ' +
      (field === "eq" ? 'stroke-dasharray="6 4"' : "") +
      ' d="' +
      path +
      '"/>';
  }
  chart.setAttribute("viewBox", "0 0 " + w + " " + h);
  chart.innerHTML =
    '<g font-size="11" fill="#516781">' +
    s +
    '<path id="cross" stroke="#8996a5" stroke-dasharray="3 3"/></g>';
  inspect(series.at(-1));
}
$("chart").onpointermove = (e) => {
  const a = e.clientX - $("chart").getBoundingClientRect().left;
  const idx = Math.min(
    series.length - 1,
    Math.max(0, Math.round(((a - left) / span) * series.length)),
  );
  $("cross").setAttribute(
    "d",
    "M" + (left + (idx * span) / series.length) + " 12V234",
  );
  inspect(series[idx]);
};
$("method").onchange = refresh;
$("scenario").onchange = benchmark;
$("res").onclick = () => preset(key);
document
  .querySelectorAll("aside input")
  .forEach((el) => (el.oninput = refresh));
$("export").onclick = () => {
  const data = rows.map((r) => ({
    ...r,
    method: $("method").value,
    calibration: c.calibration,
  }));
  const text = [
    Object.keys(data[0]).join(","),
    ...data.map((x) => Object.values(x).join(",")),
  ].join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  link.download = "offsetlab-" + $("method").value + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
window.addEventListener("resize", draw);
preset(key);
