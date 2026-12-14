const tg = window.Telegram.WebApp;
tg.ready();          // сообщаем Telegram, что приложение загрузилось
tg.expand();         // растягиваем на весь экран

// Портфель храним локально на устройстве пользователя
let portfolio = JSON.parse(localStorage.getItem("portfolio") || "{}");

function save() {
  localStorage.setItem("portfolio", JSON.stringify(portfolio));
}

function addCoin() {
  const ticker = document.getElementById("ticker").value.trim().toLowerCase();
  const amount = parseFloat(document.getElementById("amount").value);
  if (!ticker || !amount) return;
  portfolio[ticker] = (portfolio[ticker] || 0) + amount;
  save();
  document.getElementById("ticker").value = "";
  document.getElementById("amount").value = "";
  refresh();
}

async function refresh() {
  const coins = Object.keys(portfolio).join(",");
  if (!coins) { render({}); return; }

  const resp = await fetch(
    `https://api.coingecko.com/api/v3/simple/price?ids=${coins}&vs_currencies=usd,rub`
  );
  const prices = await resp.json();

  let totalUsd = 0, totalRub = 0;
  const rows = Object.entries(portfolio).map(([coin, amount]) => {
    const p = prices[coin] || { usd: 0, rub: 0 };
    totalUsd += p.usd * amount;
    totalRub += p.rub * amount;
    return `<div class="coin"><span>${coin} × ${amount}</span>
      <span>$${(p.usd * amount).toFixed(2)} / ${(p.rub * amount).toFixed(0)}₽</span></div>`;
  });
  render(Object.fromEntries(rows.map((r, i) => [i, r])), totalUsd, totalRub);
}

function render(rows, totalUsd = 0, totalRub = 0) {
  document.getElementById("list").innerHTML = Object.values(rows).join("");
  document.getElementById("total").innerHTML =
    totalUsd ? `Итого: $${totalUsd.toFixed(2)} / ${totalRub.toFixed(0)}₽` : "";
}

refresh();
// автоп refresh каждые 60 секунд, пока мини-апп открыт
setInterval(refresh, 60000);
