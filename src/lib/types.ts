/** 统一交易模型：所有来源的账单都会被归一化成这个结构 */

export type Direction = 'expense' | 'income';

export interface Transaction {
  /** 唯一 id（来源内序号） */
  id: string;
  /** 交易时间，ISO 字符串 */
  date: string;
  /** 金额，单位元，恒为正数；方向由 direction 决定 */
  amount: number;
  direction: Direction;
  /** 商户 / 对方名称 */
  merchant: string;
  /** 原始商品说明 */
  description: string;
  /** 分类 id，见 categories.ts */
  category: CategoryId;
  /** 数据来源标识 */
  source: string;
}

export type CategoryId =
  | 'food'
  | 'transport'
  | 'housing'
  | 'shopping'
  | 'subscription'
  | 'entertainment'
  | 'medical'
  | 'education'
  | 'transfer'
  | 'income'
  | 'other';

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  /** Tailwind 颜色类，用于图表与标签 */
  color: string;
  /** 十六进制颜色，用于 SVG 图表 */
  hex: string;
}

/** 账单里需要识别的字段 */
export type BillField = 'date' | 'amount' | 'direction' | 'merchant' | 'description' | 'category' | 'status';

/** 解析后的原始表格 */
export interface ParsedTable {
  headers: string[];
  rows: string[][];
  /** 检测到的来源类型 */
  format: BillFormat;
  /** 跳过的表头行数 */
  skippedLines: number;
  /** 自动识别出的列映射（字段 → 列索引） */
  columns: Partial<Record<BillField, number>>;
}

export type BillFormat =
  | 'alipay'
  | 'wechat'
  | 'bank'
  | 'generic';

export interface BillSource {
  id: string;
  /** 文件名或「示例数据」 */
  name: string;
  format: BillFormat;
  transactions: Transaction[];
  /** 解析过程中的告警 */
  warnings: string[];
}

/** 重复订阅检测结果 */
export interface Subscription {
  /** 归一化后的商户名 */
  merchant: string;
  /** 该订阅的总笔数 */
  count: number;
  /** 单笔金额（取中位数，避免异常值干扰） */
  typicalAmount: number;
  /** 估算的扣款周期（天） */
  intervalDays: number;
  /** 周期类型 */
  cycle: 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'irregular';
  /** 首次与末次扣款时间 */
  firstDate: string;
  lastDate: string;
  /** 最近一次扣款距今天数 */
  daysSinceLast: number;
  /** 是否仍然活跃（末次扣款在合理窗口内） */
  active: boolean;
  /** 累计花费 */
  totalSpent: number;
  /** 折算年化成本 */
  annualizedCost: number;
  /** 关联的交易 id */
  transactionIds: string[];
  /** 置信度 0-1 */
  confidence: number;
}

export interface MonthlyPoint {
  /** YYYY-MM */
  month: string;
  income: number;
  expense: number;
  net: number;
  count: number;
}

export interface CategoryStat {
  category: CategoryId;
  label: string;
  hex: string;
  amount: number;
  count: number;
  /** 占总支出比例 0-1 */
  share: number;
}

export interface MerchantStat {
  merchant: string;
  amount: number;
  count: number;
}

export interface HealthFinding {
  level: 'good' | 'info' | 'warn' | 'risk';
  title: string;
  detail: string;
}

export interface HealthReport {
  /** 0-100 综合评分 */
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  findings: HealthFinding[];
}

export interface Analysis {
  transactions: Transaction[];
  /** 参与分析的时间范围 */
  range: { start: string; end: string; days: number };
  totalIncome: number;
  totalExpense: number;
  net: number;
  /** 月均支出 */
  avgMonthlyExpense: number;
  monthly: MonthlyPoint[];
  categories: CategoryStat[];
  topMerchants: MerchantStat[];
  subscriptions: Subscription[];
  /** 每月订阅总成本 */
  subscriptionMonthlyCost: number;
  /** 可疑的重复/相近扣款（同一商户短时间多次） */
  duplicateCharges: Transaction[];
  health: HealthReport;
}
