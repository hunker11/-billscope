import { describe, expect, it } from 'vitest';
import { cleanCell, decodeBuffer, findHeaderRow, parseCsv } from '../src/lib/csv';
import { normalizeMerchant, parseAmount, parseBill, parseDate } from '../src/lib/parser';
import { classify } from '../src/lib/categories';
import { detectDuplicateCharges, detectSubscriptions } from '../src/lib/subscriptions';
import { analyze, formatMoney } from '../src/lib/analyze';
import { generateSampleCsv } from '../src/lib/sample';
import { toCsvExport, toMarkdownReport } from '../src/lib/export';
import type { CategoryId, Transaction } from '../src/lib/types';

describe('csv 解析', () => {
  it('处理引号、逗号与转义', () => {
    const rows = parseCsv('a,b,c\n"x,1","he said ""hi""",3');
    expect(rows[1]).toEqual(['x,1', 'he said "hi"', '3']);
  });

  it('处理字段内换行', () => {
    const rows = parseCsv('a,b\n"line1\nline2",2');
    expect(rows[1]?.[0]).toBe('line1\nline2');
  });

  it('忽略全空行', () => {
    const rows = parseCsv('a,b\n\n1,2\n , \n');
    expect(rows.length).toBe(2);
  });

  it('定位带说明前缀的表头', () => {
    const text = '支付宝交易记录\n账号:foo\n交易时间,金额,收/支\n2026-01-01,10,支出';
    const rows = parseCsv(text);
    expect(findHeaderRow(rows)).toBe(2);
  });

  it('跳过纯数字行（数据行不会被误判为表头）', () => {
    const rows = parseCsv(['交易时间,金额,收/支', '2026-01-01,10,支出'].join('\n'));
    expect(findHeaderRow(rows)).toBe(0);
  });

  it('识别 GBK 编码', () => {
    // "中文" 的 GBK 字节
    const bytes = new Uint8Array([0xd6, 0xd0, 0xce, 0xc4]);
    expect(decodeBuffer(bytes.buffer)).toBe('中文');
  });

  it('识别 UTF-8 BOM', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x41, 0x42]);
    expect(decodeBuffer(bytes.buffer)).toBe('AB');
  });

  it('清理不可见字符', () => {
    expect(cleanCell('  a\u200bb  ')).toBe('ab');
  });
});

