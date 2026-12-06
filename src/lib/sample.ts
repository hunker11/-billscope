/**
 * 示例账单生成器
 *
 * 用途：让用户不导入真实账单也能体验全部功能。
 * 生成的是「支付宝风格」的 CSV 文本，走与真实文件完全相同的解析路径，
 * 这样示例本身也是解析器的一次端到端验证。
 */

/** 确定性伪随机，保证每次生成的示例一致 */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 4_294_967_296;
  };
}

interface Recurring {
  merchant: string;
  item: string;
  amount: number;
  dayOfMonth: number;
  category: string;
}

interface OneOff {
  merchant: string;
  items: string[];
  min: number;
  max: number;
  category: string;
  /** 每月期望发生次数 */
  perMonth: number;
}

const RECURRING: Recurring[] = [
  { merchant: 'Netflix', item: '高级会员订阅', amount: 93, dayOfMonth: 5, category: '订阅' },
  { merchant: 'Spotify', item: 'Premium 个人版', amount: 15, dayOfMonth: 12, category: '订阅' },
  { merchant: 'ChatGPT', item: 'Plus 订阅', amount: 145, dayOfMonth: 18, category: '订阅' },
  { merchant: '百度网盘', item: '超级会员连续包月', amount: 25, dayOfMonth: 3, category: '订阅' },
  { merchant: '腾讯视频', item: 'VIP 连续包月', amount: 30, dayOfMonth: 8, category: '订阅' },
  { merchant: '中国移动', item: '话费套餐', amount: 128, dayOfMonth: 1, category: '订阅' },
  { merchant: '自如友家', item: '房租', amount: 3600, dayOfMonth: 5, category: '居住' },
  { merchant: '国家电网', item: '电费', amount: 186, dayOfMonth: 15, category: '居住' },
  { merchant: '招商银行', item: '信用卡还款', amount: 2400, dayOfMonth: 20, category: '转账' },
  { merchant: 'Keep', item: '会员连续包月', amount: 19, dayOfMonth: 22, category: '订阅' },
];

const ONE_OFF: OneOff[] = [
  {
    merchant: '瑞幸咖啡',
    items: ['生椰拿铁', '美式', '拿铁', '橙 C 美式'],
    min: 12,
    max: 28,
    category: '餐饮',
    perMonth: 9,
  },
  {
    merchant: '美团外卖',
    items: ['午餐外卖', '晚餐外卖', '夜宵', '工作餐'],
    min: 22,
    max: 68,
    category: '餐饮',
    perMonth: 14,
  },
  {
    merchant: '盒马鲜生',
    items: ['生鲜果蔬', '牛奶鸡蛋', '零食饮料', '日用百货'],
    min: 45,
    max: 260,
    category: '餐饮',
    perMonth: 4,
  },
  {
    merchant: '滴滴出行',
    items: ['快车', '专车', '拼车'],
    min: 16,
    max: 75,
    category: '交通',
    perMonth: 7,
  },
  {
    merchant: '北京地铁',
    items: ['地铁乘车', '公交乘车'],
    min: 4,
    max: 9,
    category: '交通',
    perMonth: 16,
  },
  {
    merchant: '京东',
    items: ['数码配件', '家居用品', '图书', '个护清洁'],
    min: 39,
    max: 520,
    category: '购物',
    perMonth: 3,
  },
  {
    merchant: '优衣库',
    items: ['女装', '男装', '童装'],
    min: 99,
    max: 399,
    category: '购物',
    perMonth: 0.6,
  },
  {
    merchant: '海底捞',
    items: ['火锅聚餐', '火锅'],
    min: 180,
    max: 420,
    category: '餐饮',
    perMonth: 0.8,
  },
  {
    merchant: '万达影城',
    items: ['电影票', 'IMAX 电影票'],
    min: 45,
    max: 120,
    category: '娱乐',
    perMonth: 0.9,
  },
  {
    merchant: '叮咚买菜',
    items: ['蔬菜水果', '肉类海鲜'],
    min: 35,
    max: 140,
    category: '餐饮',
    perMonth: 3,
  },
  {
    merchant: '同仁堂大药房',
    items: ['感冒药', '维生素', '创可贴'],
    min: 28,
    max: 160,
    category: '医疗',
    perMonth: 0.5,
  },
  {
    merchant: '京东图书',
    items: ['技术书籍', '小说', '经管'],
    min: 45,
    max: 130,
    category: '教育',
    perMonth: 0.7,
  },
];

