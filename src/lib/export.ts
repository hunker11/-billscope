import { formatDate, formatMoney } from './analyze';
import type { Analysis } from './types';

/** 生成 Markdown 体检报告，可直接粘贴到笔记或 Issue */
export function toMarkdownReport(analysis: Analysis): string {
  const { range, health } = analysis;
  const lines: string[] = [];

  lines.push('# BillScope 账单体检报告');
  lines.push('');
  lines.push(`- 统计区间：${formatDate(range.start)} ~ ${formatDate(range.end)}（${range.days} 天）`);
  lines.push(`- 交易笔数：${analysis.transactions.length}`);
  lines.push(`- 健康评分：**${health.score} 分（${health.grade} 级）**`);
  lines.push('');

  lines.push('## 收支概览');
  lines.push('');
  lines.push('| 指标 | 金额 |');
  lines.push('| --- | --- |');
  lines.push(`| 总收入 | ${formatMoney(analysis.totalIncome)} |`);
  lines.push(`| 总支出 | ${formatMoney(analysis.totalExpense)} |`);
  lines.push(`| 净结余 | ${formatMoney(analysis.net)} |`);
  lines.push(`| 月均支出 | ${formatMoney(analysis.avgMonthlyExpense)} |`);
  lines.push(`| 订阅月成本 | ${formatMoney(analysis.subscriptionMonthlyCost)} |`);
  lines.push('');

  lines.push('## 体检结论');
  lines.push('');
  const icon: Record<string, string> = { good: '✅', info: 'ℹ️', warn: '⚠️', risk: '🚨' };
  for (const f of health.findings) {
    lines.push(`- ${icon[f.level] ?? '•'} **${f.title}** —— ${f.detail}`);
  }
  lines.push('');

  if (analysis.subscriptions.length > 0) {
    lines.push('## 订阅清单');
    lines.push('');
    lines.push('| 商户 | 周期 | 单笔 | 笔数 | 年化成本 | 状态 |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const s of analysis.subscriptions) {
      lines.push(
        `| ${s.merchant} | ${cycleLabel(s.cycle)} | ${formatMoney(s.typicalAmount)} | ${s.count} | ${formatMoney(s.annualizedCost)} | ${s.active ? '活跃' : '已停'} |`,
      );
    }
    lines.push('');
  }

  if (analysis.categories.length > 0) {
    lines.push('## 支出分类');
    lines.push('');
    lines.push('| 分类 | 金额 | 占比 | 笔数 |');
    lines.push('| --- | --- | --- | --- |');
    for (const c of analysis.categories) {
      lines.push(`| ${c.label} | ${formatMoney(c.amount)} | ${(c.share * 100).toFixed(1)}% | ${c.count} |`);
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('');
  lines.push('*由 [BillScope](https://github.com/hunker11/-billscope) 本地生成，数据未上传任何服务器。*');

  return lines.join('\n');
}

/** 导出交易明细为 CSV（Excel 兼容，带 BOM） */
export function toCsvExport(analysis: Analysis): string {
  const headers = ['日期', '商户', '说明', '分类', '方向', '金额', '来源'];
  const rows = analysis.transactions.map((t) => [
    formatDate(t.date),
    t.merchant,
    t.description,
    t.category,
    t.direction === 'income' ? '收入' : '支出',
    t.amount.toFixed(2),
    t.source,
  ]);

  const escape = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const body = [headers, ...rows].map((r) => r.map(escape).join(',')).join('\r\n');

  // BOM 让 Excel 正确识别 UTF-8
  return '\ufeff' + body;
}

/** 触发浏览器下载 */
export function download(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function cycleLabel(cycle: string): string {
  const map: Record<string, string> = {
    weekly: '每周',
    monthly: '每月',
    quarterly: '每季',
    yearly: '每年',
    irregular: '不规律',
  };
  return map[cycle] ?? cycle;
}
