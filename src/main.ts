import "./style.css";
import {
  type BakeChainId,
  type HexGlobals,
  type HexStake,
  HEX,
  esc,
  estimateTestStake,
  fmtHex,
  fmtHexDay,
  fmtShares,
  fmtUsd,
  groupStakesByEndMonth,
  groupStakesByEndYear,
  heartsToHexNumber,
  loadHexGlobals,
  loadHexStakesMany,
  parseAddresses,
  roughDailyHexIncome,
  shortAddr,
} from "bake-family-kit";
import { chartHtml, ownerTone as ownerTonePaint, stakeCardHtml, usdBitHtml } from "./paint";
import { accountHtml, createTestHtml, homeHtml, roadmapHtml } from "./views";

const LS = "bake-hex-today:v2";

type Saved = {
  addrs: string;
  chain: string;
  price: string;
  maxPrice: string;
  dark: boolean;
  tab: "overview" | "years" | "months" | "stakes" | "projected";
  stakeSort: "end" | "hex" | "shares";
  endingSoonOnly: boolean;
  /** Show USD beside HEX when price is set. */
  combineUsd: boolean;
};

function loadSaved(): Saved {
  const prefersDark =
    typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)").matches : true;
  const base: Saved = {
    addrs: "",
    chain: "369",
    price: "0.01",
    maxPrice: "",
    dark: prefersDark,
    tab: "overview",
    stakeSort: "end",
    endingSoonOnly: false,
    combineUsd: true,
  };
  try {
    const raw = localStorage.getItem(LS);
    if (raw) return { ...base, ...(JSON.parse(raw) as Partial<Saved>) };
  } catch {
    /* ignore */
  }
  return base;
}

function saveSaved(s: Saved) {
  localStorage.setItem(LS, JSON.stringify(s));
}

const saved = loadSaved();
if (saved.dark) document.documentElement.classList.add("dark");
else document.documentElement.classList.remove("dark");

const root = document.querySelector<HTMLDivElement>("#app")!;

root.innerHTML = `
  <div class="app">
    <a class="skip" href="#view">Skip to content</a>
    <header class="topnav">
      <div class="topnav-inner">
        <a class="brand" href="#/">Bake <span>HEX</span> Today</a>
        <nav class="navlinks" aria-label="Primary">
          <a href="#/">Home</a>
          <a href="#/account">Account</a>
          <a href="#/create-test-stakes">Create test</a>
          <a href="#/roadmap">Roadmap</a>
          <button type="button" class="linkish" id="themeBtn">Dark mode</button>
          <span class="gap" aria-hidden="true"></span>
          <a href="../hsi-today/">HSI Today</a>
          <a href="https://hex.com" target="_blank" rel="noopener">HEX.com</a>
          <a href="https://hexstats.today/" target="_blank" rel="noopener">HEX Daily Stats</a>
          <a id="hexContract" href="https://scan.pulsechain.com/address/${HEX}" target="_blank" rel="noopener">HEX contract</a>
        </nav>
      </div>
    </header>

    <main class="shell">
      <div id="view"></div>
      <nav class="foot" aria-label="Bake links">
        <div class="foot-inner">
          <a href="#/">Home</a>
          <a href="#/account">Account</a>
          <a href="#/create-test-stakes">Create test</a>
          <a href="#/roadmap">Roadmap</a>
          <a href="../hsi-today/">HSI Today</a>
          <a href="https://hex.com" target="_blank" rel="noopener">HEX.com</a>
          <a href="https://hexstats.today/" target="_blank" rel="noopener">HEX Daily Stats</a>
          <div class="tiny">Unofficial read-only tool. No wallet connect. / focuses address · Ctrl+Enter loads. Not financial advice. © Bake HEX Today.</div>
        </div>
      </nav>
    </main>
  </div>
`;

const view = root.querySelector<HTMLElement>("#view")!;
const themeBtn = root.querySelector<HTMLButtonElement>("#themeBtn")!;