/**
 * 生成示例 CSV（支付宝风格，带前置说明行）
 *
 * @param months 覆盖的月份数
 * @param seed   伪随机种子，固定种子保证数据可复现
 * @param now    数据基准时间；测试时传入固定值，避免结果随运行日期漂移
 */
export function generateSampleCsv(months = 6, seed = 20261206, now = new Date()): string {
  const rng = createRng(seed);
  const rows: string[][] = [];

  const pad = (n: number) => String(n).padStart(2, '0');
  const fmtDate = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

  for (let m = months - 1; m >= 0; m--) {
    const monthDate = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const year = monthDate.getFullYear();
    const month = monthDate.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    // 工资入账
    const payday = new Date(year, month, 10, 10, 0, 0);
    if (payday <= now) {
      rows.push([
        fmtDate(payday),
        '工资收入',
        '某某科技有限公司',
        '工资',
        String(18500 + Math.round(rng() * 600)),
        '收入',
        '交易成功',
      ]);
    }

    // 周期性扣款
    for (const rec of RECURRING) {
      const day = Math.min(rec.dayOfMonth, daysInMonth);
      const date = new Date(year, month, day, 9, Math.floor(rng() * 50), 0);
      if (date > now) continue;
      rows.push([
        fmtDate(date),
        rec.merchant,
        rec.merchant,
        rec.item,
        rec.amount.toFixed(2),
        '支出',
        '交易成功',
      ]);
    }

    // 随机消费
    for (const one of ONE_OFF) {
      const count = Math.floor(one.perMonth + rng());
      for (let i = 0; i < count; i++) {
        const day = 1 + Math.floor(rng() * daysInMonth);
        const hour = 8 + Math.floor(rng() * 14);
        const date = new Date(year, month, day, hour, Math.floor(rng() * 60), 0);
        if (date > now) continue;

        const amount = one.min + rng() * (one.max - one.min);
        const item = one.items[Math.floor(rng() * one.items.length)] ?? '';
        rows.push([
          fmtDate(date),
          one.merchant,
          one.merchant,
          item,
          amount.toFixed(2),
          '支出',
          '交易成功',
        ]);
      }
    }
  }

  // 埋一笔疑似重复扣款：同一商户、同金额、间隔 1 天（模拟重复下单）
  const dupDay1 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 14, 30, 0);
  const dupDay2 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 10, 15, 0);
  for (const d of [dupDay1, dupDay2]) {
    rows.push([
      fmtDate(d),
      '京东',
      '京东',
      '数码配件',
      '199.00',
      '支出',
      '交易成功',
    ]);
  }

  rows.sort((a, b) => a[0]!.localeCompare(b[0]!));

  // 支付宝风格：前置说明行 + 正式表头
  const lines = [
    ['支付宝交易记录明细查询'],
    ['账号:[demo@example.com]'],
    ['起始日期:[示例数据]'],
    ['------------------------支付宝交易记录明细------------------------'],
    ['交易时间', '交易分类', '交易对方', '商品说明', '金额', '收/支', '交易状态'],
    ...rows,
  ];

  return lines.map((line) => line.map(escapeCsv).join(',')).join('\r\n');
}

function escapeCsv(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** 示例数据的标签 */
export const SAMPLE_LABEL = '示例账单（6 个月）';
