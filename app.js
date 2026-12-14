const tg = window.Telegram.WebApp;
tg.ready();
tg.expand();

const API = "https://api.coingecko.com/api/v3";

let portfolio = load("portfolio", {});
let history = load("history", []);
let currentCoin = null;
let currentTf = 7;
let candlesChart = null;
const sparklines = {};

function load(key, def) {
  try { return JSON.parse(localStorage.getItem(key)) ?? def; }
  catch { return def; }
}
function save() {
  localStorage.setItem("portfolio", JSON.stringify(portfolio));
  localStorage.setItem("history", JSON.stringify(history));
}
function fmt(n, max = 2) {
  return Number(n).toLocaleString("ru-RU", { maximumFractionDigits: max });
}

function showView(name) {
  document.querySelectorAll("main section").forEach(s => s.classList.add("hidden"));
  document.getElementById("view-" + name).classList.remove("hidden");
}

/* ---------- Главный экран ---------- */

async function refresh() {
  const ids = Object.keys(portfolio);
  if (!ids.length) {
    document.getElementById("coin-list").innerHTML =
      '<p class="empty">Портфель пуст.<br>Добавьте первую монету!</p>';
    setTotal(null, null);
    return;
  }
  try {
    const resp = await fetch(
      `${API}/coins/markets?vs_currency=usd&ids=${ids.join(",")}&sparkline=true&price_change_percentage=24h`
    );
    const markets = await resp.json();
    const rubResp = await fetch(`${API}/simple/price?ids=${ids.join(",")}&vs_currencies=rub`);
    const rubs = (await rubResp.json());

    let tu = 0, tr = 0;
    const list = document.getElementById("coin-list");
    list.innerHTML = "";
    for (const m of markets) {
      const coin = portfolio[m.id];
      if (!coin) continue;
      const rub = rubs[m.id]?.rub || 0;
      tu += m.current_price * coin.amount;
      tr += rub * coin.amount;
      list.appendChild(coinCard(m, rub));
    }
    setTotal(tu, tr);
    snapshot(tu, tr);
  } catch (e) {
    document.getElementById("total-sub").textContent = "Ошибка загрузки цен";
  }
}

function coinCard(m, rub) {
  const coin = portfolio[m.id];
  const div = document.createElement("div");
  div.className = "coin-card";
  const ch = m.price_change_percentage_24h != null
    ? `<span class="chip ${m.price_change_percentage_24h >= 0 ? "up" : "down"}">
         ${m.price_change_percentage_24h >= 0 ? "▲" : "▼"} ${Math.abs(m.price_change_percentage_24h).toFixed(2)}%
       </span>` : "";
  div.innerHTML = `
    <div class="coin-top">
      <span class="coin-name">${coin.name}</span>
      <span class="sym">${(coin.symbol || "").toUpperCase()}</span>
    </div>
    <div class="coin-body">
      <div>
        <div class="coin-left">В портфеле: ${fmt(coin.amount, 8)} шт.</div>
        ${ch}
        <canvas class="spark" id="spark-${m.id}"></canvas>
      </div>
      <div class="coin-right">
        $${fmt(m.current_price * coin.amount)}
        <small>${fmt(rub * coin.amount, 0)} ₽</small>
      </div>
    </div>`;
  div.onclick = () => openDetail(m.id);
  return div;
}

/* Мини-график в карточке — как в референсе */
function drawSparkline(id, prices, up) {
  const el = document.getElementById("spark-" + id);
  if (!el || !prices?.length) return;
  if (sparklines[id]) sparklines[id].destroy();
  sparklines[id] = new Chart(el, {
    type: "line",
    data: {
      labels: prices.map((_, i) => i),
      datasets: [{
        data: prices,
        borderColor: up ? "#4dd07e" : "#ff6b6b",
        borderWidth: 1.5,
        pointRadius: 0,
        tension: .3,
        fill: false,
      }]
    },
    options: {
      responsive: false,
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: { x: { display: false }, y: { display: false } }
    }
  });
}

function setTotal(usd, rub) {
  const t = document.getElementById("total");
  const s = document.getElementById("total-sub");
  if (usd == null) { t.textContent = "$0"; s.textContent = "Портфель пуст"; return; }
  t.textContent = "$" + fmt(usd);
  s.textContent = fmt(rub, 0) + " ₽";
}

/* Ежедневный снимок стоимости — для графика портфеля */
function snapshot(usd, rub) {
  const today = new Date().toISOString().slice(0, 10);
  const last = history[history.length - 1];
  if (!last || last.date !== today) {
    history.push({ date: today, usd, rub });
    if (history.length > 60) history.shift();
    save();
  }
}

/* ---------- Детальный экран со свечами ---------- */

