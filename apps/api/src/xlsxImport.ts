import ExcelJS from "exceljs";
import { z } from "zod";

export type ImportedRow = {
  date: Date;
  weekday?: string;
  startTime?: string;
  endTime?: string;
  sortKey: number;
  placeText?: string;
  title: string;
  transportMode?: string;
  hotelText?: string;
  note?: string;
};

const RowSchema = z.object({
  日期: z.any(),
  星期: z.any().optional(),
  时间: z.any().optional(),
  地点: z.any().optional(),
  "活动/行程": z.any(),
  交通方式: z.any().optional(),
  住宿: z.any().optional(),
  备注: z.any().optional()
});

function excelTimeToHm(value: number): { h: number; m: number } | null {
  if (!Number.isFinite(value)) return null;
  const totalMinutes = Math.round(value * 24 * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h < 0 || h > 47) return null;
  return { h: h % 24, m };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function normalizeTime(value: unknown): { start?: string; end?: string; sortKey: number } {
  if (value === null || value === undefined || value === "") {
    return { sortKey: 0 };
  }

  if (value instanceof Date) {
    const h = value.getHours();
    const m = value.getMinutes();
    return { start: `${pad2(h)}:${pad2(m)}`, sortKey: h * 60 + m };
  }

  if (typeof value === "number") {
    const hm = excelTimeToHm(value);
    if (!hm) return { sortKey: 0 };
    return { start: `${pad2(hm.h)}:${pad2(hm.m)}`, sortKey: hm.h * 60 + hm.m };
  }

  if (typeof value === "string") {
    const s = value.trim();
    const m = s.match(/^(\d{1,2}:\d{2})(?:\s*-\s*(\d{1,2}:\d{2}))?$/);
    if (m) {
      const start = m[1];
      const end = m[2];
      const [hh, mm] = start.split(":").map((x) => Number(x));
      const sortKey = (Number.isFinite(hh) ? hh : 0) * 60 + (Number.isFinite(mm) ? mm : 0);
      return { start, end, sortKey };
    }
  }

  return { sortKey: 0 };
}

function excelSerialToDate(value: number): Date | null {
  if (!Number.isFinite(value)) return null;
  // Excel serial date where 25569 is 1970-01-01.
  const utcMs = Math.round((value - 25569) * 86400 * 1000);
  const d = new Date(utcMs);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function unwrapCellValue(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value;
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "object" && "result" in value) {
    return (value as { result?: unknown }).result ?? "";
  }
  if (typeof value === "object" && "text" in value) {
    return (value as { text?: unknown }).text ?? "";
  }
  return String(value);
}

function normalizeDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  if (typeof value === "number") {
    if (value < 1) return null;
    const d = excelSerialToDate(value);
    if (d) return d;
  }
  if (typeof value === "string") {
    const s = value.trim();
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  return null;
}

function normalizeText(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const s = String(value).trim();
  return s ? s : undefined;
}

export async function parseItineraryXlsx(buffer: Buffer): Promise<ImportedRow[]> {
  const wb = new ExcelJS.Workbook();
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  await wb.xlsx.load(arrayBuffer);
  const sheet = wb.worksheets[0];
  if (!sheet) return [];

  const headerRow = sheet.getRow(1);
  const headerIndex = new Map<string, number>();
  headerRow.eachCell((cell, colNumber) => {
    const header = normalizeText(unwrapCellValue(cell.value));
    if (header) headerIndex.set(header, colNumber);
  });

  const getCellByHeader = (row: ExcelJS.Row, key: string): unknown => {
    const col = headerIndex.get(key);
    if (!col) return "";
    return unwrapCellValue(row.getCell(col).value);
  };

  const rows: ImportedRow[] = [];
  let currentDate: Date | null = null;

  for (let i = 2; i <= sheet.rowCount; i += 1) {
    const row = sheet.getRow(i);
    const raw = {
      日期: getCellByHeader(row, "日期"),
      星期: getCellByHeader(row, "星期"),
      时间: getCellByHeader(row, "时间"),
      地点: getCellByHeader(row, "地点"),
      "活动/行程": getCellByHeader(row, "活动/行程"),
      交通方式: getCellByHeader(row, "交通方式"),
      住宿: getCellByHeader(row, "住宿"),
      备注: getCellByHeader(row, "备注")
    };
    const parsed = RowSchema.safeParse(raw);
    if (!parsed.success) continue;

    const data = parsed.data;
    const title = normalizeText(data["活动/行程"]);
    if (!title) continue;
    const normalizedDate = normalizeDate(data["日期"]);
    if (normalizedDate) currentDate = normalizedDate;
    if (!currentDate) continue;

    const { start, end, sortKey } = normalizeTime(data["时间"]);

    rows.push({
      date: new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate()),
      weekday: normalizeText(data["星期"]),
      startTime: start,
      endTime: end,
      sortKey,
      placeText: normalizeText(data["地点"]),
      title,
      transportMode: normalizeText(data["交通方式"]),
      hotelText: normalizeText(data["住宿"]),
      note: normalizeText(data["备注"])
    });
  }

  return rows.sort((a, b) => a.date.getTime() - b.date.getTime() || a.sortKey - b.sortKey);
}