let globals: HexGlobals | null = null;
let allStakes: HexStake[] = [];
let tab: Saved["tab"] = saved.tab || "overview";
let endingSoonOnly = !!saved.endingSoonOnly;
let matureOnly = false;
let stakeSort: Saved["stakeSort"] = saved.stakeSort || "end";
let ownerFilter: string | null = null;
let combineUsd = saved.combineUsd !== false;
let stakeQuery = "";

function chainId(): BakeChainId {
  return Number((document.getElementById("chain") as HTMLSelectElement | null)?.value) === 1
    ? 1
    : 369;
}

function price(): number {
  const n = Number((document.getElementById("price") as HTMLInputElement | null)?.value);
  const raw = Number.isFinite(n) && n >= 0 ? n : 0;
  const max = Number((document.getElementById("maxPrice") as HTMLInputElement | null)?.value);
  if (Number.isFinite(max) && max > 0) return Math.min(raw, max);
  return raw;
}

function persistPartial(patch: Partial<Saved>) {
  Object.assign(saved, patch);
  saveSaved(saved);
}

function route(): string {
  const h = location.hash.replace(/^#/, "") || "/";
  return h.startsWith("/") ? h : `/${h}`;
}

/** stakehex-style #/account/0x… — stash address into saved and open account. */
function absorbAccountDeepLink() {
  const r = route();
  const m = r.match(/^\/account\/(0x[a-fA-F0-9]{40})\b/);
  if (!m) return;
  saved.addrs = m[1];
  persistPartial({ addrs: m[1] });
  if (location.hash !== "#/account") {
    history.replaceState(null, "", `${location.pathname}${location.search}#/account`);
  }
}

function ownerTone(owner: string): string {
  return ownerTonePaint(
    owner,
    allStakes.map((s) => s.owner),
  );
}

function usdBit(hexAmt: number, digits = 2): string {
  return usdBitHtml(hexAmt, price(), combineUsd, digits);
}

function stakeCard(s: HexStake): string {
  return stakeCardHtml({
    stake: s,
    globals,
    allStakes,
    chain: chainId(),
    usdBit,
  });
}

function renderChart(mode: "month" | "year" = "month"): string {
  return chartHtml(visibleStakes(), mode);
}

function visibleStakes(): HexStake[] {
  let base = endingSoonOnly ? allStakes.filter((s) => s.daysLeft <= 14) : [...allStakes];
  if (matureOnly) base = base.filter((s) => s.daysLeft === 0);
  if (ownerFilter) {
    const want = ownerFilter.toLowerCase();
    base = base.filter((s) => s.owner.toLowerCase() === want);
  }
  if (stakeQuery.trim()) {
    const q = stakeQuery.trim().toLowerCase();
    base = base.filter(
      (s) =>
        s.stakeId.toString().includes(q) ||
        s.owner.toLowerCase().includes(q) ||
        shortAddr(s.owner).toLowerCase().includes(q),
    );
  }
  if (stakeSort === "hex") {
    return base.sort((a, b) => (b.stakedHearts > a.stakedHearts ? 1 : b.stakedHearts < a.stakedHearts ? -1 : 0));
  }
  if (stakeSort === "shares") {
    return base.sort((a, b) => (b.stakeShares > a.stakeShares ? 1 : b.stakeShares < a.stakeShares ? -1 : 0));
  }
  return base.sort((a, b) => a.daysLeft - b.daysLeft || a.endDay - b.endDay);
}

function bindOwnerChips(container: HTMLElement) {
  container.querySelectorAll<HTMLButtonElement>(".owner-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const o = (btn.dataset.owner || "").toLowerCase();
      ownerFilter = ownerFilter === o ? null : o || null;
      paintPanel();
    });
  });
}

