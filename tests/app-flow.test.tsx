// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// 表头完全无法识别，逼出「手动指定列」路径
const { UGLY_CSV } = vi.hoisted(() => ({
  UGLY_CSV: [
    'col1,col2,col3,col4',
    '2026-01-05,93.00,Netflix,高级会员',
    '2026-02-05,93.00,Netflix,高级会员',
  ].join('\n'),
}));

vi.mock('../src/lib/csv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/csv')>();
  return { ...actual, readFileAsText: async () => UGLY_CSV };
});

import App from '../src/App';

afterEach(cleanup);

describe('上传 → 列映射 → 出结果（端到端状态流）', () => {
  it('识别失败的账单会弹出列映射面板，应用后展示分析结果', async () => {
    const { container } = render(<App />);
    const input = container.querySelector('input[type="file"]');
    expect(input).toBeTruthy();

    fireEvent.change(input as HTMLInputElement, {
      target: { files: [new File(['placeholder'], 'weird.csv', { type: 'text/csv' })] },
    });

    // 1. 自动识别失败 → 面板弹出 + 错误提示
    await waitFor(() => expect(screen.getByText('手动指定列')).toBeTruthy());
    expect(screen.getByText(/没有解析出有效交易/)).toBeTruthy();

    // 2. 手动指定时间 / 金额 / 商户
    fireEvent.change(screen.getByLabelText(/交易时间/), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText(/^金额/), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/商户/), { target: { value: '2' } });

    // 3. 应用后进入分析主界面
    fireEvent.click(screen.getByText('应用并解析'));

    await waitFor(() => expect(screen.queryByText('手动指定列')).toBeNull());
    expect(screen.getByText('账单体检结论')).toBeTruthy();
    expect(screen.getByText('月度收支趋势')).toBeTruthy();
    // 解析出的商户应出现在明细里
    expect(screen.getAllByText('Netflix').length).toBeGreaterThan(0);
  });

  it('拖入 .xlsx 立即提示不支持，并给出下一步', async () => {
    const { container } = render(<App />);
    const zone = container.querySelector('[data-testid="upload-dropzone"]');
    expect(zone).toBeTruthy();

    fireEvent.drop(zone!, { dataTransfer: { files: [new File(['x'], '账单.xlsx')] } });

    await waitFor(() => expect(screen.getByText('1 个文件无法上传')).toBeTruthy());
    expect(screen.getByText(/不支持 Excel 格式/)).toBeTruthy();
    expect(screen.getByText(/另存为 → CSV UTF-8/)).toBeTruthy();
    // 没有进入解析流程
    expect(screen.queryByText('月度收支趋势')).toBeNull();
    expect(screen.queryByText('账单体检结论')).toBeNull();
  });

  it('拖入压缩包时提示先解压', async () => {
    const { container } = render(<App />);
    const zone = container.querySelector('[data-testid="upload-dropzone"]');

    fireEvent.drop(zone!, { dataTransfer: { files: [new File(['x'], '账单.zip')] } });

    await waitFor(() => expect(screen.getByText(/压缩包需先解压/)).toBeTruthy());
    expect(screen.getByText(/把里面的 CSV 拖进来/)).toBeTruthy();
  });

  it('CSV 与 xlsx 混合拖入：CSV 照常处理，xlsx 单独提示，提示可关闭', async () => {
    const { container } = render(<App />);
    const zone = container.querySelector('[data-testid="upload-dropzone"]');

    fireEvent.drop(zone!, {
      dataTransfer: {
        files: [new File(['x'], 'a.csv', { type: 'text/csv' }), new File(['y'], 'b.xlsx')],
      },
    });

    // xlsx 被拒提示
    await waitFor(() => expect(screen.getByText(/不支持 Excel 格式/)).toBeTruthy());
    // csv 仍进入解析流程（这份 mock 内容无法识别，因此弹出列映射面板）
    await waitFor(() => expect(screen.getByText('解析预览（前 5 行）')).toBeTruthy());

    // 关闭提示
    fireEvent.click(screen.getByLabelText('关闭提示'));
    expect(screen.queryByText('1 个文件无法上传')).toBeNull();
  });
});