async function openDetail(id) {
  currentCoin = id;
  showView("detail");
  document.getElementById("edit-block").classList.add("hidden");

  try {
    const resp = await fetch(`${API}/coins/markets?vs_currency=usd&ids=${id}&sparkline=false&price_change_percentage=24h`);
    const m = (await resp.json())[0];
    if (!m) return;
    const coin = portfolio[id];

    document.getElementById("detail-name").textContent =
      `${coin.name} / USD`;
    document.getElementById("detail-price").textContent = "$" + fmt(m.current_price);

    const chEl = document.getElementById("detail-change");
    const ch = m.price_change_percentage_24h ?? 0;
    chEl.className = "chip " + (ch >= 0 ? "up" : "down");
    chEl.textContent = `${ch >= 0 ? "▲" : "▼"} ${Math.abs(ch).toFixed(2)}% за 24ч`;

    document.getElementById("detail-info").innerHTML = `
      Количество: <b>${fmt(coin.amount, 8)} шт.</b><br>
      Стоимость позиции: <b>$${fmt(m.current_price * coin.amount)}</b><br>
      Минимум/максимум за 24ч: $${fmt(m.low_24h)} — $${fmt(m.high_24h)}`;
  } catch (e) { /* покажем график, если получится */ }

  await loadCandles();
}

async function loadCandles() {
  const container = document.getElementById("candles");
  container.innerHTML = "";
  try {
    const resp = await fetch(
      `${API}/coins/${currentCoin}/ohlc?vs_currency=usd&days=${currentTf}`
    );
    const ohlc = await resp.json();
    if (!Array.isArray(ohlc) || !ohlc.length) return;

    const chart = LightweightCharts.createChart(container, {
      height: 240,
      layout: { background: { type: "solid", color: "transparent" }, textColor: "#a79a8e" },
      grid: { vertLines: { color: "rgba(255,255,255,.04)" }, horzLines: { color: "rgba(255,255,255,.04)" } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false },
      crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    });
    const series = chart.addCandlestickSeries({
      upColor: "#2fe08a", downColor: "#ff5f5f",
      borderVisible: false,
      wickUpColor: "#2fe08a", wickDownColor: "#ff5f5f",
    });
    series.setData(ohlc.map(d => ({
      time: Math.floor(d[0] / 1000),
      open: d[1], high: d[2], low: d[3], close: d[4],
    })));
    chart.timeScale().fitContent();
    if (candlesChart) candlesChart.remove();
    candlesChart = chart;
  } catch (e) { /* график мог не загрузиться */ }
}

function setTf(days, btn) {
  currentTf = days;
  document.querySelectorAll(".tf").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  loadCandles();
}

function showEdit() {
  const el = document.getElementById("edit-block");
  document.getElementById("edit-amount").value = portfolio[currentCoin].amount;
  el.classList.remove("hidden");
}

function saveAmount() {
  const v = parseFloat(document.getElementById("edit-amount").value);
  if (currentCoin && !isNaN(v) && v >= 0) {
    if (v === 0) delete portfolio[currentCoin];
    else portfolio[currentCoin].amount = v;
    save();
    showView("portfolio");
    refresh();
  }
}

function removeCoin() {
  if (currentCoin) {
    delete portfolio[currentCoin];
    save();
    showView("portfolio");
    refresh();
  }
}

/* ---------- Добавление монеты ---------- */

let searchTimer = null, pendingCoin = null;

document.getElementById("search").addEventListener("input", e => {
  clearTimeout(searchTimer);
  const q = e.target.value.trim();
  if (q.length < 2) return;
  searchTimer = setTimeout(async () => {
    try {
      const resp = await fetch(`${API}/search?query=${encodeURIComponent(q)}`);
      const data = await resp.json();
      const box = document.getElementById("search-results");
      box.innerHTML = "";
      data.coins.slice(0, 8).forEach(c => {
        const d = document.createElement("div");
        d.className = "coin-card";
        d.innerHTML = `
          <div class="coin-top"><span class="coin-name">${c.name}</span>
          <span class="sym">${c.symbol.toUpperCase()}</span></div>`;
        d.onclick = () => selectCoin(c);
        box.appendChild(d);
      });
    } catch (e) { /* игнорируем */ }
  }, 400);
});

function selectCoin(c) {
  pendingCoin = c;
  document.getElementById("add-coin-name").textContent =
    `${c.name} (${c.symbol.toUpperCase()})`;
  document.getElementById("add-form").classList.remove("hidden");
}

function confirmAdd() {
  const amount = parseFloat(document.getElementById("add-amount").value);
  if (!pendingCoin || isNaN(amount) || amount <= 0) return;
  const id = pendingCoin.id;
  if (portfolio[id]) portfolio[id].amount += amount;
  else portfolio[id] = { amount, name: pendingCoin.name, symbol: pendingCoin.symbol };
  save();
  pendingCoin = null;
  document.getElementById("add-form").classList.add("hidden");
  document.getElementById("search").value = "";
  document.getElementById("search-results").innerHTML = "";
  document.getElementById("add-amount").value = "";
  showView("portfolio");
  refresh();
}

/* ---------- Запуск ---------- */

showView("portfolio");
refresh();
setInterval(refresh, 60000);
