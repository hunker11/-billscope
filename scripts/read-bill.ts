#!/usr/bin/env node
/**
 * 账单文件读取器（CLI）
 *
 * 自动识别 CSV / Excel(.xls/.xlsx)，统一输出二维字符串数组。
 * 解码与 CSV 解析直接复用 src/lib/csv.ts，保证和网页端行为一致。
 *
 * 用法：
 *   npx tsx scripts/read-bill.ts <文件或目录> [--json] [--preview N] [--recursive]
 *
 * 示例：
 *   npx tsx scripts/read-bill.ts samples/
 *   npx tsx scripts/read-bill.ts ./exports --recursive
 *   npx tsx scripts/read-bill.ts 账单.xlsx --json
 *   npx tsx scripts/read-bill.ts ./exports --preview 5
 */

import { readFile, stat } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import * as XLSX from 'xlsx';
import { decodeBuffer, parseCsv } from '../src/lib/csv';
import { KIND_LABEL, sniffFileKind, type FileKind } from '../src/lib/fileKind';
import { MAX_FILES, collectFiles, type CollectedFile } from './collect-files';

/** 单文件上限：防止误传超大文件把内存吃满 */
const MAX_BYTES = 50 * 1024 * 1024;

interface ReadResult {
  path: string;
  /** 相对输入目录的展示路径 */
  display: string;
  kind: FileKind;
  rows: string[][];
  warnings: string[];
  error?: string;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** 把一个文件读成统一的二维数组 */
async function readOne(file: CollectedFile): Promise<ReadResult> {
  const { path, display } = file;
  const warnings: string[] = [];

  const fail = (error: string, kind: FileKind = 'unknown'): ReadResult => ({
    path,
    display,
    kind,
    rows: [],
    warnings,
    error,
  });

  let info;
  try {
    info = await stat(path);
  } catch (err) {
    return fail(`无法访问：${errorMessage(err)}`);
  }

  if (info.size === 0) return fail('文件为空（0 字节）');
  if (info.size > MAX_BYTES) {
    return fail(`文件 ${(info.size / 1024 / 1024).toFixed(1)}MB，超过 ${MAX_BYTES / 1024 / 1024}MB 上限`);
  }

  let buffer: Buffer;
  try {
    buffer = await readFile(path);
  } catch (err) {
    return fail(`读取失败：${errorMessage(err)}`);
  }

  const bytes = new Uint8Array(buffer);
  const kind = sniffFileKind(bytes, display);
  const ext = extname(display).toLowerCase();

  if (kind === 'unknown') {
    if (ext === '.zip' || ext === '.rar' || ext === '.7z') {
      return fail('这是压缩包，请先解压再处理里面的文件');
    }
    return fail('不是 CSV 或 Excel 文件');
  }

  // 扩展名和实际内容不一致时提醒一句，避免用户以为读错了
  if (kind === 'csv' && (ext === '.xls' || ext === '.xlsx')) {
    warnings.push(`扩展名是 ${ext}，但内容其实是文本，已按 CSV 处理`);
  }
  if (kind !== 'csv' && ext === '.csv') {
    warnings.push(`扩展名是 .csv，但内容是 ${KIND_LABEL[kind]}，已按实际格式处理`);
  }

  if (kind === 'csv') {
    const text = decodeBuffer(bytes.buffer as ArrayBuffer);
    const rows = parseCsv(text);
    if (rows.length === 0) warnings.push('没有解析出任何数据行');
    return { path, display, kind, rows, warnings };
  }

  // Excel：xls 与 xlsx 都交给 SheetJS，它内部按魔数分流
  try {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    if (workbook.SheetNames.length === 0) throw new Error('工作簿里没有工作表');

    const firstSheet = workbook.SheetNames[0]!;
    if (workbook.SheetNames.length > 1) {
      warnings.push(`共 ${workbook.SheetNames.length} 个工作表，只读取了「${firstSheet}」`);
    }

    const sheet = workbook.Sheets[firstSheet];
    if (!sheet) throw new Error(`工作表「${firstSheet}」为空`);

    // raw:false 让日期和数字按单元格格式转成字符串，与 CSV 路径保持同一种输出
    const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: false,
      blankrows: false,
    });
    const rows = raw.map((row) => row.map((cell) => (cell == null ? '' : String(cell))));

