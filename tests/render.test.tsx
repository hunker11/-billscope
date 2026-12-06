// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../src/App';
import { ColumnMapper } from '../src/components/ColumnMapper';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { toParsedTable } from '../src/lib/parser';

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
