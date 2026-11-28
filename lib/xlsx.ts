import * as XLSX from "xlsx";

/**
 * CSV / Excel import + export helpers built on SheetJS.
 * Used by the bulk-import screens and the /api/export routes.
 */

export type Cell = string | number | boolean | Date | null | undefined;
export type DataRow = Record<string, Cell>;
export type Column = { key: string; label: string; width?: number };

function cellToString(value: Cell): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

function escapeCsv(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/** RFC 4180 CSV with a UTF-8 BOM so Excel opens it with correct encoding. */
export function buildCsv(columns: Column[], rows: DataRow[]): string {
  const header = columns.map((column) => escapeCsv(column.label)).join(",");
  const body = rows.map((row) =>
    columns.map((column) => escapeCsv(cellToString(row[column.key]))).join(",")
  );
  return `\uFEFF${[header, ...body].join("\r\n")}\r\n`;
}

export function buildXlsx(sheetName: string, columns: Column[], rows: DataRow[]): Buffer {
  const data = rows.map((row) => {
    const record: Record<string, string> = {};
    for (const column of columns) record[column.label] = cellToString(row[column.key]);
    return record;
  });
  const sheet = XLSX.utils.json_to_sheet(data, {
    header: columns.map((column) => column.label),
  });
  sheet["!cols"] = columns.map((column) => ({ wch: column.width ?? 20 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName.slice(0, 31));
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/** Parses a .xlsx, .xls or .csv buffer into normalised rows (header keys trimmed). */
export function parseTabular(buffer: Buffer | ArrayBuffer): DataRow[] {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true, raw: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, Cell>>(sheet, {
    defval: "",
    raw: false,
  });
  return rows
    .map((row) => {
      const normalised: DataRow = {};
      for (const [key, value] of Object.entries(row)) {
        normalised[key.trim()] = value;
      }
      return normalised;
    })
    .filter((row) => Object.values(row).some((value) => cellToString(value).trim() !== ""));
}

/** Case/space-insensitive column lookup, e.g. "Roll Number" → "rollnumber". */
export function pick(row: DataRow, ...candidates: string[]): string {
  const normalisedKeys = new Map<string, string>();
  for (const key of Object.keys(row)) {
    normalisedKeys.set(key.toLowerCase().replace(/[^a-z0-9]/g, ""), key);
  }
  for (const candidate of candidates) {
    const lookup = candidate.toLowerCase().replace(/[^a-z0-9]/g, "");
    const actual = normalisedKeys.get(lookup);
    if (actual !== undefined) return cellToString(row[actual]).trim();
  }
  return "";
}

export function parseNumber(value: string, fallback = 0): number {
  const cleaned = value.replace(/[^0-9.\-]/g, "");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseDate(value: string): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  // Excel serial dates arrive as plain numbers.
  if (/^\d{5}$/.test(trimmed)) {
    const serial = Number(trimmed);
    const epoch = new Date(Date.UTC(1899, 11, 30));
    epoch.setUTCDate(epoch.getUTCDate() + serial);
    return epoch;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export const STUDENT_IMPORT_COLUMNS: Column[] = [
  { key: "firstName", label: "First Name", width: 18 },
  { key: "lastName", label: "Last Name", width: 18 },
  { key: "gender", label: "Gender", width: 10 },
  { key: "dateOfBirth", label: "Date of Birth", width: 14 },
  { key: "className", label: "Class", width: 12 },
  { key: "section", label: "Section", width: 10 },
  { key: "rollNumber", label: "Roll Number", width: 12 },
  { key: "guardianName", label: "Guardian Name", width: 22 },
  { key: "guardianPhone", label: "Guardian Phone", width: 18 },
  { key: "guardianEmail", label: "Guardian Email", width: 24 },
  { key: "relation", label: "Relation", width: 12 },
  { key: "address", label: "Address", width: 32 },
  { key: "bloodGroup", label: "Blood Group", width: 12 },
];

export const MARKS_IMPORT_COLUMNS: Column[] = [
  { key: "rollNumber", label: "Roll Number", width: 14 },
  { key: "studentName", label: "Student Name", width: 26 },
  { key: "className", label: "Class", width: 12 },
  { key: "subject", label: "Subject", width: 20 },
  { key: "marks", label: "Marks", width: 10 },
  { key: "maxMarks", label: "Max Marks", width: 12 },
];

export const ATTENDANCE_IMPORT_COLUMNS: Column[] = [
  { key: "rollNumber", label: "Roll Number", width: 14 },
  { key: "studentName", label: "Student Name", width: 26 },
  { key: "className", label: "Class", width: 12 },
  { key: "section", label: "Section", width: 10 },
  { key: "status", label: "Status", width: 12 },
  { key: "date", label: "Date", width: 14 },
];
