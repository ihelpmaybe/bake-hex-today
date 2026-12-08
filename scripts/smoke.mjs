import {
  estimateTestStake,
  loadHexGlobals,
  loadHexStakes,
  parseAddresses,
  roughDailyHexIncome,
} from "../../bake-family-kit/src/index.ts";

const demo = parseAddresses(
  process.env.SMOKE_ADDR || "0x303C5582e56Fa6c91F167a478569d03Bf16A504D",
)[0];

const g = await loadHexGlobals(369);
if (!(g.currentDay > 0) || !(g.shareRate > 0n)) {
  throw new Error(`bad globals day=${g.currentDay} shareRate=${g.shareRate}`);
}
const view = await loadHexStakes(369, demo, g.currentDay, 5);
const est = estimateTestStake(10_000, 5555, g.shareRate);
if (!(est.shares > 0n) || !(est.hearts > 0n)) {
  throw new Error("estimateTestStake returned zero");
}
const bagProxy = roughDailyHexIncome(
  view.stakes.reduce((a, s) => a + s.stakeShares, 0n) || est.shares,
  g.lockedHeartsTotal,
  g.nextStakeSharesTotal,
);
if (!(bagProxy >= 0) || !Number.isFinite(bagProxy)) {
  throw new Error(`bad income proxy ${bagProxy}`);
}
if (!(view.stakes.length > 0) && !process.env.SMOKE_ADDR) {
  throw new Error(`expected open stakes on smoke addr ${demo}`);
}
console.log(
  JSON.stringify({
    ok: true,
    day: g.currentDay,
    shareRate: g.shareRate.toString(),
    stakeCount: view.stakeCount,
    open: view.stakes.length,
    estShares: est.shares.toString(),
    bagIncomeProxy: bagProxy,
  }),
);
