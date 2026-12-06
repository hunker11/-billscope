import { cleanCell, findHeaderRow, parseCsv } from './csv';
import type { BillField, BillFormat, BillSource, Direction, ParsedTable, Transaction } from './types';
import { classify } from './categories';

/**
 * 账单格式识别 + 列映射
 *
 * 现实中的账单表头千奇百怪，所以不写死列名，
 * 而是用「语义关键词 + 评分」的方式挑出最合适的列。
 */

type Field = BillField;

/** 各字段的候选表头关键词，分数越高越优先 */
const FIELD_HINTS: Record<Field, { kw: string[]; weight: number }[]> = {
  date: [
    { kw: ['交易时间', '付款时间', '交易创建时间', '时间', '日期', 'date', 'time', '交易日期'], weight: 10 },
  ],
  amount: [
    { kw: ['金额', 'amount', '交易金额', '实付金额', '付款金额', '收入金额', '支出金额'], weight: 10 },
    { kw: ['价格', 'price', '费用'], weight: 4 },
  ],
  direction: [
    { kw: ['收/支', '收支', '方向', '交易方向', '资金方向', 'type'], weight: 10 },
    { kw: ['交易类型', '类型'], weight: 3 },
  ],
  merchant: [
    { kw: ['交易对方', '对方名称', '商户名称', '商户', '商家', 'merchant', 'counterparty', '对方账号'], weight: 10 },
    { kw: ['对方', '店铺', '门店', '收款方'], weight: 6 },
  ],
  description: [
    { kw: ['商品说明', '商品名称', '商品', '说明', '备注', '摘要', 'description', 'remark', 'note'], weight: 10 },
    { kw: ['交易说明', '用途', '内容'], weight: 6 },
  ],
  category: [
    { kw: ['交易分类', '分类', '账单分类', '类型', 'category'], weight: 8 },
  ],
  status: [
    { kw: ['交易状态', '状态', '当前状态', 'status'], weight: 8 },
  ],
};

/** 用于识别来源的强特征词 */
const FORMAT_SIGNATURES: { format: BillFormat; patterns: RegExp[] }[] = [
  { format: 'alipay', patterns: [/支付宝/, /alipay/i, /交易号/, /资金状态/] },
  { format: 'wechat', patterns: [/微信/, /wechat/i, /微信支付/, /交易单号/] },
  // 不用裸「银行」二字：商户名里出现「招商银行」会把普通账单误判成银行流水
  { format: 'bank', patterns: [/银行流水|开户行|交易网点|借方发生额|贷方发生额|账户余额|卡号|借记卡|储蓄卡/] },
];

function scoreHeader(header: string, field: Field): number {
  const h = cleanCell(header).toLowerCase();
  if (!h) return 0;
  let best = 0;
  for (const hint of FIELD_HINTS[field]) {
    for (const kw of hint.kw) {
      const k = kw.toLowerCase();
      if (h === k) best = Math.max(best, hint.weight * 1.5);
      else if (h.includes(k)) best = Math.max(best, hint.weight);
    }
  }
  return best;
}

/** 为每个字段挑出得分最高的列；已用过的列不重复占用 */
export function mapColumns(headers: string[]): Partial<Record<Field, number>> {
  const result: Partial<Record<Field, number>> = {};
  const used = new Set<number>();

  const fields: Field[] = ['date', 'amount', 'direction', 'merchant', 'description', 'category', 'status'];

  // 先算所有 (field, column) 得分，按得分从高到低分配，避免强字段被弱字段抢走
  const candidates: { field: Field; col: number; score: number }[] = [];
  fields.forEach((field) => {
    headers.forEach((header, col) => {
      const score = scoreHeader(header, field);
      if (score > 0) candidates.push({ field, col, score });
    });
  });
  candidates.sort((a, b) => b.score - a.score);

  for (const c of candidates) {
    if (result[c.field] !== undefined) continue;
    if (used.has(c.col)) continue;
    result[c.field] = c.col;
    used.add(c.col);
  }

  return result;
}

