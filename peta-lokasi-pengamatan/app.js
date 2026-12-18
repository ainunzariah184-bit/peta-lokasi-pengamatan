let rawData = [], labels = [], tsChart = null, projChart = null, leafletMap = null;
const SABANGAU_COORD = [-2.3167, 113.9];

function setStatus(text, bg = "#dc2626") {
  const b = document.getElementById("headerBadge");
  if (b) { b.textContent = text; b.style.background = bg; }
}

function parseCsvFallback(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return { headers: [], rows: [] };
  const sep = lines[0].includes(";") ? ";" : ",";
  const headers = lines[0].split(sep).map((h) => h.trim());
  const rows = lines.slice(1).map((line) => {
    const cols = line.split(sep);
    const obj = {};
    headers.forEach((h, i) => { obj[h] = (cols[i] ?? "").trim(); });
    return obj;
  });
  return { headers, rows };
}

function findColumn(headers, candidates) {
  for (const c of candidates) {
    const f = headers.find((h) => h.trim().toLowerCase() === c.toLowerCase());
    if (f) return f;
  }
  return null;
}

function toNum(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s || /^(na|null|nan)$/i.test(s)) return null;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function linearImpute(arr) {
  const out = [...arr], n = out.length;
  for (let i = 0; i < n; i++) {
    if (out[i] !== null) continue;
    let p = i - 1; while (p >= 0 && out[p] === null) p--;
    let nx = i + 1; while (nx < n && out[nx] === null) nx++;
    if (p >= 0 && nx < n) out[i] = out[p] + ((out[nx] - out[p]) * (i - p)) / (nx - p);
    else if (p >= 0) out[i] = out[p];
    else if (nx < n) out[i] = out[nx];
    else out[i] = 0;
  }
  return out;
}

function movingAvgImpute(arr, win = 5) {
  const out = [...arr];
  const valid = arr.filter((v) => v !== null);
  const mean = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
  for (let i = 0; i < arr.length; i++) {
    if (out[i] !== null) continue;
    const vals = [];
    for (let j = Math.max(0, i - win); j <= Math.min(arr.length - 1, i + win); j++) {
      if (arr[j] !== null) vals.push(arr[j]);
    }
    out[i] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : mean;
  }
  return out;
}

function calcMetrics(actual, pred) {
  let sumSq = 0, sumApe = 0, cnt = 0;
  for (let i = 0; i < actual.length; i++) {
    const err = actual[i] - pred[i];
    sumSq += err * err;
    if (Math.abs(actual[i]) > 1e-6) { sumApe += Math.abs(err / actual[i]); cnt++; }
  }
  return { rmse: Math.sqrt(sumSq / Math.max(1, actual.length)), mape: cnt ? (sumApe / cnt) * 100 : 0 };
}

function classifyRisk(wt) {
  if (wt === null || Number.isNaN(wt)) return { level: "Tidak Diketahui", color: "#64748b" };
  if (wt > -0.2) return { level: "Rendah", color: "#16a34a" };
  if (wt > -0.4) return { level: "Sedang", color: "#d97706" };
  if (wt > -0.6) return { level: "Tinggi", color: "#ea580c" };
  return { level: "Ekstrem", color: "#dc2626" };
}

function linearForecast(series, lastN = 14, horizon = 4) {
  const slice = series.slice(-lastN), n = slice.length;
  let sx = 0, sy = 0, sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sx += i; sy += slice[i]; sxy += i * slice[i]; sxx += i * i; }
  const denom = n * sxx - sx * sx;
  const slope = denom === 0 ? 0 : (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  return Array.from({ length: horizon }, (_, h) => intercept + slope * (n + h));
}

function renderMap(latest) {
  if (typeof L === "undefined") return;
  if (leafletMap) leafletMap.remove();
  leafletMap = L.map("map").setView(SABANGAU_COORD, 11);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors" }).addTo(leafletMap);
  const risk = classifyRisk(latest.WT);
  L.circleMarker(SABANGAU_COORD, { radius: 13, fillColor: risk.color, color: "#fff", weight: 2.5, fillOpacity: 0.9 })
    .addTo(leafletMap).bindPopup(`<b>Sabangau</b><br/>Risiko: ${risk.level}<br/>WT: ${latest.WT.toFixed(3)} m`).openPopup();
}

