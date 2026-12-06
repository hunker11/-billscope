/**
 * 文件类型嗅探
 *
 * 不只看扩展名：账单从邮件、网盘下来，扩展名被改错或丢失都很常见
 * （银行导出的「.xls」经常其实是 CSV 甚至 HTML 表格）。
 * 这里按「魔数 → 内容特征」判断，扩展名只作为辅助。
 */

export type FileKind = 'csv' | 'xlsx' | 'xls' | 'unknown';

/** ZIP 容器头（xlsx 本质是 zip 包） */
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
/** OLE2 复合文档头（xls 的容器格式） */
const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function startsWith(bytes: Uint8Array, magic: number[]): boolean {
  if (bytes.length < magic.length) return false;
  return magic.every((b, i) => bytes[i] === b);
}

/**
 * 是否像文本文件。
 *
 * NUL 字节是最可靠的二进制信号——纯文本文件里不会出现。
 * 其次看控制字符比例，正常文本低于 5%。
 */
export function looksLikeText(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, 4096);
  if (sample.length === 0) return true;

  let control = 0;
  for (const b of sample) {
    if (b === 0) return false;
    // 允许 \t(9) \n(10) \v(11) \f(12) \r(13)，其余 < 0x20 视为控制字符
    if (b < 0x09 || (b > 0x0d && b < 0x20)) control++;
  }
  return control / sample.length < 0.05;
}

/**
 * 判断文件类型。
 *
 * @param bytes    文件前若干字节（至少 8 字节，越多越准）
 * @param fileName 文件名，仅用于区分同为 ZIP 容器的 xlsx 与 zip
 */
export function sniffFileKind(bytes: Uint8Array, fileName = ''): FileKind {
  if (bytes.length === 0) return 'unknown';

  if (startsWith(bytes, OLE2_MAGIC)) return 'xls';

  if (startsWith(bytes, ZIP_MAGIC)) {
    // zip 和 xlsx 都是 PK 开头，靠扩展名区分；
    // 扩展名不可信时按 xlsx 试读，读失败上层会报「疑似压缩包」
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.zip') || lower.endsWith('.rar') || lower.endsWith('.7z')) return 'unknown';
    return 'xlsx';
  }

  if (looksLikeText(bytes)) return 'csv';

  return 'unknown';
}

/** 类型的中文标签，用于输出 */
export const KIND_LABEL: Record<FileKind, string> = {
  csv: 'CSV',
  xlsx: 'Excel (.xlsx)',
  xls: 'Excel (.xls)',
  unknown: '未知',
};
