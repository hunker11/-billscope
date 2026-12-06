// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../src/App';
import { ColumnMapper } from '../src/components/ColumnMapper';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { ExportGuide, ExportGuideDialog } from '../src/components/ExportGuide';
import { TransactionTable } from '../src/components/TransactionTable';
import { toParsedTable } from '../src/lib/parser';
import type { Transaction } from '../src/lib/types';

afterEach(cleanup);

/**
 * 渲染冒烟 + 关键交互测试
 *
 * 单元测试只覆盖了 lib 层，这里补上「组件树能渲染出来」和「列映射面板能走通」，
 * 防止 JSX 结构或 props 改动导致整页白屏却没人发现。
 */
describe('渲染冒烟', () => {
  it('空状态下渲染上传页，而不是白屏', () => {
    const html = renderToString(<App />);
    expect(html).toContain('给你的账单做个体检');
    expect(html).toContain('数据不离开浏览器');
    expect(html).toContain('先用示例数据试试');
    // 导出教程入口（顶栏问号 + 首页折叠面板）
    expect(html).toContain('如何导出账单');
  });

  it('ErrorBoundary 在无异常时原样透传子节点', () => {
    const html = renderToString(
      <ErrorBoundary>
        <div>正常内容</div>
      </ErrorBoundary>,
    );
    expect(html).toContain('正常内容');
    expect(html).not.toContain('页面出了点问题');
  });
});

describe('导出教程', () => {
  it('折叠面板列出三个平台的导出步骤', () => {
    render(<ExportGuide />);
    expect(screen.getByText('不知道怎么导出账单？')).toBeTruthy();
    expect(screen.getByText('支付宝')).toBeTruthy();
    expect(screen.getByText('微信支付')).toBeTruthy();
    expect(screen.getByText('银行卡')).toBeTruthy();
    expect(screen.getByText(/压缩包有密码/)).toBeTruthy();
    expect(screen.getByText(/三个常见坑/)).toBeTruthy();
  });

  it('弹窗按开关状态显示，关闭按钮触发回调', () => {
    const onClose = vi.fn();
    const { rerender } = render(<ExportGuideDialog open={false} onClose={onClose} />);
    expect(screen.queryByRole('dialog')).toBeNull();

    rerender(<ExportGuideDialog open onClose={onClose} />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('如何导出账单')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('关闭'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('列映射面板交互', () => {
  const table = toParsedTable('col1,col2,col3,col4\n2026-01-05,93.00,Netflix,高级会员');

  it('渲染字段选择器与预览', () => {
    render(<ColumnMapper fileName="x.csv" table={table} onApply={() => {}} onCancel={() => {}} />);
    expect(screen.getByText('手动指定列')).toBeTruthy();
    expect(screen.getByText('解析预览（前 5 行）')).toBeTruthy();
    expect(screen.getAllByText(/col1/).length).toBeGreaterThan(0);
  });

  it('未指定时间与金额时禁用「应用并解析」', () => {
    render(<ColumnMapper fileName="x.csv" table={table} onApply={() => {}} onCancel={() => {}} />);
    const apply = screen.getByText('应用并解析').closest('button');
    expect(apply?.disabled).toBe(true);
    expect(screen.getByText('请先指定「交易时间」与「金额」')).toBeTruthy();
  });

  it('选择列之后可以应用，并回传映射', () => {
    const onApply = vi.fn();
    render(<ColumnMapper fileName="x.csv" table={table} onApply={onApply} onCancel={() => {}} />);

    fireEvent.change(screen.getByLabelText(/交易时间/), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText(/^金额/), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/商户/), { target: { value: '2' } });

    const apply = screen.getByText('应用并解析').closest('button');
    expect(apply?.disabled).toBe(false);

    fireEvent.click(screen.getByText('应用并解析'));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0]?.[0]).toMatchObject({ date: 0, amount: 1, merchant: 2 });
  });

  it('点关闭按钮触发取消回调', () => {
    const onCancel = vi.fn();
    render(<ColumnMapper fileName="x.csv" table={table} onApply={() => {}} onCancel={onCancel} />);
    fireEvent.click(screen.getByLabelText('关闭'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('交易明细表', () => {
  const rows: Transaction[] = [
    {
      id: 'a',
      date: '2026-01-05T00:00:00.000Z',
      amount: 100,
      direction: 'expense',
      merchant: '瑞幸咖啡',
      description: '生椰拿铁',
      category: 'food',
      source: 't',
    },
    {
      id: 'b',
      date: '2026-01-03T00:00:00.000Z',
      amount: 300,
      direction: 'expense',
      merchant: '京东',
      description: '耳机',
      category: 'shopping',
      source: 't',
    },
  ];

  const bodyRows = () => screen.getAllByRole('row').slice(1, -1);

  it('默认按日期倒序，最新在前', () => {
    render(<TransactionTable transactions={rows} />);
    expect(bodyRows()[0]?.textContent).toContain('2026-01-05');
  });

  it('点「金额」表头切换为按金额排序', () => {
    render(<TransactionTable transactions={rows} />);
    fireEvent.click(screen.getByLabelText('按金额排序'));
    expect(bodyRows()[0]?.textContent).toContain('300');
  });

  it('搜索命中的关键词会被高亮', () => {
    render(<TransactionTable transactions={rows} />);
    fireEvent.change(screen.getByPlaceholderText('搜索商户或商品说明'), {
      target: { value: '瑞幸' },
    });
    expect(document.querySelector('mark')?.textContent).toBe('瑞幸');
  });

  it('分类下拉可修改分类并回传', () => {
    const onRecategorize = vi.fn();
    render(<TransactionTable transactions={rows} onRecategorize={onRecategorize} />);
    const select = screen.getAllByLabelText(/修改 .* 的分类/)[0]!;
    fireEvent.change(select, { target: { value: 'entertainment' } });
    expect(onRecategorize).toHaveBeenCalledWith('a', 'entertainment');
  });

  it('未传 onRecategorize 时分类只读', () => {
    render(<TransactionTable transactions={rows} />);
    expect(screen.queryAllByLabelText(/修改 .* 的分类/).length).toBe(0);
  });

  it('表格底部显示本页合计', () => {
    render(<TransactionTable transactions={rows} />);
    expect(screen.getByText(/本页合计（2 笔）/)).toBeTruthy();
    // 两笔都是支出，合计 400
    expect(screen.getByText('-¥400.00')).toBeTruthy();
  });
});