function bindCopyStake(container: HTMLElement) {
  container.querySelectorAll<HTMLButtonElement>(".copy-stake").forEach((b) => {
    if (!b.dataset.label) b.dataset.label = b.textContent || "Copy stake id";
    b.addEventListener("click", async () => {
      const id = b.dataset.id || "";
      const owner = b.dataset.owner || "";
      const text = owner ? `${owner} #${id}` : id;
      try {
        await navigator.clipboard.writeText(text);
        b.textContent = "Copied";
        setTimeout(() => {
          b.textContent = b.dataset.label || "Copy stake id";
        }, 1200);
      } catch {
        b.textContent = "Copy failed";
      }
    });
  });
}

function ownerChipStrip(stakes: HexStake[]): string {
  const owners = [...new Set(stakes.map((s) => s.owner.toLowerCase()))];
  if (owners.length <= 1 && !ownerFilter) return "";
  const all = ownerFilter
    ? `<button type="button" class="chip owner-chip" data-owner="">All</button>`
    : "";
  return `<div class="filter-strip" style="margin-bottom:0.75rem">${all}${owners
    .map((o) => {
      const list = allStakes.filter((s) => s.owner.toLowerCase() === o);
      const hearts = list.reduce((a, s) => a + s.stakedHearts, 0n);
      const on = ownerFilter === o;
      return `<button type="button" class="chip owner-chip${on ? " on" : ""}" data-owner="${esc(o)}" style="border-color:${ownerTone(list[0]?.owner || o)}">${esc(shortAddr(list[0]?.owner || o))} · ${esc(list.length)} · ${esc(fmtHex(hearts))}</button>`;
    })
    .join("")}</div>`;
}

