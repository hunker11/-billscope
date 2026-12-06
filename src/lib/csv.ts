/**
 * CSV 解析器
 *
 * 支付宝/微信导出的账单有两个坑：
 * 1. 编码是 GBK 而不是 UTF-8
 * 2. 正式表头前面有若干行说明文字
 *
 * 这里都做了处理。
 */

/** 读取文件并自动判断编码，返回文本 */
export async function readFileAsText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  return decodeBuffer(buffer);
}

/**
 * 明确不支持的扩展名。
 *
 * 先按扩展名排除，再按 MIME 放行：
 * 有些系统给 .csv 的 MIME 是 text/plain，反过来也有 .xlsx 报 text/plain 的情况，
 * 所以不能只信 MIME。
 */
const UNSUPPORTED_EXT = [
  '.xlsx',
  '.xls',
  '.xlsm',
  '.pdf',
  '.zip',
  '.rar',
  '.7z',
  '.doc',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
];

/** 是否为可解析的账单文件（只认 CSV） */
export function isCsvFile(file: File): boolean {
  const name = file.name.toLowerCase();
  if (UNSUPPORTED_EXT.some((ext) => name.endsWith(ext))) return false;
  if (name.endsWith('.csv')) return true;
  // 少数环境导出时没有扩展名，只能靠 MIME 判断
  return file.type === 'text/csv' || file.type === 'application/csv' || file.type === 'text/plain';
}

/** 把拖入/选中的文件分成「可解析」与「被拒绝」两组 */
export function splitBySupport(files: File[]): { accepted: File[]; rejected: File[] } {
  const accepted: File[] = [];
  const rejected: File[] = [];
  for (const file of files) {
    if (isCsvFile(file)) accepted.push(file);
    else rejected.push(file);
  }
  return { accepted, rejected };
}

/** 给被拒绝的文件一个具体原因，而不是笼统的「格式不对」 */
export function rejectReason(file: File): string {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.xlsm')) {
    return '不支持 Excel 格式';
  }
  if (name.endsWith('.zip') || name.endsWith('.rar') || name.endsWith('.7z')) {
    return '压缩包需先解压，取里面的 CSV';
  }
  if (name.endsWith('.pdf')) return '不支持 PDF 格式';
  if (/\.(png|jpe?g|gif|webp)$/.test(name)) return '不支持图片格式';
  return '不是 CSV 文件';
}

/** 根据 BOM 与非法 UTF-8 序列判断编码 */
export function decodeBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);

  // UTF-8 BOM
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  // UTF-16 LE / BE BOM
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }

  // 无 BOM：先按 UTF-8 严格解码，失败则回退 GBK
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('gbk').decode(bytes);
    } catch {
      // 极少数环境不支持 gbk，退回非严格 UTF-8
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

/**
 * 解析 CSV 文本为二维数组。
 * 支持：引号包裹、转义双引号、CRLF/LF、字段内换行。
 *
 * 用「切片 + 段起点」代替逐字符 `field += ch`：
 * 大文件（10MB+）下能省掉几十万次字符串拼接。
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  const s = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const len = s.length;

  let row: string[] = [];
  let field = '';
  let segStart = 0;
  let inQuotes = false;
  let i = 0;

  while (i < len) {
    const ch = s[i];

    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          // 转义双引号：把本段追加进字段，跳过两个字符
          field += s.slice(segStart, i) + '"';
          i += 2;
          segStart = i;
        } else {
          field += s.slice(segStart, i);
          inQuotes = false;
          i++;
          segStart = i;
        }
      } else {
        i++;
      }
      continue;
    }

    if (ch === '"') {
      field += s.slice(segStart, i);
      inQuotes = true;
      i++;
      segStart = i;
    } else if (ch === ',') {
      field += s.slice(segStart, i);
      row.push(field);
      field = '';
      i++;
      segStart = i;
    } else if (ch === '\n') {
      field += s.slice(segStart, i);
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
      segStart = i;
    } else {
      i++;
    }
  }

  // 收尾：最后一行没有换行符的情况
  if (segStart < len || field.length > 0 || row.length > 0) {
    field += s.slice(segStart, len);
    row.push(field);
    rows.push(row);
  }

  // 去掉全空行
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

/** 清理单元格：去空白、去不可见字符 */
export function cleanCell(value: string | undefined): string {
  if (!value) return '';
  return value
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 在解析结果中定位表头行。
 * 策略：找到第一行「非空单元格数量足够且大部分不重复」的记录。
 */
export function findHeaderRow(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const row = rows[i]!;
    const filled = row.map(cleanCell).filter((c) => c !== '');
    if (filled.length < 3) continue;

    // 表头一般不会以纯数字开头
    const numericCount = filled.filter((c) => /^-?[\d.,]+$/.test(c)).length;
    if (numericCount > filled.length / 2) continue;

    // 单元格不应大量重复
    const unique = new Set(filled);
    if (unique.size < filled.length * 0.7) continue;

    return i;
  }
  return 0;
}
