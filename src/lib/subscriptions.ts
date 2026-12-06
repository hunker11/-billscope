import type { Subscription, Transaction } from './types';

/**
 * 重复订阅检测
 *
 * 思路：订阅的本质特征是「同一商户 + 金额稳定 + 周期性扣款」。
 * 所以先按商户聚合，再检查金额一致性和时间间隔规律性。
 *
 * 判定流程：
 * 1. 按归一化商户名分组，只看支出
 * 2. 排除固定账单类目（房租、还款、水电煤）—— 它们周期稳定但不是订阅
 * 3. 至少 2 笔才可能是订阅
 * 4. 金额要稳定（变异系数 < 0.12）—— 排除「天天买咖啡」
 * 5. 相邻扣款间隔要落在周期模板附近（周/月/季/年）
 * 6. 间隔的离散度要低 —— 排除不规则消费
 */

/** 周期模板：理想天数 + 允许的容差 */
const CYCLES: { cycle: Subscription['cycle']; days: number; tolerance: number }[] = [
  { cycle: 'weekly', days: 7, tolerance: 2.5 },
  { cycle: 'monthly', days: 30.44, tolerance: 7 },
  { cycle: 'quarterly', days: 91.3, tolerance: 15 },
  { cycle: 'yearly', days: 365.25, tolerance: 40 },
];

/**
 * 排除的分类：这些是「周期性固定支出」，不是订阅。
 * 房租、房贷还款、水电燃气、话费等虽然周期稳定，但用户不会忘记它们，
 * 也不存在「取消订阅」这个动作，混进来只会污染订阅清单。
 */
const EXCLUDED_CATEGORIES = new Set(['housing', 'transfer', 'transport', 'medical']);

/** 金额变异系数阈值：越小说明金额越稳定 */
const AMOUNT_CV_THRESHOLD = 0.12;

/** 间隔变异系数阈值 */
const INTERVAL_CV_THRESHOLD = 0.35;

function daysBetween(a: string, b: string): number {
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return ms / 86_400_000;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  const variance = mean(values.map((v) => (v - m) ** 2));
  return Math.sqrt(variance);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2 : (sorted[mid] ?? 0);
}

/** 为一组间隔匹配最合适的周期模板 */
function matchCycle(intervals: number[]): { cycle: Subscription['cycle']; idealDays: number } | null {
  const avg = mean(intervals);
  let best: { cycle: Subscription['cycle']; idealDays: number; deviation: number } | null = null;

  for (const tpl of CYCLES) {
    const deviation = Math.abs(avg - tpl.days);
    if (deviation <= tpl.tolerance && (!best || deviation < best.deviation)) {
      best = { cycle: tpl.cycle, idealDays: tpl.days, deviation };
    }
  }

  return best ? { cycle: best.cycle, idealDays: best.idealDays } : null;
}

