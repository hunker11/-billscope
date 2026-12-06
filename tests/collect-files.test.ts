import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectFiles } from '../scripts/collect-files';

/**
 * 目录收集测试
 *
 * 用真实临时目录而不是 mock fs：递归、跳过目录、路径归一化这些行为
 * 都依赖真实的文件系统语义，mock 容易测出假通过。
 */
describe('目录收集', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'billscope-'));
    await mkdir(join(root, '2025'), { recursive: true });
    await mkdir(join(root, '2026', 'q1'), { recursive: true });
    await mkdir(join(root, 'node_modules', 'pkg'), { recursive: true });

    await writeFile(join(root, 'a.csv'), 'x');
    await writeFile(join(root, '2025', 'b.csv'), 'x');
    await writeFile(join(root, '2026', 'q1', 'c.xlsx'), 'x');
    await writeFile(join(root, 'node_modules', 'pkg', 'skip.csv'), 'x');
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('非递归只取第一层，子目录提示可加 --recursive', async () => {
    const { files, skipped } = await collectFiles(root, false);
    expect(files.map((f) => f.display)).toEqual(['a.csv']);
    expect(skipped.some((s) => s.includes('2025') && s.includes('--recursive'))).toBe(true);
  });

  it('递归读取各层级子目录', async () => {
    const { files } = await collectFiles(root, true);
    expect(files.map((f) => f.display)).toEqual(['2025/b.csv', '2026/q1/c.xlsx', 'a.csv']);
  });

  it('递归时跳过 node_modules', async () => {
    const { files, skipped } = await collectFiles(root, true);
    expect(files.some((f) => f.display.includes('node_modules'))).toBe(false);
    expect(skipped.some((s) => s.includes('node_modules'))).toBe(true);
  });

  it('单文件输入直接返回，display 为文件名', async () => {
    const { files } = await collectFiles(join(root, 'a.csv'), false);
    expect(files).toHaveLength(1);
    expect(files[0]?.display).toBe('a.csv');
  });

  it('返回的 path 是绝对路径且能定位到真实文件', async () => {
    const { files } = await collectFiles(root, true);
    const target = files.find((f) => f.display === '2026/q1/c.xlsx');
    expect(target?.path).toBe(join(root, '2026', 'q1', 'c.xlsx'));
  });

  it('展示路径统一用正斜杠，跨平台一致', async () => {
    const { files } = await collectFiles(root, true);
    expect(files.every((f) => !f.display.includes('\\'))).toBe(true);
  });

  it('不存在的路径抛出异常', async () => {
    await expect(collectFiles(join(root, '不存在'), false)).rejects.toThrow();
  });
});
