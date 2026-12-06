import type { CategoryId, CategoryMeta } from './types';

/** 分类元数据：颜色同时给 Tailwind 类和 SVG 图表用 */
export const CATEGORIES: Record<CategoryId, CategoryMeta> = {
  food: { id: 'food', label: '餐饮美食', color: 'bg-orange-500', hex: '#f97316' },
  transport: { id: 'transport', label: '交通出行', color: 'bg-sky-500', hex: '#0ea5e9' },
  housing: { id: 'housing', label: '居住房租', color: 'bg-indigo-500', hex: '#6366f1' },
  shopping: { id: 'shopping', label: '购物消费', color: 'bg-pink-500', hex: '#ec4899' },
  subscription: { id: 'subscription', label: '订阅会员', color: 'bg-violet-500', hex: '#8b5cf6' },
  entertainment: { id: 'entertainment', label: '休闲娱乐', color: 'bg-amber-500', hex: '#f59e0b' },
  medical: { id: 'medical', label: '医疗健康', color: 'bg-rose-500', hex: '#f43f5e' },
  education: { id: 'education', label: '学习教育', color: 'bg-teal-500', hex: '#14b8a6' },
  transfer: { id: 'transfer', label: '转账还款', color: 'bg-slate-400', hex: '#94a3b8' },
  income: { id: 'income', label: '收入', color: 'bg-emerald-500', hex: '#10b981' },
  other: { id: 'other', label: '其他', color: 'bg-stone-400', hex: '#a8a29e' },
};

/**
 * 分类规则：关键词 → 分类。
 * 顺序即优先级，先命中先返回，所以把更具体的规则放前面。
 */
const RULES: { category: CategoryId; keywords: RegExp }[] = [
  {
    category: 'subscription',
    keywords:
      /订阅|会员|会员费|月卡|年卡|连续包月|自动续费|自动扣款|云服务|云存储|\bAI\b|ChatGPT|OpenAI|Claude|Midjourney|GitHub|Copilot|Netflix|Spotify|YouTube|Disney|爱奇艺|腾讯视频|优酷|芒果TV|网易云音乐|QQ音乐|百度网盘|阿里云盘|夸克|网易邮箱|Office|Adobe|Figma|Notion|Dropbox|iCloud|OneDrive|Apple\s*Music|App\s*Store|应用商店|数字订阅/i,
  },
  {
    category: 'housing',
    keywords:
      /房租|租金|物业|水费|电费|燃气|煤气|供暖|取暖|宽带|垃圾清运|维修基金|自如|相寓|蛋壳|住房|公寓|小区|电信|移动|联通|话费|流量包|套餐|电话费/i,
  },
  {
    category: 'food',
    keywords:
      /餐饮|美食|外卖|美团|饿了么|麦当劳|肯德基|星巴克|瑞幸|咖啡|奶茶|喜茶|霸王茶姬|海底捞|火锅|烧烤|拉面|面馆|餐厅|饭店|食堂|超市|生鲜|菜市场|盒马|叮咚买菜|每日优鲜|水果|面包|烘焙|蛋糕|零食|饮料|食品|小吃|快餐|必胜客|汉堡|披萨|寿司|烤肉|酒馆|酒吧/i,
  },
  {
    category: 'transport',
    keywords:
      /交通|出行|打车|滴滴|高德|曹操|网约车|出租车|地铁|公交|一卡通|乘车|火车|高铁|12306|机票|航班|航空|加油|中石化|中石油|充电桩|停车|高速|ETC|过路费|共享单车|哈啰|美团单车|青桔|摩拜|保养|洗车|车险|加油卡/i,
  },
  {
    category: 'medical',
    keywords: /医院|药房|药店|买药|药品|体检|挂号|门诊|牙科|口腔|眼科|诊所|医疗|医保|健康|疫苗|中医|理疗|按摩|宠物医院/i,
  },
  {
    category: 'education',
    keywords: /教育|培训|课程|网课|学习|学费|书|图书|书店|当当|京东图书|考试|报名费|证书|英语|雅思|托福|编程课|知识付费|得到|知乎|训练营|学校|大学|学院/i,
  },
  {
    category: 'entertainment',
    keywords:
      /娱乐|电影|影院|猫眼|淘票票|演出|演唱会|话剧|展览|博物馆|景区|门票|旅游|酒店|民宿|度假|健身|游泳|球馆|羽毛球|网球|KTV|游戏|Steam|腾讯游戏|网易游戏|米哈游|任天堂|PlayStation|Xbox|桌游|剧本杀|密室|乐园|酒吧|俱乐部|按摩|足疗|SPA/i,
  },
  {
    category: 'shopping',
    keywords:
      /购物|商场|百货|淘宝|天猫|京东|拼多多|抖音电商|快手|唯品会|苏宁|得物|闲鱼|优衣库|ZARA|H&M|NIKE|阿迪达斯|安踏|李宁|服饰|女装|男装|鞋|包|数码|手机|电脑|耳机|家电|家具|宜家|无印良品|名创优品|屈臣氏|化妆品|护肤|口红|珠宝|黄金|母婴|玩具|日用|百货|便利店|罗森|全家|7-?11|屈臣氏/i,
  },
  {
    category: 'transfer',
    keywords: /转账|还款|信用卡|花呗|借呗|白条|贷款|房贷|车贷|分期|理财|基金|股票|证券|保险|保费|存入|提现|零钱|红包|亲属卡|AA|收款码|零钱通|余额宝/i,
  },
];

/** 根据文本判定分类 */
export function classify(text: string): CategoryId {
  const normalized = text.trim();
  if (!normalized) return 'other';

  for (const rule of RULES) {
    if (rule.keywords.test(normalized)) return rule.category;
  }
  return 'other';
}

/** 获取分类元数据，未知分类回退 other */
export function getCategory(id: CategoryId): CategoryMeta {
  return CATEGORIES[id] ?? CATEGORIES.other;
}

/** 支出分类的展示顺序 */
export const EXPENSE_CATEGORY_ORDER: CategoryId[] = [
  'food',
  'housing',
  'transport',
  'shopping',
  'subscription',
  'entertainment',
  'medical',
  'education',
  'transfer',
  'other',
];
