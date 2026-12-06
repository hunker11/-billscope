import { readdir, stat } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';

/**
 * 目录文件收集
 *
 * 从 scripts/read-bill.ts 抽出来，一是让 CLI 主体只关心「读文件」，
 * 二是这部分有边界条件（递归深度、跳过目录、文件数上限），需要能单独测试。
 */

/** 递归时跳过的目录：体量大且不可能放账单 */
const SKIP_DIRS = new Set(['.git', 'node_modules']);

/** 递归深度上限，防止异常目录结构 */
const MAX_DEPTH = 20;

/** 单次处理的文件数上限，防止误传根目录时卡死 */
export const MAX_FILES = 5000;

export interface CollectedFile {
  /** 绝对路径，用于读取 */
  path: string;
  /** 相对输入目录的展示路径，统一用 / 分隔，跨平台一致 */
  display: string;
}

export interface CollectResult {
  files: CollectedFile[];
  skipped: string[];
  /** 文件数超过上限被截断 */
  truncated: boolean;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function collectFiles(target: string, recursive: boolean): Promise<CollectResult> {
  const info = await stat(target);
  const skipped: string[] = [];
  const files: CollectedFile[] = [];
  let truncated = false;

  if (info.isFile()) {
    return { files: [{ path: target, display: basename(target) }], skipped, truncated };
  }
  if (!info.isDirectory()) {
    return { files, skipped: [`${target}（既不是文件也不是目录）`], truncated };
  }

  const toDisplay = (full: string): string => relative(target, full).split(sep).join('/');

  const walk = async (dir: string, depth: number): Promise<void> => {
    if (truncated) return;

    if (depth > MAX_DEPTH) {
      skipped.push(`${toDisplay(dir)}/（超过 ${MAX_DEPTH} 层，已跳过）`);
      return;
    }

    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      skipped.push(`${toDisplay(dir)}/（无法读取：${errorMessage(err)}）`);
      return;
    }

    for (const entry of entries) {
      if (truncated) return;
      const full = join(dir, entry.name);

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) {
          skipped.push(`${toDisplay(full)}/（已跳过）`);
        } else if (recursive) {
          await walk(full, depth + 1);
        } else {
          skipped.push(`${toDisplay(full)}/（子目录，加 --recursive 可递归）`);
        }
        continue;
      }

      // 符号链接等非普通文件直接忽略，也顺带避免了链接成环
      if (!entry.isFile()) continue;

      if (files.length >= MAX_FILES) {
        truncated = true;
        return;
      }

      files.push({ path: full, display: toDisplay(full) });
    }
  };

  await walk(target, 1);
  files.sort((a, b) => a.display.localeCompare(b.display));
  return { files, skipped, truncated };
}