    if (rows.length === 0) warnings.push('工作表里没有数据');
    return { path, display, kind, rows, warnings };
  } catch (err) {
    return fail(`Excel 解析失败：${errorMessage(err)}（文件可能已损坏或不是真正的 Excel）`, kind);
  }
}

function printPreview(rows: string[][], limit: number): void {
  for (const row of rows.slice(0, limit)) {
    const cells = row.slice(0, 6).map((cell) => (cell.length > 18 ? `${cell.slice(0, 18)}…` : cell));
    console.log(`    ${cells.join(' | ')}`);
  }
  if (rows.length > limit) console.log(`    … 还有 ${rows.length - limit} 行`);
}

function printSummary(results: ReadResult[], skipped: string[], preview: number): void {
  for (const result of results) {
    if (result.error) {
      console.log(`✗ ${result.display}`);
      console.log(`    ${result.error}`);
      continue;
    }

    const cols = result.rows.reduce((max, row) => Math.max(max, row.length), 0);
    console.log(`✓ ${result.display}  [${KIND_LABEL[result.kind]}]  ${result.rows.length} 行 × ${cols} 列`);
    for (const warning of result.warnings) console.log(`    · ${warning}`);
    if (preview > 0) printPreview(result.rows, preview);
  }

  for (const item of skipped) console.log(`- 跳过 ${item}`);

  const ok = results.filter((r) => !r.error).length;
  const failed = results.length - ok;
  console.log('');
  console.log(
    `汇总：${results.length} 个文件，成功 ${ok}，失败 ${failed}${skipped.length > 0 ? `，跳过 ${skipped.length} 项` : ''}`,
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const jsonMode = args.includes('--json');
  const recursive = args.includes('--recursive');

  const previewIndex = args.indexOf('--preview');
  const previewArg = previewIndex >= 0 ? Number(args[previewIndex + 1]) : NaN;
  const preview = Number.isFinite(previewArg) && previewArg >= 0 ? previewArg : 3;

  const targets = args.filter(
    (arg, i) => !arg.startsWith('--') && !(previewIndex >= 0 && i === previewIndex + 1),
  );

  if (targets.length === 0) {
    console.error('用法：npx tsx scripts/read-bill.ts <文件或目录> [--json] [--preview N] [--recursive]');
    process.exitCode = 2;
    return;
  }

  const collected: CollectedFile[] = [];
  const skipped: string[] = [];

  for (const target of targets) {
    const absolute = resolve(target);
    try {
      const found = await collectFiles(absolute, recursive);
      collected.push(...found.files);
      skipped.push(...found.skipped);
      if (found.truncated) {
        skipped.push(`文件数超过 ${MAX_FILES} 个上限，只处理了前 ${MAX_FILES} 个`);
      }
      if (found.files.length === 0 && found.skipped.length === 0) {
        console.error(`✗ ${target} 目录里没有文件`);
        process.exitCode = 1;
      }
    } catch (err) {
      console.error(`✗ 无法访问 ${target}：${errorMessage(err)}`);
      process.exitCode = 1;
    }
  }

  const results: ReadResult[] = [];
  for (const file of collected) {
    results.push(await readOne(file));
  }

  if (jsonMode) {
    const payload = results.map((r) => ({
      file: r.path,
      display: r.display,
      kind: r.kind,
      rowCount: r.rows.length,
      rows: r.rows,
      warnings: r.warnings,
      error: r.error ?? null,
    }));
    console.log(JSON.stringify(payload, null, 2));
  } else {
    printSummary(results, skipped, preview);
  }

  if (results.some((r) => r.error)) process.exitCode = 1;
}

void main();