function detectFormat(headers: string[], sampleRows: string[][], fullText: string): BillFormat {
  // 先看表头和样本行（特征词更集中，误判少）
  const focused = headers.join(' ') + ' ' + sampleRows.slice(0, 3).map((r) => r.join(' ')).join(' ');
  for (const sig of FORMAT_SIGNATURES) {
    if (sig.patterns.some((p) => p.test(focused))) return sig.format;
  }
  // 再看整份文本（支付宝/微信的标识常在表头前的说明行）
  const head = fullText.slice(0, 2000);
  for (const sig of FORMAT_SIGNATURES) {
    if (sig.patterns.some((p) => p.test(head))) return sig.format;
  }
  return 'generic';
}

/** 解析金额：兼容 ¥1,234.56 / 1 234.56 / -12.5 / (12.5) 等写法 */
export function parseAmount(raw: string): number | null {
  const cleaned = cleanCell(raw).replace(/[¥￥$,，\s元]/g, '');
  if (!cleaned) return null;

  // 会计写法：括号表示负数
  const isParenNegative = /^\(.*\)$/.test(cleaned);
  const body = cleaned.replace(/[()]/g, '');
  const value = Number(body);
  if (!Number.isFinite(value)) return null;
  return isParenNegative ? -Math.abs(value) : value;
}

/** 解析日期：兼容 2026-01-05 12:30:00 / 2026/1/5 / 2026年1月5日 / 时间戳 */
export function parseDate(raw: string): string | null {
  const s = cleanCell(raw);
  if (!s) return null;

  // 纯时间戳（秒或毫秒）
  if (/^\d{10}$/.test(s)) {
    return new Date(Number(s) * 1000).toISOString();
  }
  if (/^\d{13}$/.test(s)) {
    return new Date(Number(s)).toISOString();
  }

  // 中文日期
  const normalized = s
    .replace(/年|\.|\/|\\/g, '-')
    .replace(/月/g, '-')
    .replace(/日/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(.*)$/);
  if (match) {
    const [, y, m, d, rest] = match;
    const time = rest?.trim() || '00:00:00';
    const iso = `${y}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')} ${time}`;
    const date = new Date(iso.replace(' ', 'T'));
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }

  const fallback = new Date(s);
  if (!Number.isNaN(fallback.getTime())) return fallback.toISOString();

  return null;
}

const INCOME_WORDS = /收入|入账|收款|退款|退货|转入|贷方|收入金额|refund|income|credit/i;
const EXPENSE_WORDS = /支出|付款|支付|消费|转出|借方|扣款|expense|debit|payment/i;

/** 判断收支方向 */
function resolveDirection(
  directionRaw: string,
  amount: number,
  description: string,
): Direction {
  const raw = cleanCell(directionRaw);
  // 银行流水的「借/贷」是方向标记，必须精确匹配：
  // 否则「贷款」「借款」这类摘要会被单字规则误判（贷款 → 收入）
  if (/^贷(方)?$/.test(raw)) return 'income';
  if (/^借(方)?$/.test(raw)) return 'expense';

  if (INCOME_WORDS.test(raw)) return 'income';
  if (EXPENSE_WORDS.test(raw)) return 'expense';

  // 没有方向列时，靠金额正负
  if (amount < 0) return 'expense';

  // 部分账单用正数记收入、负数记支出，上面已处理；
  // 这里兜底看描述
  if (/退款|退货|收入|入账/.test(description)) return 'income';
  return 'expense';
}

/** 判定是否为需要过滤的交易（失败、关闭、已全额退款等） */
function isIgnorable(statusRaw: string, description: string): boolean {
  const s = statusRaw + ' ' + description;
  return /交易关闭|已关闭|支付失败|交易失败|已取消|未付款|已失效/.test(s);
}

/** 解析选项 */
export interface ParseOptions {
  /** 用户手动指定的列映射，覆盖自动识别结果；显式传 undefined 表示「不使用该列」 */
  columns?: Partial<Record<BillField, number>>;
}