function renderTimeSeries(varKey) {
  if (typeof Chart === "undefined") return;
  const orig = rawData.map((r) => r[varKey]);
  const lin = linearImpute(orig), ma = movingAvgImpute(orig, 5);
  const missingPoints = orig.map((v, i) => (v === null ? lin[i] : null));
  if (tsChart) tsChart.destroy();
  tsChart = new Chart(document.getElementById("tsChart"), {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: `Asli (${varKey})`, data: orig, borderColor: "#1f2933", borderWidth: 1.5, pointRadius: 2, spanGaps: false },
        { label: "Interpolasi Linier", data: lin, borderColor: "#1b6b50", borderWidth: 1.5, borderDash: [4, 4], pointRadius: 0 },
        { label: "Moving Average (5)", data: ma, borderColor: "#d97706", borderWidth: 1.5, pointRadius: 0 },
        { label: "Titik Hilang", data: missingPoints, borderColor: "#dc2626", backgroundColor: "#dc2626", showLine: false, pointRadius: 4 },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } },
  });
}

function evaluateAll() {
  const tbody = document.querySelector("#evalTable tbody");
  tbody.innerHTML = "";
  let bestWT = null;
  ["WT", "SM", "Rf", "Temp"].forEach((key) => {
    const orig = rawData.map((r) => r[key]);
    const validIdx = orig.map((v, i) => (v !== null ? i : -1)).filter((i) => i >= 0);
    const hideCount = Math.max(1, Math.round(validIdx.length * 0.1));
    const hiddenIdx = [...validIdx].sort(() => Math.random() - 0.5).slice(0, hideCount);
    const masked = [...orig]; hiddenIdx.forEach((i) => (masked[i] = null));
    const predLin = linearImpute(masked), predMa = movingAvgImpute(masked, 5);
    const actual = hiddenIdx.map((i) => orig[i]);
    const mLin = calcMetrics(actual, hiddenIdx.map((i) => predLin[i]));
    const mMa = calcMetrics(actual, hiddenIdx.map((i) => predMa[i]));
    const winner = mLin.rmse <= mMa.rmse ? "Interpolasi Linier" : "Moving Average";
    if (key === "WT") bestWT = { name: winner, rmse: Math.min(mLin.rmse, mMa.rmse) };
    tbody.innerHTML += `<tr><td><strong>${key}</strong></td><td>${hideCount}</td><td>${mLin.rmse.toFixed(4)}</td><td>${mMa.rmse.toFixed(4)}</td><td>${mLin.mape.toFixed(2)}%</td><td>${mMa.mape.toFixed(2)}%</td><td><strong>${winner}</strong></td></tr>`;
  });
  if (bestWT) {
    document.getElementById("kpiBestMethod").textContent = bestWT.name;
    document.getElementById("kpiBestRmse").textContent = `RMSE: ${bestWT.rmse.toFixed(4)}`;
  }
}

function renderForecast() {
  const wtLin = linearImpute(rawData.map((r) => r.WT));
  const preds = linearForecast(wtLin, 14, 4);
  const histLabels = labels.slice(-10), histVals = wtLin.slice(-10);
  document.querySelector("#projTable tbody").innerHTML = preds.map((val, i) => {
    const r = classifyRisk(val);
    return `<tr><td>h+${i + 1}</td><td>${val.toFixed(3)} m</td><td style="color:${r.color};font-weight:700;">${r.level}</td></tr>`;
  }).join("");
  const lastPred = preds[preds.length - 1], lastRisk = classifyRisk(lastPred);
  document.getElementById("kpiProjWT").textContent = `${lastPred.toFixed(3)} m`;
  document.getElementById("kpiProjRisk").textContent = `Status h+4: ${lastRisk.level}`;
  if (typeof Chart === "undefined") return;
  if (projChart) projChart.destroy();
  projChart = new Chart(document.getElementById("projChart"), {
    type: "line",
    data: {
      labels: [...histLabels, ...preds.map((_, i) => `h+${i + 1}`)],
      datasets: [
        { label: "Historis WT", data: [...histVals, null, null, null, null], borderColor: "#1b6b50" },
        { label: "Proyeksi h=4", data: [...Array(histVals.length - 1).fill(null), histVals[histVals.length - 1], ...preds], borderColor: "#ea580c", borderDash: [5, 5] },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } },
  });
}