function paintPanel() {
  const panel = document.getElementById("panel");
  if (!panel) return;
  const stakes = visibleStakes();
  if (!stakes.length) {
    panel.innerHTML = `<div class="empty">${
      allStakes.length
        ? "No stakes match the current filters."
        : 'No open stakes loaded. Paste addresses above and hit Load stakes.<br/><button type="button" class="primary" id="focusAddrs" style="width:auto;margin-top:0.75rem">Focus address</button>'
    }</div>`;
    document.getElementById("focusAddrs")?.addEventListener("click", () => {
      document.getElementById("addrs")?.focus();
    });
    return;
  }
  if (tab === "years") {
    const grouped = groupStakesByEndYear(stakes);
    const bagHearts = stakes.reduce((a, s) => a + s.stakedHearts, 0n);
    let html = renderChart("year") + ownerChipStrip(allStakes);
    let running = 0n;
    for (const [year, list] of grouped) {
      const hearts = list.reduce((a, s) => a + s.stakedHearts, 0n);
      running += hearts;
      const pct =
        bagHearts > 0n
          ? (Number((hearts * 10_000n) / bagHearts) / 100).toFixed(1)
          : "0.0";
      const leftPct =
        bagHearts > 0n
          ? (Number(((bagHearts - running) * 10_000n) / bagHearts) / 100).toFixed(1)
          : "0.0";
      html += `<section class="month"><h3>${esc(year)} · ${list.length} stakes · ${esc(fmtHex(hearts))} HEX · ${esc(pct)}% of bag · ${esc(leftPct)}% left after</h3><div class="grid">${list.map(stakeCard).join("")}</div></section>`;
    }
    panel.innerHTML = html;
    bindOwnerChips(panel);
    bindCopyStake(panel);
    return;
  }
  if (tab === "months") {
    const grouped = groupStakesByEndMonth(stakes);
    const bagHearts = stakes.reduce((a, s) => a + s.stakedHearts, 0n);
    let html = renderChart("month") + ownerChipStrip(allStakes);
    let running = 0n;
    for (const [month, list] of grouped) {
      const hearts = list.reduce((a, s) => a + s.stakedHearts, 0n);
      running += hearts;
      const pct =
        bagHearts > 0n
          ? (Number((hearts * 10_000n) / bagHearts) / 100).toFixed(1)
          : "0.0";
      const leftPct =
        bagHearts > 0n
          ? (Number(((bagHearts - running) * 10_000n) / bagHearts) / 100).toFixed(1)
          : "0.0";
      html += `<section class="month"><h3>${esc(month)} · ${list.length} stakes · ${esc(fmtHex(hearts))} HEX · ${esc(pct)}% · end totals left ${esc(leftPct)}%</h3><div class="grid">${list.map(stakeCard).join("")}</div></section>`;
    }
    panel.innerHTML = html;
    bindOwnerChips(panel);
    bindCopyStake(panel);
    return;
  }
  if (tab === "projected") {
    const grouped = groupStakesByEndMonth(stakes);
    const chipHtml = ownerChipStrip(allStakes);
    const px = price();
    const monthRows = [...grouped.entries()].map(([month, list]) => {
      const hearts = list.reduce((a, s) => a + s.stakedHearts, 0n);
      const shares = list.reduce((a, s) => a + s.stakeShares, 0n);
      const daily = globals
        ? roughDailyHexIncome(shares, globals.lockedHeartsTotal, globals.nextStakeSharesTotal)
        : 0;
      return { month, list, hearts, shares, daily };
    });
    const totalDaily = monthRows.reduce((a, r) => a + r.daily, 0);
    const totalShares = monthRows.reduce((a, r) => a + r.shares, 0n);
    let remaining = totalDaily;
    let sharesLeft = totalShares;
    const rows = monthRows
      .map((r) => {
        const after = remaining - r.daily;
        sharesLeft -= r.shares;
        const html = `<tr>
        <td>${esc(r.month)}</td>
        <td>${esc(r.list.length)}</td>
        <td>${esc(fmtHex(r.hearts))}</td>
        <td>${esc(fmtShares(r.shares))}</td>
        <td>${esc(fmtShares(sharesLeft))}</td>
        <td>~${esc(r.daily.toFixed(3))}</td>
        <td>~${esc(after.toFixed(3))}</td>
        <td>${combineUsd && px ? esc(fmtUsd(r.daily * px, 4)) : "—"}</td>
      </tr>`;
        remaining = after;
        return html;
      })
      .join("");
    panel.innerHTML = `
      ${renderChart("month")}
      ${chipHtml}
      <div class="table-wrap">
        <table class="proj">
          <thead>
            <tr>
              <th>End month</th><th>Stakes</th><th>HEX</th><th>Shares</th><th>Past shares left</th><th>~Daily</th><th>Left after</th><th>~USD/day</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td>${esc(stakes.length)}</td>
              <td colspan="2"></td>
              <td>${esc(fmtShares(0n))}</td>
              <td>~${esc(totalDaily.toFixed(3))}</td>
              <td>~0.000</td>
              <td>${combineUsd && px ? esc(fmtUsd(totalDaily * px, 4)) : "—"}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
    bindOwnerChips(panel);
    return;
  }
  if (tab === "overview") {
    panel.innerHTML = `${renderChart("month")}${ownerChipStrip(allStakes)}<div class="grid">${stakes.map(stakeCard).join("")}</div>`;
    bindOwnerChips(panel);
    bindCopyStake(panel);
    return;
  }
  panel.innerHTML = `${ownerChipStrip(allStakes)}<div class="grid">${stakes.map(stakeCard).join("")}</div>`;
  bindOwnerChips(panel);
  bindCopyStake(panel);
}

async function doLoad() {
  const addrsEl = document.getElementById("addrs") as HTMLTextAreaElement;
  const statusEl = document.getElementById("status") || document.getElementById("homeStatus");
  const loadBtn = document.getElementById("load") as HTMLButtonElement | null;
  const addrs = parseAddresses(addrsEl?.value || "");
  if (!addrs.length) {
    if (statusEl) {
      statusEl.textContent = "Paste at least one valid 0x address.";
      statusEl.classList.add("err");
    }
    return;
  }
  persistPartial({
    addrs: addrsEl.value,
    chain: (document.getElementById("chain") as HTMLSelectElement).value,
    price: (document.getElementById("price") as HTMLInputElement).value,
    maxPrice: (document.getElementById("maxPrice") as HTMLInputElement | null)?.value || "",
  });
  if (loadBtn) loadBtn.disabled = true;
  if (statusEl) {
    statusEl.classList.remove("err");
    statusEl.textContent = "Loading…";
  }
  const panel = document.getElementById("panel");
  if (panel) panel.innerHTML = `<p class="empty">Loading stakes…</p>`;
  try {
    globals = await loadHexGlobals(chainId());
    const views = await loadHexStakesMany(chainId(), addrs, globals.currentDay);
    allStakes = views
      .flatMap((v) => v.stakes)
      .sort((a, b) => a.daysLeft - b.daysLeft || a.endDay - b.endDay);
    refreshSummary();
    paintPanel();
    document.title =
      allStakes.length > 0
        ? `Bake HEX Today · ${allStakes.length} stakes`
        : "Bake HEX Today";
    if (statusEl) {
      statusEl.textContent =
        addrs.length > 1
          ? `Loaded ${addrs.length} accounts · ${allStakes.length} open stakes.`
          : `Loaded ${shortAddr(addrs[0])} · ${allStakes.length} open stakes.`;
    }
  } catch (e) {
    if (statusEl) {
      statusEl.classList.add("err");
      statusEl.textContent = e instanceof Error ? e.message : String(e);
    }
  } finally {
    if (loadBtn) loadBtn.disabled = false;
  }
}

async function doEstimate() {
  const out = document.getElementById("estimateOut");
  if (!out) return;
  try {
    if (!globals) globals = await loadHexGlobals(chainId());
    const hexAmt = Number((document.getElementById("hexAmt") as HTMLInputElement).value);
    const days = Math.floor(Number((document.getElementById("days") as HTMLInputElement).value));
    if (!(hexAmt > 0) || !(days >= 1 && days <= 5555)) {
      out.textContent = "Enter HEX > 0 and days 1–5555.";
      return;
    }
    const { hearts, shares } = estimateTestStake(hexAmt, days, globals.shareRate);
    const daily = roughDailyHexIncome(
      shares,
      globals.lockedHeartsTotal,
      globals.nextStakeSharesTotal,
    );
    const yearly = daily * 365.25;
    const altDays = days >= 5555 ? 365 : 5555;
    const alt = estimateTestStake(hexAmt, altDays, globals.shareRate);
    const altDaily = roughDailyHexIncome(
      alt.shares,
      globals.lockedHeartsTotal,
      globals.nextStakeSharesTotal,
    );
    const longerBps =
      days > 1 ? Math.floor((Math.min(days - 1, 5555) * 10000) / 1820) : 0;
    const px = price();
    out.innerHTML = `Estimated <strong>${esc(fmtShares(shares))}</strong> · ${esc(fmtHex(hearts))} HEX · ${esc(days)} days · longer bonus ~${esc((longerBps / 100).toFixed(1))}%<br/>~daily <strong>${esc(daily.toFixed(4))} HEX</strong>${px ? ` · ${esc(fmtUsd(daily * px, 4))}` : ""} · ~year <strong>${esc(yearly.toFixed(2))} HEX</strong>${px ? ` · ${esc(fmtUsd(yearly * px))}` : ""}<br/>Compare ${esc(altDays)}d: <strong>${esc(fmtShares(alt.shares))}</strong> · ~daily ${esc(altDaily.toFixed(4))} HEX<br/>Share rate ${esc(globals.shareRate.toString())} · HEX day ${esc(globals.currentDay)}`;
  } catch (e) {
    out.textContent = e instanceof Error ? e.message : String(e);
  }
}

async function doRestakeModel() {
  const out = document.getElementById("restakeOut");
  if (!out) return;
  try {
    if (!globals) globals = await loadHexGlobals(chainId());
    const days = Math.floor(Number((document.getElementById("restakeDays") as HTMLInputElement).value));
    const override = Number((document.getElementById("restakeHex") as HTMLInputElement).value);
    const bagHearts = allStakes.reduce((a, s) => a + s.stakedHearts, 0n);
    const hexAmt =
      Number.isFinite(override) && override > 0
        ? override
        : heartsToHexNumber(bagHearts);
    if (!(hexAmt > 0) || !(days >= 1 && days <= 5555)) {
      out.textContent = "Need bag principal or override HEX, and days 1–5555.";
      return;
    }
    const { hearts, shares } = estimateTestStake(hexAmt, days, globals.shareRate);
    const daily = roughDailyHexIncome(
      shares,
      globals.lockedHeartsTotal,
      globals.nextStakeSharesTotal,
    );
    const currentShares = allStakes.reduce((a, s) => a + s.stakeShares, 0n);
    const currentDaily = roughDailyHexIncome(
      currentShares,
      globals.lockedHeartsTotal,
      globals.nextStakeSharesTotal,
    );
    const px = price();
    out.innerHTML = `Restake <strong>${esc(hexAmt.toLocaleString(undefined, { maximumFractionDigits: 2 }))}</strong> HEX · ${esc(days)}d → <strong>${esc(fmtShares(shares))}</strong> · ${esc(fmtHex(hearts))} HEX<br/>~daily <strong>${esc(daily.toFixed(4))} HEX</strong>${px ? ` · ${esc(fmtUsd(daily * px, 4))}` : ""}${
      currentShares > 0n
        ? `<br/>vs current bag ~daily <strong>${esc(currentDaily.toFixed(4))} HEX</strong> (${daily >= currentDaily ? "+" : ""}${esc((daily - currentDaily).toFixed(4))})`
        : ""
    }`;
  } catch (e) {
    out.textContent = e instanceof Error ? e.message : String(e);
  }
}

function bindCommon() {
  document.getElementById("estimate")?.addEventListener("click", () => void doEstimate());
  document.getElementById("restakeEst")?.addEventListener("click", () => void doRestakeModel());
  document.getElementById("load")?.addEventListener("click", () => void doLoad());
  document.getElementById("clearStakes")?.addEventListener("click", () => {
    allStakes = [];
    const summaryEl = document.getElementById("summary");
    const dayline = document.getElementById("dayline");
    if (summaryEl) summaryEl.hidden = true;
    if (dayline) dayline.hidden = true;
    const statusEl = document.getElementById("status");
    if (statusEl) {
      statusEl.classList.remove("err");
      statusEl.textContent = "Cleared.";
    }
    document.title = "Bake HEX Today";
    paintPanel();
  });
  document.getElementById("addrs")?.addEventListener("keydown", (ev) => {
    const e = ev as KeyboardEvent;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const go = document.getElementById("goAccount");
      if (go) go.click();
      else void doLoad();
    }
  });
  document.getElementById("goAccount")?.addEventListener("click", () => {
    const addrs = (document.getElementById("addrs") as HTMLTextAreaElement)?.value || "";
    persistPartial({
      addrs,
      chain: (document.getElementById("chain") as HTMLSelectElement).value,
      price: (document.getElementById("price") as HTMLInputElement).value,
      maxPrice: (document.getElementById("maxPrice") as HTMLInputElement | null)?.value || "",
    });
    location.hash = "#/account";
  });
  document.querySelectorAll<HTMLButtonElement>(".tab").forEach((t) => {
    t.addEventListener("click", () => {
      tab = (t.dataset.tab as typeof tab) || "overview";
      persistPartial({ tab });
      document.querySelectorAll(".tab").forEach((x) =>
        x.setAttribute("aria-selected", String(x === t)),
      );
      paintPanel();
    });
  });
  document.getElementById("price")?.addEventListener("change", () => {
    persistPartial({
      price: (document.getElementById("price") as HTMLInputElement).value,
    });
    if (allStakes.length && globals) refreshSummary();
    if (allStakes.length) paintPanel();
  });
  document.getElementById("maxPrice")?.addEventListener("change", () => {
    persistPartial({
      maxPrice: (document.getElementById("maxPrice") as HTMLInputElement).value,
    });
    if (allStakes.length && globals) refreshSummary();
    if (allStakes.length) paintPanel();
  });
  document.getElementById("chain")?.addEventListener("change", () => {
    persistPartial({
      chain: (document.getElementById("chain") as HTMLSelectElement).value,
    });
    markNav();
  });
  document.getElementById("endingSoon")?.addEventListener("change", (e) => {
    endingSoonOnly = (e.target as HTMLInputElement).checked;
    persistPartial({ endingSoonOnly });
    paintPanel();
  });
  const matureEl = document.getElementById("matureOnly") as HTMLInputElement | null;
  if (matureEl) {
    matureEl.checked = matureOnly;
    matureEl.addEventListener("change", () => {
      matureOnly = matureEl.checked;
      paintPanel();
    });
  }
  document.getElementById("combineUsd")?.addEventListener("change", (e) => {
    combineUsd = (e.target as HTMLInputElement).checked;
    persistPartial({ combineUsd });
    if (allStakes.length && globals) refreshSummary();
    paintPanel();
  });
  const qEl = document.getElementById("stakeQuery") as HTMLInputElement | null;
  if (qEl) {
    qEl.value = stakeQuery;
    qEl.addEventListener("input", () => {
      stakeQuery = qEl.value;
      const pos = qEl.selectionStart ?? qEl.value.length;
      paintPanel();
      const next = document.getElementById("stakeQuery") as HTMLInputElement | null;
      if (next) {
        next.focus();
        try {
          next.setSelectionRange(pos, pos);
        } catch {
          /* ignore */
        }
      }
    });
  }
  document.getElementById("stakeSort")?.addEventListener("change", (e) => {
    const v = (e.target as HTMLSelectElement).value;
    stakeSort = v === "hex" || v === "shares" ? v : "end";
    persistPartial({ stakeSort });
    paintPanel();
  });
  function paintPricePresets() {
    const input = document.getElementById("price") as HTMLInputElement | null;
    const cur = input?.value || "";
    document.querySelectorAll<HTMLButtonElement>(".price-preset").forEach((b) => {
      const on = b.dataset.price === cur;
      b.classList.toggle("is-on", on);
      b.style.borderColor = "";
      b.style.color = "";
      b.style.background = "";
    });
  }
  paintPricePresets();
  document.querySelectorAll<HTMLButtonElement>(".price-preset").forEach((b) => {
    b.addEventListener("click", () => {
      const input = document.getElementById("price") as HTMLInputElement | null;
      if (!input) return;
      input.value = b.dataset.price || input.value;
      persistPartial({ price: input.value });
      paintPricePresets();
      if (allStakes.length && globals) refreshSummary();
      if (allStakes.length) paintPanel();
    });
  });
  document.querySelectorAll<HTMLButtonElement>(".day-preset").forEach((b) => {
    b.addEventListener("click", () => {
      const input = document.getElementById("days") as HTMLInputElement | null;
      if (!input) return;
      input.value = b.dataset.days || input.value;
      document.querySelectorAll<HTMLButtonElement>(".day-preset").forEach((x) => {
        const on = x === b;
        x.style.borderColor = on ? "var(--accent)" : "";
        x.style.color = on ? "var(--accent)" : "";
      });
      void doEstimate();
    });
  });
}

function refreshSummary() {
  const summaryEl = document.getElementById("summary");
  const dayline = document.getElementById("dayline");
  if (!summaryEl || !globals || !allStakes.length) return;
  const hearts = allStakes.reduce((a, s) => a + s.stakedHearts, 0n);
  const shares = allStakes.reduce((a, s) => a + s.stakeShares, 0n);
  const daily = roughDailyHexIncome(
    shares,
    globals.lockedHeartsTotal,
    globals.nextStakeSharesTotal,
  );
  const soon = allStakes.filter((s) => s.daysLeft <= 14).length;
  const mature = allStakes.filter((s) => s.daysLeft === 0).length;
  const px = price();
  if (dayline) {
    dayline.hidden = false;
    dayline.textContent = `HEX day ${globals.currentDay} · ~${fmtHexDay(globals.currentDay)} · share rate ${globals.shareRate.toString()} · locked ${fmtHex(globals.lockedHeartsTotal)} HEX · global shares ${fmtShares(globals.nextStakeSharesTotal)} · bag interest below is a rough 3.69% proxy, not HEX daily payout data`;
  }
  summaryEl.hidden = false;
  summaryEl.innerHTML = `
    <div class="stat"><span>Stakes</span><b>${esc(allStakes.length)}</b></div>
    <div class="stat"><span>Shares</span><b>${esc(fmtShares(shares))}</b></div>
    <div class="stat"><span>Interest today (rough)</span><b>~${esc(daily.toFixed(3))} HEX${esc(usdBit(daily, 4))}</b></div>
    <div class="stat"><span>Principal</span><b>${esc(fmtHex(hearts))}${esc(usdBit(heartsToHexNumber(hearts)))}</b></div>
    <div class="stat"><span>Projected USD</span><b>${combineUsd && px ? esc(fmtUsd(heartsToHexNumber(hearts) * px)) : "—"}</b></div>
    <div class="stat"><span>HEX day</span><b>${esc(globals.currentDay)}</b></div>
    <div class="stat"><span>Ending ≤14d</span><b>${esc(soon)}</b></div>
    <div class="stat"><span>Mature</span><b>${esc(mature)}</b></div>
  `;
}

function markNav() {
  const r = route();
  root.querySelectorAll<HTMLAnchorElement>(".navlinks a[href^='#']").forEach((a) => {
    const href = a.getAttribute("href") || "";
    const path = href.replace(/^#/, "") || "/";
    const on =
      (path === "/" && (r === "/" || r === "")) ||
      (path !== "/" && r.startsWith(path));
    a.style.color = on ? "#fff" : "";
    if (on) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  const hexLink = root.querySelector<HTMLAnchorElement>("#hexContract");
  if (hexLink) {
    const base =
      chainId() === 1 ? "https://etherscan.io/address/" : "https://scan.pulsechain.com/address/";
    hexLink.href = `${base}${HEX}`;
  }
}

function render() {
  absorbAccountDeepLink();
  const r = route();
  if (r.startsWith("/roadmap")) view.innerHTML = roadmapHtml();
  else if (r.startsWith("/create-test-stakes")) view.innerHTML = createTestHtml();
  else if (r.startsWith("/account")) {
    view.innerHTML = accountHtml({
      addrs: saved.addrs,
      chain: saved.chain,
      price: saved.price,
      maxPrice: saved.maxPrice || "",
      tab,
      endingSoonOnly,
      combineUsd,
      stakeSort,
    });
  } else {
    view.innerHTML = homeHtml({
      addrs: saved.addrs,
      chain: saved.chain,
      price: saved.price,
      maxPrice: saved.maxPrice || "",
    });
  }
  bindCommon();
  markNav();
  themeBtn.textContent = saved.dark ? "Light mode" : "Dark mode";
  if (r.startsWith("/account") && saved.addrs.trim()) void doLoad();
  if (r.startsWith("/create-test-stakes")) void doEstimate();
}

function syncThemeChrome() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", saved.dark ? "#111827" : "#f3f4f6");
}

themeBtn.addEventListener("click", () => {
  saved.dark = !saved.dark;
  document.documentElement.classList.toggle("dark", saved.dark);
  persistPartial({ dark: saved.dark });
  themeBtn.textContent = saved.dark ? "Light mode" : "Dark mode";
  syncThemeChrome();
});
syncThemeChrome();

window.addEventListener("hashchange", render);
window.addEventListener("keydown", (e) => {
  if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
  const addrs = document.getElementById("addrs") as HTMLTextAreaElement | null;
  if (!addrs) return;
  e.preventDefault();
  addrs.focus();
});
render();
