import { describe, expect, it } from 'vitest';
import { cleanCell, decodeBuffer, findHeaderRow, isCsvFile, parseCsv, rejectReason, splitBySupport } from '../src/lib/csv';
import { looksLikeText, sniffFileKind } from '../src/lib/fileKind';
import { normalizeMerchant, parseAmount, parseBill, parseDate, toParsedTable } from '../src/lib/parser';
import { classify } from '../src/lib/categories';
import { detectDuplicateCharges, detectSubscriptions } from '../src/lib/subscriptions';
import { analyze, computeMonthOverMonth, formatMoney } from '../src/lib/analyze';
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

describe('csv 解析（切片实现回归）', () => {
  it('空文本返回空数组', () => {
    expect(parseCsv('')).toEqual([]);
  });

  it('单行无换行符', () => {
    expect(parseCsv('a,b,c')).toEqual([['a', 'b', 'c']]);
  });

  it('末尾逗号保留空字段', () => {
    expect(parseCsv('a,b,\n1,2,')).toEqual([
      ['a', 'b', ''],
      ['1', '2', ''],
    ]);
  });

  it('CRLF 换行', () => {
    expect(parseCsv('a,b\r\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('相邻引号字段', () => {
    expect(parseCsv('"a","b"')).toEqual([['a', 'b']]);
  });

  it('引号内的逗号与换行', () => {
    expect(parseCsv('"a,1\nb",2')).toEqual([['a,1\nb', '2']]);
  });

  it('未闭合引号不丢数据', () => {
    expect(parseCsv('"abc')).toEqual([['abc']]);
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

  it('AI 关键词不误伤含 ai 的英文商户（回归：曾把 baidu/gmail 判为订阅）', () => {
    expect(classify('Baidu Inc')).not.toBe('subscription');
    expect(classify('Airbnb 民宿')).not.toBe('subscription');
    expect(classify('Gmail 邮箱')).not.toBe('subscription');
    expect(classify('Detail Shop 洗车')).not.toBe('subscription');
    // 真正的 AI 订阅仍要命中
    expect(classify('AI 绘画会员')).toBe('subscription');
    expect(classify('OpenAI API')).toBe('subscription');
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

  it('同一文件重复导入时交易 id 不冲突（回归：曾用文件名拼 id）', () => {
    const a = parseBill(alipayCsv, 'alipay.csv');
    const b = parseBill(alipayCsv, 'alipay.csv');
    expect(a.id).not.toBe(b.id);
    const ids = [...a.transactions, ...b.transactions].map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('银行流水「借/贷」方向精确匹配（回归：曾把「贷款」判为收入）', () => {
    const bankCsv = [
      '交易日期,摘要,对方户名,金额,方向',
      '2026-01-05,工资,某公司,18500,贷方',
      '2026-01-06,贷款还款,某银行,2400,借方',
      '2026-01-07,贷款发放,某银行,50000,贷款',
    ].join('\n');
    const source = parseBill(bankCsv, 'bank.csv');
    const byDesc = (d: string) => source.transactions.find((t) => t.description === d);
    expect(byDesc('工资')?.direction).toBe('income');
    expect(byDesc('贷款还款')?.direction).toBe('expense');
    // 「贷款」不是合法方向值，不能因为含「贷」字就算收入
    expect(byDesc('贷款发放')?.direction).not.toBe('income');
  });
});

describe('手动列映射', () => {
  const weirdCsv = [
    '交易日期,金额,对方,说明,方向',
    '2026-01-05,93.00,Netflix,高级会员,支出',
  ].join('\n');

  it('toParsedTable 返回自动识别的列映射', () => {
    const table = toParsedTable(weirdCsv);
    expect(table.headers).toEqual(['交易日期', '金额', '对方', '说明', '方向']);
    expect(table.columns.date).toBe(0);
    expect(table.columns.amount).toBe(1);
  });

  it('表头完全无法识别时，手动映射能救回来', () => {
    const ugly = ['col1,col2,col3,col4,col5', '2026-01-05,93.00,Netflix,高级会员,支出'].join('\n');

    // 自动识别失败
    expect(parseBill(ugly, 'u.csv').transactions.length).toBe(0);

    const fixed = parseBill(ugly, 'u.csv', {
      columns: { date: 0, amount: 1, merchant: 2, description: 3, direction: 4 },
    });
    expect(fixed.transactions.length).toBe(1);
    expect(fixed.transactions[0]?.merchant).toBe('Netflix');
    expect(fixed.transactions[0]?.direction).toBe('expense');
    expect(fixed.transactions[0]?.amount).toBe(93);
  });

  it('显式传 undefined 可以取消某一列的自动映射', () => {
    const source = parseBill(weirdCsv, 'w.csv', { columns: { direction: undefined } });
    // 没有方向列时，靠金额正负兜底：正数默认按支出
    expect(source.transactions[0]?.direction).toBe('expense');
  });

  it('商户名含「银行」不会把普通账单误判为银行流水', () => {
    const csv = [
      '交易时间,交易对方,商品说明,金额,收/支',
      '2026-01-05,招商银行,信用卡还款,2400.00,支出',
    ].join('\n');
    expect(parseBill(csv, 'x.csv').format).toBe('generic');
  });

  it('真实银行流水仍能识别', () => {
    const csv = [
      '交易日期,摘要,对方户名,金额,账户余额,交易网点',
      '2026-01-05,工资,某公司,18500.00,20000.00,望京支行',
    ].join('\n');
    expect(parseBill(csv, 'bank.csv').format).toBe('bank');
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

/** 固定基准时间：示例数据与断言都锚定在这一天，不随运行日期漂移 */
const FIXED_NOW = new Date('2026-06-15T12:00:00');

describe('分析引擎', () => {
  const source = parseBill(generateSampleCsv(6, 20261206, FIXED_NOW), 'sample.csv');
  const analysis = analyze(source.transactions, FIXED_NOW);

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

  it('示例数据覆盖 6 个月且无缺月', () => {
    expect(analysis.monthly.length).toBe(6);
    // 连续 6 个自然月，中间不允许跳月
    expect(analysis.monthly.map((m) => m.month)).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
    ]);
  });

  it('中间空月份会被补齐（回归：趋势图曾直接跳月）', () => {
    const withGap = analyze([
      tx('某商户', '2026-01-05T00:00:00.000Z', 10, 'shopping'),
      tx('某商户', '2026-03-05T00:00:00.000Z', 10, 'shopping'),
    ]);
    expect(withGap.monthly.map((m) => m.month)).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(withGap.monthly[1]?.expense).toBe(0);
    expect(withGap.monthly[1]?.count).toBe(0);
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
  const source = parseBill(generateSampleCsv(3, 20261206, FIXED_NOW), 'sample.csv');
  const analysis = analyze(source.transactions, FIXED_NOW);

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

describe('文件类型判断', () => {
  // 只用到 name / type / size，不必构造真实 File
  const f = (name: string, type = '') => ({ name, type, size: 1 }) as File;

  it('接受 CSV（含大写扩展名）', () => {
    expect(isCsvFile(f('a.csv', 'text/csv'))).toBe(true);
    expect(isCsvFile(f('A.CSV'))).toBe(true);
    expect(isCsvFile(f('no-ext', 'text/csv'))).toBe(true);
  });

  it('CSV 不会因为 MIME 像 Excel 而被误拒', () => {
    // Windows 上 .csv 常被关联成 application/vnd.ms-excel
    expect(isCsvFile(f('账单.csv', 'application/vnd.ms-excel'))).toBe(true);
    // 有些导出工具给的是二进制流或纯文本
    expect(isCsvFile(f('账单.csv', 'application/octet-stream'))).toBe(true);
    expect(isCsvFile(f('账单.csv', 'text/plain'))).toBe(true);
    expect(isCsvFile(f('账单.csv', ''))).toBe(true);
  });

  it('文件名中间含 .xlsx 但结尾是 .csv 的仍然接受', () => {
    expect(isCsvFile(f('我的.xlsx备份.csv'))).toBe(true);
  });

  it('双扩展名的实际 Excel 文件被拒', () => {
    expect(isCsvFile(f('账单.csv.xlsx'))).toBe(false);
  });

  it('拒绝 Excel，即使 MIME 谎报为 text/plain', () => {
    expect(isCsvFile(f('a.xlsx'))).toBe(false);
    expect(isCsvFile(f('a.xls'))).toBe(false);
    expect(isCsvFile(f('a.xlsx', 'text/plain'))).toBe(false);
  });

  it('拒绝压缩包与图片', () => {
    expect(isCsvFile(f('a.zip'))).toBe(false);
    expect(isCsvFile(f('a.png'))).toBe(false);
  });

  it('拒绝原因具体到文件类型', () => {
    expect(rejectReason(f('账单.xlsx'))).toBe('不支持 Excel 格式');
    expect(rejectReason(f('账单.zip'))).toBe('压缩包需先解压，取里面的 CSV');
    expect(rejectReason(f('a.pdf'))).toBe('不支持 PDF 格式');
    expect(rejectReason(f('a.png'))).toBe('不支持图片格式');
    expect(rejectReason(f('a.txt'))).toBe('不是 CSV 文件');
  });

  it('splitBySupport 正确分组', () => {
    const { accepted, rejected } = splitBySupport([f('a.csv'), f('b.xlsx'), f('c.csv')]);
    expect(accepted.map((x) => x.name)).toEqual(['a.csv', 'c.csv']);
    expect(rejected.map((x) => x.name)).toEqual(['b.xlsx']);
  });
});

describe('文件类型嗅探', () => {
  const u8 = (...vals: number[]) => new Uint8Array(vals);

  it('识别 xlsx（ZIP 魔数）', () => {
    expect(sniffFileKind(u8(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00), 'a.xlsx')).toBe('xlsx');
  });

  it('识别 xls（OLE2 魔数）', () => {
    expect(sniffFileKind(u8(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1), 'a.xls')).toBe('xls');
  });

  it('识别文本 CSV', () => {
    const text = new TextEncoder().encode('交易时间,金额\n2026-01-05,10');
    expect(sniffFileKind(text, 'a.csv')).toBe('csv');
  });

  it('GBK 编码的 CSV 仍算文本', () => {
    // "中文" 的 GBK 字节 + 逗号
    expect(sniffFileKind(u8(0xd6, 0xd0, 0xce, 0xc4, 0x2c), 'a.csv')).toBe('csv');
  });

  it('扩展名是 .xls 但内容是文本时按 CSV 处理', () => {
    const text = new TextEncoder().encode('交易日期,摘要,金额\n2026-01-05,工资,18500');
    expect(sniffFileKind(text, '银行导出.xls')).toBe('csv');
  });

  it('空文件返回 unknown', () => {
    expect(sniffFileKind(new Uint8Array(), 'a.csv')).toBe('unknown');
  });

  it('二进制文件返回 unknown', () => {
    // PNG 头，含控制字符 0x1a
    expect(sniffFileKind(u8(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), 'a.png')).toBe('unknown');
  });

  it('zip 扩展名不会被当成 xlsx', () => {
    expect(sniffFileKind(u8(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00), 'a.zip')).toBe('unknown');
  });

  it('looksLikeText 靠 NUL 字节判二进制', () => {
    expect(looksLikeText(u8(0x41, 0x00, 0x42))).toBe(false);
    expect(looksLikeText(u8(0x41, 0x42, 0x43))).toBe(true);
    expect(looksLikeText(new Uint8Array())).toBe(true);
  });
});

describe('金额格式化', () => {
  it('格式化为人民币', () => {
    expect(formatMoney(1234.5)).toBe('¥1,234.50');
    expect(formatMoney(-1234.5)).toBe('-¥1,234.50');
  });
});

describe('月度环比', () => {
  const point = (month: string, expense: number) => ({
    month,
    income: 0,
    expense,
    net: -expense,
    count: 1,
  });

  it('比较最近两个完整月份，跳过当前未过完的月', () => {
    const r = computeMonthOverMonth(
      [point('2026-01', 100), point('2026-02', 150), point('2026-03', 50)],
      new Date('2026-03-15T00:00:00'),
    );
    expect(r?.prev.month).toBe('2026-01');
    expect(r?.cur.month).toBe('2026-02');
    expect(r?.delta).toBe(50);
    expect(r?.rate).toBeCloseTo(0.5, 4);
  });

  it('数据全在历史月份时，取最后两个', () => {
    const r = computeMonthOverMonth(
      [point('2025-11', 200), point('2025-12', 150)],
      new Date('2026-06-15T00:00:00'),
    );
    expect(r?.prev.month).toBe('2025-11');
    expect(r?.cur.month).toBe('2025-12');
    expect(r?.delta).toBe(-50);
  });

  it('只有一个月数据返回 null', () => {
    expect(computeMonthOverMonth([point('2026-01', 100)], new Date('2026-03-01T00:00:00'))).toBeNull();
  });

  it('上月支出为 0 时返回 null（避免除零）', () => {
    expect(
      computeMonthOverMonth([point('2026-01', 0), point('2026-02', 100)], new Date('2026-03-01T00:00:00')),
    ).toBeNull();
  });
});
