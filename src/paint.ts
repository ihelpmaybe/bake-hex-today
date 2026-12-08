import {
  type BakeChainId,
  type HexGlobals,
  type HexStake,
  esc,
  fmtHex,
  fmtHexDay,
  fmtShares,
  fmtUsd,
  groupStakesByEndMonth,
  groupStakesByEndYear,
  heartsToHexNumber,
  roughDailyHexIncome,
  shortAddr,
} from "bake-family-kit";

const OWNER_TONES = ["#db2777", "#2563eb", "#059669", "#d97706", "#7c3aed", "#0891b2"];

export function ownerTone(owner: string, allOwners: string[]): string {
  const uniq = [...new Set(allOwners.map((o) => o.toLowerCase()))];
  const idx = Math.max(0, uniq.indexOf(owner.toLowerCase()));
  return OWNER_TONES[idx % OWNER_TONES.length];
}

export function explorerStakeUrl(owner: string, chain: BakeChainId): string {
  const base =
    chain === 1 ? "https://etherscan.io/address/" : "https://scan.pulsechain.com/address/";
  return `${base}${owner}`;
}

export function stakeCardHtml(opts: {
  stake: HexStake;
  globals: HexGlobals | null;
  allStakes: HexStake[];
  chain: BakeChainId;
  usdBit: (hexAmt: number, digits?: number) => string;
}): string {
  const { stake: s, globals, allStakes, chain, usdBit } = opts;
  const daily = globals
    ? roughDailyHexIncome(s.stakeShares, globals.lockedHeartsTotal, globals.nextStakeSharesTotal)
    : 0;
  const urgent = s.daysLeft <= 14;
  const tone = ownerTone(
    s.owner,
    allStakes.map((x) => x.owner),
  );
  const bagShares = allStakes.reduce((a, x) => a + x.stakeShares, 0n);
  const bagPct =
    bagShares > 0n
      ? (Number((s.stakeShares * 10_000n) / bagShares) / 100).toFixed(1)
      : "0.0";
  return `
    <article class="stake${urgent ? " urgent" : ""}" style="border-top: 3px solid ${tone}">
      <h3>
        ${esc(shortAddr(s.owner))} · #${esc(s.stakeId)}
        ${urgent ? '<span class="badge warn">ending soon</span>' : ""}
        ${s.daysLeft === 0 ? '<span class="badge ok">mature</span>' : ""}
      </h3>
      <dl>
        <dt>HEX</dt><dd>${esc(fmtHex(s.stakedHearts))}${esc(usdBit(heartsToHexNumber(s.stakedHearts)))}</dd>
        <dt>Shares</dt><dd>${esc(fmtShares(s.stakeShares))} · ${esc(bagPct)}% share of total</dd>
        <dt>Left</dt><dd>${esc(s.daysLeft)}d · ends ~${esc(fmtHexDay(s.endDay))}</dd>
        <dt>Locked</dt><dd>${esc(s.stakedDays)}d term · day ${esc(s.lockedDay)}${s.unlockedDay ? ` · unlocked ${esc(s.unlockedDay)}` : ""}</dd>
        <dt>Interest/day (rough)</dt><dd>~${esc(daily.toFixed(4))} HEX${esc(usdBit(daily, 4))}</dd>
        <dt>Explorer</dt><dd><a href="${esc(explorerStakeUrl(s.owner, chain))}" target="_blank" rel="noopener">Open</a></dd>
      </dl>
      <div class="bar" title="${esc(s.progressPct)}%"><i style="width:${esc(s.progressPct)}%"></i></div>
      <div class="bar-meta">${esc(s.progressPct)}% complete</div>
      <button type="button" class="ghost copy-stake" data-id="${esc(s.stakeId)}" data-owner="${esc(s.owner)}" style="margin-top:0.55rem;width:auto">Copy stake id</button>
    </article>
  `;
}

export function chartHtml(stakes: HexStake[], mode: "month" | "year"): string {
  const grouped =
    mode === "year" ? groupStakesByEndYear(stakes) : groupStakesByEndMonth(stakes);
  const entries = [...grouped.entries()];
  if (!entries.length) {
    return `<p class="empty">No chart data for this filter.</p>`;
  }
  const vals = entries.map(([, list]) =>
    list.reduce((a, s) => a + heartsToHexNumber(s.stakedHearts), 0),
  );
  const max = Math.max(...vals, 1);
  const w = 800;
  const h = 168;
  const padX = 16;
  const padTop = 12;
  const padBot = 28;
  const barW = (w - padX * 2) / entries.length;
  const bars = entries
    .map(([label], i) => {
      const v = vals[i];
      const bh = ((h - padTop - padBot) * v) / max;
      const x = padX + i * barW + 2;
      const y = h - padBot - bh;
      const short =
        mode === "year" ? label : label.length === 7 ? label.slice(2) : label;
      return `
        <rect x="${x}" y="${y}" width="${Math.max(2, barW - 4)}" height="${bh}" fill="var(--chart, #db2777)" opacity="0.9">
          <title>${esc(label)}: ${esc(v.toFixed(0))} HEX</title>
        </rect>
        <text x="${x + Math.max(2, barW - 4) / 2}" y="${h - 8}" text-anchor="middle" fill="currentColor" font-size="9" opacity="0.55">${esc(short)}</text>`;
    })
    .join("");
  return `<div class="chart-wrap"><svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="HEX ending by ${mode}">${bars}</svg></div>`;
}

export function usdBitHtml(
  hexAmt: number,
  price: number,
  combineUsd: boolean,
  digits = 2,
): string {
  if (!combineUsd || !(price > 0) || !Number.isFinite(hexAmt)) return "";
  return ` · ${fmtUsd(hexAmt * price, digits)}`;
}
