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
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];

    if (inQuotes) {
      if (ch === '"') {
        // 双引号转义
        if (normalized[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  // 收尾：最后一行没有换行符的情况
  if (field.length > 0 || row.length > 0) {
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
