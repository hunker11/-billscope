import { CATEGORIES, EXPENSE_CATEGORY_ORDER } from './categories';
import { detectDuplicateCharges, detectSubscriptions } from './subscriptions';
import type {
  Analysis,
  CategoryStat,
  HealthFinding,
  HealthReport,
  MerchantStat,
  MonthlyPoint,
  Transaction,
} from './types';

/** 金额格式化：¥1,234.56 */
export function formatMoney(value: number, digits = 2): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${value < 0 ? '-' : ''}¥${formatted}`;
}

/** 紧凑金额：¥1.2万 */
export function formatCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 10_000) return `${value < 0 ? '-' : ''}¥${(abs / 10_000).toFixed(1)}万`;
  if (abs >= 1_000) return `${value < 0 ? '-' : ''}¥${abs.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}`;
  return formatMoney(value, abs < 100 ? 2 : 0);
}

/** 日期格式化：2026-01-05 */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function monthKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function analyze(transactions: Transaction[], now = new Date()): Analysis {
  const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));

  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  const start = first?.date ?? now.toISOString();
  const end = last?.date ?? now.toISOString();
  const days = Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86_400_000) + 1);

  const totalIncome = sum(sorted.filter((t) => t.direction === 'income').map((t) => t.amount));
  const expenses = sorted.filter((t) => t.direction === 'expense');
  const totalExpense = sum(expenses.map((t) => t.amount));

  const monthly = buildMonthly(sorted);
  const categories = buildCategoryStats(expenses, totalExpense);
  const topMerchants = buildMerchantStats(expenses);
  const subscriptions = detectSubscriptions(sorted, now);
  const duplicateCharges = detectDuplicateCharges(sorted);

  const monthsCount = Math.max(1, monthly.length);
  const avgMonthlyExpense = totalExpense / monthsCount;

  // 订阅折算月成本
  const subscriptionMonthlyCost = sum(
    subscriptions.filter((s) => s.active).map((s) => s.annualizedCost / 12),
  );

  const health = buildHealthReport({
    totalIncome,
    totalExpense,
    avgMonthlyExpense,
    subscriptionMonthlyCost,
    subscriptions,
    duplicateCharges,
    categories,
    monthly,
  });

  return {
    transactions: sorted,
    range: { start, end, days },
    totalIncome,
    totalExpense,
    net: totalIncome - totalExpense,
    avgMonthlyExpense,
    monthly,
    categories,
    topMerchants,
    subscriptions,
    subscriptionMonthlyCost,
    duplicateCharges,
    health,
  };
}

/** 月度环比结果 */
export interface MonthOverMonth {
  cur: MonthlyPoint;
  prev: MonthlyPoint;
  /** 本月支出 - 上月支出 */
  delta: number;
  /** 变化率，上月为 0 时返回 null */
  rate: number;
}

/**
 * 最近两个「完整自然月」的支出环比。
 *
 * 当前月还没过完，直接拿来比会得出「支出下降」的假象，
 * 所以这里把当月排除在比较之外。
 */
export function computeMonthOverMonth(
  monthly: MonthlyPoint[],
  now = new Date(),
): MonthOverMonth | null {
  if (monthly.length < 2) return null;

  const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const complete = monthly.filter((m) => m.month < currentKey);
  if (complete.length < 2) return null;

  const cur = complete[complete.length - 1]!;
  const prev = complete[complete.length - 2]!;
  if (prev.expense === 0) return null;

  const delta = cur.expense - prev.expense;
  return { cur, prev, delta, rate: delta / prev.expense };
}

function sum(values: number[]): number {
  return values.reduce((s, v) => s + v, 0);
}

function buildMonthly(transactions: Transaction[]): MonthlyPoint[] {
  const map = new Map<string, MonthlyPoint>();

  for (const tx of transactions) {
    const key = monthKey(tx.date);
    let point = map.get(key);
    if (!point) {
      point = { month: key, income: 0, expense: 0, net: 0, count: 0 };
      map.set(key, point);
    }
    if (tx.direction === 'income') point.income += tx.amount;
    else point.expense += tx.amount;
    point.net = point.income - point.expense;
    point.count += 1;
  }

  const sorted = [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
  return fillMissingMonths(sorted);
}

/**
 * 补齐中间的空月份。
 *
 * 账单里某个月可能一笔交易都没有（只导出了部分账单、或者真的没花钱），
 * 若直接跳过该月，趋势图 X 轴会跳月、月度波动率也会被算得偏乐观。
 */
function fillMissingMonths(points: MonthlyPoint[]): MonthlyPoint[] {
  if (points.length < 2) return points;

  const first = points[0]!;
  const lastKey = points[points.length - 1]!.month;
  const byMonth = new Map(points.map((p) => [p.month, p]));

  const result: MonthlyPoint[] = [];
  const cursor = new Date(`${first.month}-01T00:00:00`);
  // 跨度保护：异常数据（如首尾相差十几年）不至于生成上千个点
  for (let guard = 0; guard < 240; guard++) {
    // cursor 是本地时间，必须读本地字段；走 toISOString 会在东八区掉到上一个月
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
    result.push(byMonth.get(key) ?? { month: key, income: 0, expense: 0, net: 0, count: 0 });
    if (key >= lastKey) break;
    cursor.setMonth(cursor.getMonth() + 1);
  }

  return result;
}

function buildCategoryStats(expenses: Transaction[], totalExpense: number): CategoryStat[] {
  const map = new Map<CategoryStat['category'], { amount: number; count: number }>();

  for (const tx of expenses) {
    const entry = map.get(tx.category) ?? { amount: 0, count: 0 };
    entry.amount += tx.amount;
    entry.count += 1;
    map.set(tx.category, entry);
  }

  const stats: CategoryStat[] = [];
  for (const id of EXPENSE_CATEGORY_ORDER) {
    const entry = map.get(id);
    if (!entry) continue;
    const meta = CATEGORIES[id];
    stats.push({
      category: id,
      label: meta.label,
      hex: meta.hex,
      amount: entry.amount,
      count: entry.count,
      share: totalExpense > 0 ? entry.amount / totalExpense : 0,
    });
  }

  return stats.sort((a, b) => b.amount - a.amount);
}

function buildMerchantStats(expenses: Transaction[]): MerchantStat[] {
  const map = new Map<string, MerchantStat>();

  for (const tx of expenses) {
    const entry = map.get(tx.merchant) ?? { merchant: tx.merchant, amount: 0, count: 0 };
    entry.amount += tx.amount;
    entry.count += 1;
    map.set(tx.merchant, entry);
  }

  return [...map.values()].sort((a, b) => b.amount - a.amount).slice(0, 12);
}

interface HealthInput {
  totalIncome: number;
  totalExpense: number;
  avgMonthlyExpense: number;
  subscriptionMonthlyCost: number;
  subscriptions: Analysis['subscriptions'];
  duplicateCharges: Transaction[];
  categories: CategoryStat[];
  monthly: MonthlyPoint[];
}

/**
 * 账单健康度评分（0-100）
 *
 * 五个维度各占 20 分：
 * 1. 结余率 —— 存得下钱吗
 * 2. 订阅负担 —— 订阅支出占比
 * 3. 重复扣款 —— 有没有白花的钱
 * 4. 支出集中度 —— 单一分类是否过高
 * 5. 支出稳定性 —— 月度波动是否剧烈
 */
function buildHealthReport(input: HealthInput): HealthReport {
  const findings: HealthFinding[] = [];
  let score = 100;

  // 1. 结余率
  if (input.totalIncome > 0) {
    const savingRate = (input.totalIncome - input.totalExpense) / input.totalIncome;
    if (savingRate >= 0.3) {
      findings.push({
        level: 'good',
        title: `结余率 ${(savingRate * 100).toFixed(1)}%`,
        detail: '储蓄情况良好，支出控制在健康区间。',
      });
    } else if (savingRate >= 0.1) {
      score -= 8;
      findings.push({
        level: 'info',
        title: `结余率 ${(savingRate * 100).toFixed(1)}%`,
        detail: '略有结余，但距离 30% 的舒适线还有空间。',
      });
    } else if (savingRate >= 0) {
      score -= 18;
      findings.push({
        level: 'warn',
        title: `结余率仅 ${(savingRate * 100).toFixed(1)}%`,
        detail: '收支几乎打平，一旦收入波动就会陷入被动。',
      });
    } else {
      score -= 28;
      findings.push({
        level: 'risk',
        title: `入不敷出 ${formatMoney(Math.abs(input.totalIncome - input.totalExpense))}`,
        detail: '支出超过收入，建议优先削减非必要开支。',
      });
    }
  } else {
    score -= 10;
    findings.push({
      level: 'info',
      title: '未识别到收入记录',
      detail: '这份账单可能只包含支出，因此无法评估结余率。',
    });
  }

  // 2. 订阅负担
  const activeSubs = input.subscriptions.filter((s) => s.active);
  if (activeSubs.length > 0) {
    const ratio = input.avgMonthlyExpense > 0 ? input.subscriptionMonthlyCost / input.avgMonthlyExpense : 0;
    if (ratio > 0.15) {
      score -= 15;
      findings.push({
        level: 'warn',
        title: `订阅占月支出 ${(ratio * 100).toFixed(1)}%`,
        detail: `${activeSubs.length} 项活跃订阅，每月约 ${formatMoney(input.subscriptionMonthlyCost)}，高于 15% 的警戒线。`,
      });
    } else {
      findings.push({
        level: 'good',
        title: `${activeSubs.length} 项订阅，月成本 ${formatMoney(input.subscriptionMonthlyCost)}`,
        detail: `订阅占月支出 ${(ratio * 100).toFixed(1)}%，处于可控范围。`,
      });
    }
  }

  // 3. 重复扣款
  if (input.duplicateCharges.length > 0) {
    const waste = sum(input.duplicateCharges.map((t) => t.amount));
    score -= Math.min(15, input.duplicateCharges.length * 3);
    findings.push({
      level: 'warn',
      title: `发现 ${input.duplicateCharges.length} 笔疑似重复扣款`,
      detail: `涉及金额约 ${formatMoney(waste)}，建议核对是否为误扣或重复下单。`,
    });
  }

  // 4. 支出集中度
  const top = input.categories[0];
  if (top && top.share > 0.5 && input.categories.length > 2) {
    score -= 10;
    findings.push({
      level: 'info',
      title: `${top.label}占支出 ${(top.share * 100).toFixed(1)}%`,
      detail: '单一分类占比过半，结构偏集中。',
    });
  }

  // 5. 月度波动
  if (input.monthly.length >= 3) {
    const expenses = input.monthly.map((m) => m.expense);
    const avg = sum(expenses) / expenses.length;
    const maxDev = Math.max(...expenses.map((v) => Math.abs(v - avg)));
    const volatility = avg > 0 ? maxDev / avg : 0;

    if (volatility > 0.6) {
      score -= 10;
      findings.push({
        level: 'warn',
        title: `月度支出波动 ${(volatility * 100).toFixed(0)}%`,
        detail: '最高月与均值差距较大，可能存在大额一次性支出。',
      });
    } else {
      findings.push({
        level: 'good',
        title: '月度支出较平稳',
        detail: `波动幅度 ${(volatility * 100).toFixed(0)}%，现金流可预测性好。`,
      });
    }
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const grade: HealthReport['grade'] =
    finalScore >= 85 ? 'A' : finalScore >= 70 ? 'B' : finalScore >= 55 ? 'C' : 'D';

  return { score: finalScore, grade, findings };
}