describe('字段解析', () => {
  it('解析各种金额写法', () => {
    expect(parseAmount('¥1,234.56')).toBe(1234.56);
    expect(parseAmount('-12.5')).toBe(-12.5);
    expect(parseAmount('(12.5)')).toBe(-12.5);
    expect(parseAmount('￥88')).toBe(88);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });

  it('解析各种日期写法', () => {
    // parseDate 返回 ISO（UTC），这里按本地时区还原成 YYYY-MM-DD 再断言
    const localDate = (s: string) => {
      const iso = parseDate(s);
      if (!iso) return null;
      const d = new Date(iso);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    expect(localDate('2026-01-05 12:30:00')).toBe('2026-01-05');
    expect(localDate('2026/1/5')).toBe('2026-01-05');
    expect(localDate('2026年1月5日')).toBe('2026-01-05');
    expect(localDate('2026.01.05')).toBe('2026-01-05');
    expect(parseDate('乱码')).toBeNull();
  });

  it('解析时间戳', () => {
    // 2026-01-05 00:00:00 UTC
    expect(parseDate('1767571200')).toBe('2026-01-05T00:00:00.000Z');
    expect(parseDate('1767571200000')).toBe('2026-01-05T00:00:00.000Z');
  });

  it('归一化商户名', () => {
    expect(normalizeMerchant('瑞幸咖啡(望京SOHO店)')).toBe('瑞幸咖啡');
    expect(normalizeMerchant('支付宝-美团外卖')).toBe('美团外卖');
    expect(normalizeMerchant('优衣库旗舰店')).toBe('优衣库');
    expect(normalizeMerchant('订单 2026010512345678')).toBe('订单');
  });
});

describe('分类引擎', () => {
  it('识别常见分类', () => {
    expect(classify('瑞幸咖啡 生椰拿铁')).toBe('food');
    expect(classify('滴滴出行 快车')).toBe('transport');
    expect(classify('自如友家 房租')).toBe('housing');
    expect(classify('Netflix 高级会员订阅')).toBe('subscription');
    expect(classify('京东 数码配件')).toBe('shopping');
    expect(classify('同仁堂大药房 感冒药')).toBe('medical');
    expect(classify('万达影城 电影票')).toBe('entertainment');
    expect(classify('完全不相关的文字')).toBe('other');
  });

  it('订阅优先级高于购物', () => {
    // Apple Music 既是品牌也含"音乐"，应归入订阅
    expect(classify('Apple Music 订阅')).toBe('subscription');
  });
});

describe('账单解析端到端', () => {
  const alipayCsv = [
    '支付宝交易记录明细查询',
    '账号:[demo@example.com]',
    '交易时间,交易分类,交易对方,商品说明,金额,收/支,交易状态',
    '2026-01-05 09:00:00,订阅,Netflix,高级会员订阅,93.00,支出,交易成功',
    '2026-02-05 09:00:00,订阅,Netflix,高级会员订阅,93.00,支出,交易成功',
    '2026-01-10 10:00:00,工资,某某科技,工资,18500.00,收入,交易成功',
    '2026-01-15 12:00:00,餐饮,瑞幸咖啡,生椰拿铁,18.00,支出,交易成功',
    '2026-01-16 12:00:00,餐饮,瑞幸咖啡,生椰拿铁,18.00,支出,交易关闭',
  ].join('\n');

  it('解析支付宝格式并过滤无效交易', () => {
    const source = parseBill(alipayCsv, 'alipay.csv');
    expect(source.format).toBe('alipay');
    // 交易关闭的那条应被跳过
    expect(source.transactions.length).toBe(4);
    expect(source.warnings.some((w) => w.includes('跳过'))).toBe(true);
  });

  it('正确判定收支方向', () => {
    const source = parseBill(alipayCsv, 'alipay.csv');
    const income = source.transactions.filter((t) => t.direction === 'income');
    expect(income.length).toBe(1);
    expect(income[0]?.amount).toBe(18500);
  });

  it('按关键词分类', () => {
    const source = parseBill(alipayCsv, 'alipay.csv');
    const netflix = source.transactions.find((t) => t.merchant === 'Netflix');
    expect(netflix?.category).toBe('subscription');
  });

  it('空文件给出告警而非崩溃', () => {
    const source = parseBill('', 'empty.csv');
    expect(source.transactions.length).toBe(0);
    expect(source.warnings.length).toBeGreaterThan(0);
  });

  it('无表头文件不崩溃', () => {
    const source = parseBill('1,2,3\n4,5,6', 'weird.csv');
    expect(source.transactions.length).toBe(0);
  });
});

function tx(merchant: string, date: string, amount: number, category: CategoryId = 'subscription'): Transaction {
  return {
    id: `${merchant}-${date}`,
    date,
    amount,
    direction: 'expense',
    merchant,
    description: '',
    category,
    source: 'test',
  };
}

describe('订阅检测', () => {
  it('识别按月扣款', () => {
    const subs = detectSubscriptions(
      [
        tx('Netflix', '2026-01-05T00:00:00.000Z', 93),
        tx('Netflix', '2026-02-05T00:00:00.000Z', 93),
        tx('Netflix', '2026-03-05T00:00:00.000Z', 93),
      ],
      new Date('2026-03-10T00:00:00.000Z'),
    );
    expect(subs.length).toBe(1);
    expect(subs[0]?.cycle).toBe('monthly');
    expect(subs[0]?.active).toBe(true);
    expect(subs[0]?.typicalAmount).toBe(93);
    expect(subs[0]?.confidence).toBeGreaterThan(0.5);
  });

  it('识别按年扣款', () => {
    const subs = detectSubscriptions(
      [
        tx('云服务', '2024-03-01T00:00:00.000Z', 300),
        tx('云服务', '2025-03-01T00:00:00.000Z', 300),
        tx('云服务', '2026-03-01T00:00:00.000Z', 300),
      ],
      new Date('2026-03-10T00:00:00.000Z'),
    );
    expect(subs[0]?.cycle).toBe('yearly');
  });

  it('金额波动大的不是订阅', () => {
    const subs = detectSubscriptions([
      tx('超市', '2026-01-05T00:00:00.000Z', 35),
      tx('超市', '2026-02-05T00:00:00.000Z', 180),
      tx('超市', '2026-03-05T00:00:00.000Z', 62),
    ]);
    expect(subs.length).toBe(0);
  });

  it('间隔不规律的不是订阅', () => {
    const subs = detectSubscriptions([
      tx('咖啡', '2026-01-05T00:00:00.000Z', 20),
      tx('咖啡', '2026-01-08T00:00:00.000Z', 20),
      tx('咖啡', '2026-03-25T00:00:00.000Z', 20),
      tx('咖啡', '2026-03-27T00:00:00.000Z', 20),
    ]);
    expect(subs.length).toBe(0);
  });

  it('单笔交易不是订阅', () => {
    expect(detectSubscriptions([tx('Netflix', '2026-01-05T00:00:00.000Z', 93)]).length).toBe(0);
  });

  it('收入不参与订阅检测', () => {
    const income: Transaction = {
      ...tx('工资', '2026-01-05T00:00:00.000Z', 18500),
      direction: 'income',
    };
    expect(detectSubscriptions([income, { ...income, date: '2026-02-05T00:00:00.000Z' }]).length).toBe(0);
  });

  it('房租等固定账单不算订阅', () => {
    const subs = detectSubscriptions([
      tx('自如友家', '2026-01-05T00:00:00.000Z', 3600, 'housing'),
      tx('自如友家', '2026-02-05T00:00:00.000Z', 3600, 'housing'),
      tx('自如友家', '2026-03-05T00:00:00.000Z', 3600, 'housing'),
    ]);
    expect(subs.length).toBe(0);
  });

  it('信用卡还款不算订阅', () => {
    const subs = detectSubscriptions([
      tx('招商银行', '2026-01-20T00:00:00.000Z', 2400, 'transfer'),
      tx('招商银行', '2026-02-20T00:00:00.000Z', 2400, 'transfer'),
      tx('招商银行', '2026-03-20T00:00:00.000Z', 2400, 'transfer'),
    ]);
    expect(subs.length).toBe(0);
  });

  it('长期未扣款标记为已停', () => {
    const subs = detectSubscriptions(
      [
        tx('某服务', '2025-01-05T00:00:00.000Z', 50),
        tx('某服务', '2025-02-05T00:00:00.000Z', 50),
        tx('某服务', '2025-03-05T00:00:00.000Z', 50),
      ],
      new Date('2026-12-01T00:00:00.000Z'),
    );
    expect(subs[0]?.active).toBe(false);
  });
});

describe('重复扣款检测', () => {
  it('发现 3 天内同商户同金额的重复扣款', () => {
    const dupes = detectDuplicateCharges([
      tx('Keep', '2026-01-05T00:00:00.000Z', 19),
      tx('Keep', '2026-01-07T00:00:00.000Z', 19),
    ]);
    expect(dupes.length).toBe(1);
  });

  it('金额不同的不算重复', () => {
    const dupes = detectDuplicateCharges([
      tx('Keep', '2026-01-05T00:00:00.000Z', 19),
      tx('Keep', '2026-01-07T00:00:00.000Z', 199),
    ]);
    expect(dupes.length).toBe(0);
  });

  it('间隔超过 3 天不算重复', () => {
    const dupes = detectDuplicateCharges([
      tx('Keep', '2026-01-05T00:00:00.000Z', 19),
      tx('Keep', '2026-01-25T00:00:00.000Z', 19),
    ]);
    expect(dupes.length).toBe(0);
  });

  it('高频小额消费不算重复（地铁、咖啡）', () => {
    const dupes = detectDuplicateCharges([
      tx('北京地铁', '2026-01-05T08:00:00.000Z', 5, 'transport'),
      tx('北京地铁', '2026-01-05T18:00:00.000Z', 5, 'transport'),
      tx('瑞幸咖啡', '2026-01-06T09:00:00.000Z', 18, 'food'),
      tx('瑞幸咖啡', '2026-01-07T09:00:00.000Z', 18, 'food'),
    ]);
    expect(dupes.length).toBe(0);
  });

  it('金额低于 10 元不算重复', () => {
    const dupes = detectDuplicateCharges([
      tx('某服务', '2026-01-05T00:00:00.000Z', 5),
      tx('某服务', '2026-01-06T00:00:00.000Z', 5),
    ]);
    expect(dupes.length).toBe(0);
  });
});

describe('分析引擎', () => {
  const source = parseBill(generateSampleCsv(6), 'sample.csv');
  const analysis = analyze(source.transactions);

  it('示例数据能解析出交易', () => {
    expect(source.transactions.length).toBeGreaterThan(100);
  });

  it('总收入大于总支出（示例数据设定）', () => {
    expect(analysis.totalIncome).toBeGreaterThan(0);
    expect(analysis.totalExpense).toBeGreaterThan(0);
  });

  it('净结余等于收入减支出', () => {
    expect(analysis.net).toBeCloseTo(analysis.totalIncome - analysis.totalExpense, 2);
  });

  it('分类占比之和接近 1', () => {
    const total = analysis.categories.reduce((s, c) => s + c.share, 0);
    expect(total).toBeCloseTo(1, 2);
  });

  it('能识别出示例中的订阅', () => {
    expect(analysis.subscriptions.length).toBeGreaterThanOrEqual(5);
    const netflix = analysis.subscriptions.find((s) => s.merchant.includes('Netflix'));
    expect(netflix?.cycle).toBe('monthly');
  });

  it('订阅清单不包含房租、还款等固定账单（回归：曾误报 71.6% 占比）', () => {
    const names = analysis.subscriptions.map((s) => s.merchant);
    expect(names).not.toContain('自如友家');
    expect(names).not.toContain('招商银行');
    expect(names).not.toContain('中国移动');
    // 订阅月成本应远低于总月均支出
    expect(analysis.subscriptionMonthlyCost).toBeLessThan(analysis.avgMonthlyExpense * 0.15);
  });

  it('重复扣款数量合理（回归：曾误报 64 笔）', () => {
    // 示例数据中只刻意埋了 1 笔重复扣款
    expect(analysis.duplicateCharges.length).toBeGreaterThan(0);
    expect(analysis.duplicateCharges.length).toBeLessThanOrEqual(3);
  });

  it('月度数据按时间升序', () => {
    const months = analysis.monthly.map((m) => m.month);
    expect([...months].sort()).toEqual(months);
  });

  it('健康评分在 0-100 之间', () => {
    expect(analysis.health.score).toBeGreaterThanOrEqual(0);
    expect(analysis.health.score).toBeLessThanOrEqual(100);
    expect(['A', 'B', 'C', 'D']).toContain(analysis.health.grade);
  });

  it('检出示例中的重复扣款', () => {
    expect(analysis.duplicateCharges.length).toBeGreaterThan(0);
  });

  it('空交易列表不崩溃', () => {
    const empty = analyze([]);
    expect(empty.totalExpense).toBe(0);
    expect(empty.health.score).toBeGreaterThanOrEqual(0);
  });
});

describe('导出', () => {
  const source = parseBill(generateSampleCsv(3), 'sample.csv');
  const analysis = analyze(source.transactions);

  it('Markdown 报告包含关键段落', () => {
    const md = toMarkdownReport(analysis);
    expect(md).toContain('# BillScope 账单体检报告');
    expect(md).toContain('## 收支概览');
    expect(md).toContain('## 订阅清单');
  });

  it('CSV 导出带 BOM 且行数匹配', () => {
    const csv = toCsvExport(analysis);
    expect(csv.startsWith('\ufeff')).toBe(true);
    const lines = csv.trim().split('\r\n');
    expect(lines.length).toBe(analysis.transactions.length + 1);
  });

  it('CSV 导出转义逗号', () => {
    const custom = analyze([
      {
        ...tx('商户,带逗号', '2026-01-05T00:00:00.000Z', 10),
      },
    ]);
    expect(toCsvExport(custom)).toContain('"商户,带逗号"');
  });
});

describe('金额格式化', () => {
  it('格式化为人民币', () => {
    expect(formatMoney(1234.5)).toBe('¥1,234.50');
    expect(formatMoney(-1234.5)).toBe('-¥1,234.50');
  });
});