function renderDataTable() {
  let missingCount = 0;
  document.querySelector("#dataTable tbody").innerHTML = rawData.map((r, idx) => {
    const miss = r.WT === null || r.SM === null || r.Rf === null || r.Temp === null;
    if (miss) missingCount++;
    return `<tr class="${miss ? "missing-row" : ""}"><td>${idx + 1}</td><td>${labels[idx]}</td><td>${r.WT !== null ? r.WT.toFixed(3) : "<em>hilang</em>"}</td><td>${r.SM !== null ? r.SM.toFixed(2) : "<em>hilang</em>"}</td><td>${r.Rf !== null ? r.Rf.toFixed(2) : "<em>hilang</em>"}</td><td>${r.Temp !== null ? r.Temp.toFixed(2) : "<em>hilang</em>"}</td><td>${miss ? "Ada data hilang" : "Lengkap"}</td></tr>`;
  }).join("");
  document.getElementById("kpiTotal").textContent = rawData.length;
  document.getElementById("kpiMissing").textContent = `${missingCount} baris memiliki nilai kosong`;
  document.getElementById("tableCount").textContent = `Menampilkan ${rawData.length} baris`;
}

async function init() {
  try {
    const resp = await fetch("./sabangau_sample.csv", { cache: "no-store" });
    if (!resp.ok) throw new Error(`CSV HTTP ${resp.status}`);
    const text = await resp.text();
    let headers = [], rows = [];
    if (typeof Papa !== "undefined") {
      const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
      headers = parsed.meta.fields || []; rows = parsed.data || [];
    } else {
      const fb = parseCsvFallback(text);
      headers = fb.headers; rows = fb.rows;
    }
    if (!rows.length) throw new Error("CSV kosong");

    const colDate = findColumn(headers, ["day-", "day", "date"]) || headers[0];
    const colWT = findColumn(headers, ["Water Table", "water_table", "WT"]);
    const colSM = findColumn(headers, ["Soil Moisture", "soil_moisture", "SM"]);
    const colRf = findColumn(headers, ["Rainfall", "rainfall", "Rf"]);
    const colTemp = findColumn(headers, ["Temperature", "temp", "Temp"]);

    labels = rows.map((r, i) => `Hari ${r[colDate] || i + 1}`);
    rawData = rows.map((r) => ({
      WT: colWT ? toNum(r[colWT]) : null,
      SM: colSM ? toNum(r[colSM]) : null,
      Rf: colRf ? toNum(r[colRf]) : null,
      Temp: colTemp ? toNum(r[colTemp]) : null,
    }));

    const wtLin = linearImpute(rawData.map((r) => r.WT));
    const latestWT = wtLin[wtLin.length - 1];
    const risk = classifyRisk(latestWT);

    document.getElementById("kpiLatestWT").textContent = `${latestWT.toFixed(3)} m`;
    setStatus(`Status Risiko: ${risk.level}`, risk.color);

    for (const fn of [
      () => renderMap({ WT: latestWT }),
      () => renderTimeSeries("WT"),
      () => evaluateAll(),
      () => renderForecast(),
      () => renderDataTable(),
    ]) {
      try { fn(); } catch (e) { console.error(e); }
    }

    document.getElementById("varSelect").addEventListener("change", (e) => renderTimeSeries(e.target.value));
    document.getElementById("btnReEval").addEventListener("click", evaluateAll);
  } catch (err) {
    setStatus(`Error: ${err.message}`, "#dc2626");
  }
}

window.addEventListener("DOMContentLoaded", init);