export function detectSubscriptions(transactions: Transaction[], now = new Date()): Subscription[] {
  const expenses = transactions.filter(
    (t) => t.direction === 'expense' && !EXCLUDED_CATEGORIES.has(t.category),
  );

  // 按商户聚合
  const groups = new Map<string, Transaction[]>();
  for (const tx of expenses) {
    const key = tx.merchant.toLowerCase();
    const list = groups.get(key);
    if (list) list.push(tx);
    else groups.set(key, [tx]);
  }

  const results: Subscription[] = [];

  for (const [key, txs] of groups) {
    if (txs.length < 2) continue;

    const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
    const amounts = sorted.map((t) => t.amount);
    const amountMean = mean(amounts);
    const amountCv = amountMean > 0 ? stdDev(amounts) / amountMean : 1;

    // 金额不稳定 → 不是订阅（例：超市消费每次金额都不同）
    if (amountCv > AMOUNT_CV_THRESHOLD) continue;

    const intervals: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      const gap = daysBetween(sorted[i - 1]!.date, sorted[i]!.date);
      // 同一天内的多笔不计入间隔统计
      if (gap > 0.5) intervals.push(gap);
    }
    if (intervals.length === 0) continue;

    const intervalMean = mean(intervals);
    const intervalCv = intervalMean > 0 ? stdDev(intervals) / intervalMean : 1;

    const matched = matchCycle(intervals);
    if (!matched) continue;
    if (intervalCv > INTERVAL_CV_THRESHOLD) continue;

    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;
    const daysSinceLast = daysBetween(last.date, now.toISOString());
    const typicalAmount = median(amounts);

    // 判断是否仍活跃：超过 1.6 个周期没扣款就认为已停
    const active = daysSinceLast <= matched.idealDays * 1.6 + 5;

    // 置信度：笔数越多、金额越稳、间隔越规律 → 越高
    const countScore = Math.min(txs.length / 5, 1);
    const amountScore = 1 - Math.min(amountCv / AMOUNT_CV_THRESHOLD, 1);
    const intervalScore = 1 - Math.min(intervalCv / INTERVAL_CV_THRESHOLD, 1);
    const confidence = Math.round((countScore * 0.35 + amountScore * 0.3 + intervalScore * 0.35) * 100) / 100;

    const annualizedCost = matched.cycle === 'irregular' ? typicalAmount * txs.length : (typicalAmount * 365.25) / matched.idealDays;

    results.push({
      merchant: first.merchant,
      count: txs.length,
      typicalAmount,
      intervalDays: Math.round(intervalMean * 10) / 10,
      cycle: matched.cycle,
      firstDate: first.date,
      lastDate: last.date,
      daysSinceLast: Math.max(0, Math.round(daysSinceLast)),
      active,
      totalSpent: amounts.reduce((s, v) => s + v, 0),
      annualizedCost,
      transactionIds: sorted.map((t) => t.id),
      confidence,
    });

    // 保留 key 以便调试（避免未使用告警）
    void key;
  }

  // 按年化成本降序，最贵的排前面
  return results.sort((a, b) => b.annualizedCost - a.annualizedCost);
}

/**
 * 重复扣款检测
 *
 * 「疑似重复扣款」的目标是抓出误扣/重复下单，而不是高频消费。
 * 地铁、咖啡这类商品天然会「同商户 + 相近金额 + 短期内多次」，必须排除。
 *
 * 判定条件（全部满足才报出）：
 * 1. 同一商户
 * 2. 间隔 ≤ 3 天（真正的重复扣款通常紧挨着发生）
 * 3. 金额完全相同（精确到分）
 * 4. 单笔金额 ≥ ¥10（过滤高频小额消费）
 * 5. 排除餐饮/交通等天然高频的分类
 */
const DUPLICATE_MAX_GAP_DAYS = 3;
const DUPLICATE_MIN_AMOUNT = 10;
const DUPLICATE_EXCLUDED_CATEGORIES = new Set(['food', 'transport', 'transfer']);

export function detectDuplicateCharges(transactions: Transaction[]): Transaction[] {
  const expenses = transactions
    .filter(
      (t) =>
        t.direction === 'expense' &&
        t.amount >= DUPLICATE_MIN_AMOUNT &&
        !DUPLICATE_EXCLUDED_CATEGORIES.has(t.category),
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  const flagged = new Set<string>();

  for (let i = 0; i < expenses.length; i++) {
    const a = expenses[i]!;
    for (let j = i + 1; j < expenses.length; j++) {
      const b = expenses[j]!;
      const gap = daysBetween(a.date, b.date);
      if (gap > DUPLICATE_MAX_GAP_DAYS) break;
      if (a.merchant !== b.merchant) continue;
      // 金额必须完全一致（精确到分），容忍浮点误差
      if (Math.abs(a.amount - b.amount) < 0.005) {
        flagged.add(b.id);
      }
    }
  }

  return expenses.filter((t) => flagged.has(t.id));
}