/** 主入口：文本 → 交易列表 */
export function parseBill(text: string, fileName: string, options: ParseOptions = {}): BillSource {
  const warnings: string[] = [];
  const allRows = parseCsv(text);
  // 每次解析都生成独立 sourceId：同一文件被重复导入时交易 id 不会撞车
  const sourceId = cryptoId();

  if (allRows.length === 0) {
    return { id: sourceId, name: fileName, format: 'generic', transactions: [], warnings: ['文件为空或无法解析为 CSV'] };
  }

  const headerIdx = findHeaderRow(allRows);
  const headers = allRows[headerIdx]!.map(cleanCell);
  const dataRows = allRows.slice(headerIdx + 1);

  // 来源识别要看整份文本：支付宝/微信的标识通常在表头之前的说明行里
  const format = detectFormat(headers, dataRows, text);
  // 手动映射优先于自动识别
  const colMap = options.columns
    ? { ...mapColumns(headers), ...options.columns }
    : mapColumns(headers);

  if (colMap.date === undefined) warnings.push('未能识别「时间」列，已尝试按行顺序推断');
  if (colMap.amount === undefined) warnings.push('未能识别「金额」列，无法计算统计');

  const transactions: Transaction[] = [];
  let skipped = 0;

  dataRows.forEach((row, i) => {
    const get = (field: Field): string =>
      colMap[field] !== undefined ? cleanCell(row[colMap[field]!]) : '';

    const amountRaw = get('amount');
    const amount = parseAmount(amountRaw);
    const date = parseDate(get('date'));
    const statusRaw = get('status');
    const description = get('description');
    const merchant = get('merchant') || description || '未知商户';

    if (amount === null || amount === 0 || date === null) {
      skipped++;
      return;
    }
    if (isIgnorable(statusRaw, description)) {
      skipped++;
      return;
    }

    const direction = resolveDirection(get('direction'), amount, description);
    const absAmount = Math.abs(amount);

    // 构造用于分类的文本：商户 + 商品说明 + 原始分类
    const classifyText = [merchant, description, get('category')].join(' ');
    const category = direction === 'income' ? 'income' : classify(classifyText);

    transactions.push({
      id: `${sourceId}-${i}`,
      date,
      amount: absAmount,
      direction,
      merchant: normalizeMerchant(merchant),
      description,
      category,
      source: fileName,
    });
  });

  if (skipped > 0) {
    warnings.push(`跳过 ${skipped} 条无效记录（缺少时间/金额，或交易未成功）`);
  }
  if (transactions.length === 0) {
    warnings.push('没有解析出任何有效交易，请确认这是账单 CSV 文件');
  }

  return { id: sourceId, name: fileName, format, transactions, warnings };
}

/** 归一化商户名：去掉门店后缀、订单号等噪音，便于聚合 */
export function normalizeMerchant(raw: string): string {
  let s = cleanCell(raw);
  // 去掉括号内的门店/订单信息
  s = s.replace(/[（(][^）)]*[）)]/g, '').trim();
  // 去掉常见的前后缀
  s = s.replace(/^(支付宝|微信支付|财付通|银联|云闪付)[-—\s]*/i, '');
  s = s.replace(/[-—\s]*(旗舰店|专营店|官方旗舰店|小程序|公众号)$/, '');
  // 去掉长串数字（订单号）
  s = s.replace(/\d{6,}/g, '').trim();
  s = s.replace(/\s+/g, ' ');
  return s || '未知商户';
}

/** 表格预览（供列映射面板使用） */
export function toParsedTable(text: string): ParsedTable {
  const rows = parseCsv(text);
  const headerIdx = findHeaderRow(rows);
  const headers = rows[headerIdx]?.map(cleanCell) ?? [];
  const dataRows = rows.slice(headerIdx + 1);
  return {
    headers,
    rows: dataRows,
    format: detectFormat(headers, dataRows, text),
    skippedLines: headerIdx,
    columns: mapColumns(headers),
  };
}

function cryptoId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
}
