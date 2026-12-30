import * as XLSX from "xlsx";
import type { ProductMasterEntry } from "./types";

export const PRODUCT_SAMPLE_FILENAME = "INVENTORY_SAMPLE_PRODUCTS.xlsx";

export const KNOWN_ITEM_TYPES = [
  "bolt",
  "nut",
  "bolt- nut",
  "spring washer",
  "plate washer",
  "bolt- nut spring washer",
  "bolt- nut plate washer",
  "bolt - nut one spring washer - one plate washer",
  "bolt - nut one spring washer 2 plate washer",
] as const;

export const KNOWN_HSN_CODES = [
  { code: "7318", label: "Screws / Bolts / Nuts / Washers" },
  { code: "7204", label: "Ferrous Waste / Scrap" },
  { code: "7314", label: "Cloth / Grill / Netting" },
  { code: "7315", label: "Chain / Parts" },
] as const;

export const SKU_HEADER_ALIASES = [
  "SKU/SIZE",
  "SKU / SIZE",
  "Product SKU / Size",
  "SKU / Product Code",
  "SKU",
  "Size",
];

export const DESCRIPTION_HEADER_ALIASES = [
  "Description",
  "Product Description",
  "Product Name",
  "Name",
];

export const ITEM_TYPE_HEADER_ALIASES = [
  "Item Type",
  "ItemType",
  "Product Type",
  "Type",
  "Category",
  "item_type",
];

export const HSN_HEADER_ALIASES = [
  "HSN / SAC Code",
  "HSN/SAC Code",
  "HSN/SAC",
  "HSN Code",
  "HSN",
  "SAC",
];

export const STATUS_HEADER_ALIASES = ["Status", "Active"];

const SPREADSHEET_ERROR_RE = /^#(N\/A|REF!|DIV\/0!|VALUE!|NAME\?|NUM!|NULL!|ERROR!)$/i;

const KNOWN_ITEM_TYPE_KEYS = new Set(KNOWN_ITEM_TYPES.map((t) => normalizeItemTypeKey(t)));

export type ProductImportAction = "CREATE" | "UPDATE" | "UNCHANGED" | "ERROR";

export interface ParsedProductRow {
  rowNumber: number;
  raw: Record<string, unknown>;
  action: ProductImportAction;
  isValid: boolean;
  existingProductId?: string;
  rawSku: string;
  sku: string;
  description: string;
  itemType: string;
  rawHsn: string;
  hsn?: string;
  hsnProvided: boolean;
  rawStatus: string;
  active: boolean;
  statusProvided: boolean;
  errors: string[];
  warnings: string[];
  error?: string;
}

export interface RawProductImportRow {
  rowNumber: number;
  raw: Record<string, unknown>;
}

export interface ProductSheetParseResult {
  sheetName: string;
  rows: ParsedProductRow[];
  rawRows: RawProductImportRow[];
  missingColumns: string[];
  fileWarnings: string[];
  fileError?: string;
}

export function normalizeSku(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-");
}

export function normalizeText(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

export function normalizeItemTypeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, " ");
}

function isSpreadsheetError(val: string): boolean {
  return SPREADSHEET_ERROR_RE.test(val.trim());
}

function normalizeHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function hasHeader(headers: string[], aliases: string[]): boolean {
  const normalizedHeaders = new Set(headers.map(normalizeHeader));
  return aliases.some((alias) => normalizedHeaders.has(normalizeHeader(alias)));
}

function getField(row: Record<string, unknown>, aliases: string[]): unknown {
  for (const alias of aliases) {
    if (Object.prototype.hasOwnProperty.call(row, alias)) {
      const v = row[alias];
      if (v !== undefined && v !== null && String(v).trim() !== "") return v;
    }
  }
  const normalizedAliases = new Set(aliases.map(normalizeHeader));
  for (const key of Object.keys(row)) {
    if (normalizedAliases.has(normalizeHeader(key))) {
      const v = row[key];
      if (v !== undefined && v !== null && String(v).trim() !== "") return v;
    }
  }
  return "";
}

export function parseStatus(
  raw: unknown,
): { ok: true; active: boolean; provided: boolean } | { ok: false; error: string } {
  const str = String(raw ?? "").trim();
  if (!str) return { ok: true, active: true, provided: false };
  const lower = str.toLowerCase();
  if (lower === "active" || lower === "true" || lower === "yes" || lower === "1") {
    return { ok: true, active: true, provided: true };
  }
  if (
    lower === "inactive" ||
    lower === "archived" ||
    lower === "false" ||
    lower === "no" ||
    lower === "0"
  ) {
    return { ok: true, active: false, provided: true };
  }
  return {
    ok: false,
    error: `Invalid Status "${str}" (use Active or Inactive)`,
  };
}

function isBlankRow(row: Record<string, unknown>): boolean {
  return Object.values(row).every((v) => v === undefined || v === null || String(v).trim() === "");
}

/**
 * Validates and normalizes parsed Excel/CSV product rows against both
 * intra-file rules and existing product master records.
 */
export function parseProductImportRows(
  rawRows: Record<string, unknown>[],
  existingProducts: ProductMasterEntry[],
  rowNumbers?: number[],
): ParsedProductRow[] {
  // Index existing products by normalized SKU and lowercased description
  const existingBySku = new Map<string, ProductMasterEntry[]>();
  const existingByDesc = new Map<string, ProductMasterEntry[]>();

  for (const prod of existingProducts) {
    const skuKey = normalizeSku(prod.sku);
    if (skuKey) {
      const list = existingBySku.get(skuKey) ?? [];
      list.push(prod);
      existingBySku.set(skuKey, list);
    }
    const descKey = normalizeText(prod.description).toLowerCase();
    if (descKey) {
      const list = existingByDesc.get(descKey) ?? [];
      list.push(prod);
      existingByDesc.set(descKey, list);
    }
  }

  // Track first occurrence within the uploaded file
  const seenSkuInFile = new Map<string, number>();
  const seenDescInFile = new Map<string, { rowNumber: number; sku: string }>();

  const parsed: ParsedProductRow[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const raw = rawRows[i];
    if (isBlankRow(raw)) continue;

    const rowNumber = rowNumbers?.[i] ?? i + 2; // row 1 is header by default
    const errors: string[] = [];
    const warnings: string[] = [];

    // --- SKU/SIZE ---
    const rawSkuVal = String(getField(raw, SKU_HEADER_ALIASES) ?? "");
    const rawSku = rawSkuVal.trim();
    const sku = normalizeSku(rawSkuVal);

    if (!rawSku) {
      errors.push("Missing SKU/SIZE");
    } else if (isSpreadsheetError(rawSku)) {
      errors.push(`Invalid spreadsheet error in SKU/SIZE ("${rawSku}")`);
    } else {
      if (rawSku !== sku) {
        warnings.push(`SKU/SIZE normalized from "${rawSku}" to "${sku}"`);
      }
      const prevRow = seenSkuInFile.get(sku);
      if (prevRow !== undefined) {
        errors.push(`Duplicate SKU/SIZE "${sku}" (also appears in row ${prevRow})`);
      } else {
        seenSkuInFile.set(sku, rowNumber);
      }
    }

    // --- Description ---
    const rawDesc = String(getField(raw, DESCRIPTION_HEADER_ALIASES) ?? "").trim();
    const description = normalizeText(rawDesc);

    if (!description) {
      errors.push("Missing Description");
    } else if (isSpreadsheetError(rawDesc)) {
      errors.push(`Invalid spreadsheet error in Description ("${rawDesc}")`);
    } else {
      const descKey = description.toLowerCase();
      const prevDesc = seenDescInFile.get(descKey);
      if (prevDesc) {
        warnings.push(
          `Duplicate Description "${description}" (also used in row ${prevDesc.rowNumber} for SKU/SIZE "${prevDesc.sku || "—"}")`,
        );
      } else {
        seenDescInFile.set(descKey, { rowNumber, sku });
      }
    }

    // --- Item Type ---
    const rawItemType = String(getField(raw, ITEM_TYPE_HEADER_ALIASES) ?? "").trim();
    const itemType = normalizeText(rawItemType);

    if (!itemType) {
      errors.push("Missing Item Type");
    } else if (isSpreadsheetError(rawItemType)) {
      errors.push(`Invalid spreadsheet error in Item Type ("${rawItemType}")`);
    } else if (!KNOWN_ITEM_TYPE_KEYS.has(normalizeItemTypeKey(itemType))) {
      warnings.push(`Custom Item Type "${itemType}" (not in standard list)`);
    }

    // --- HSN / SAC Code (optional) ---
    const rawHsn = String(getField(raw, HSN_HEADER_ALIASES) ?? "").trim();
    const hsnProvided = rawHsn !== "";
    let hsn: string | undefined;

    if (hsnProvided) {
      if (isSpreadsheetError(rawHsn)) {
        errors.push(`Invalid spreadsheet error in HSN ("${rawHsn}")`);
      } else if (!/^\d+$/.test(rawHsn)) {
        errors.push(`Invalid HSN "${rawHsn}" (digits only, e.g. 7318)`);
      } else {
        hsn = rawHsn;
        if (hsn.length !== 4 && hsn.length !== 6 && hsn.length !== 8) {
          warnings.push(
            `HSN "${hsn}" has ${hsn.length} digits (standard GST HSN/SAC is 4, 6, or 8 digits)`,
          );
        }
      }
    }

    // --- Status (optional) ---
    const rawStatus = String(getField(raw, STATUS_HEADER_ALIASES) ?? "").trim();
    const statusParsed = parseStatus(rawStatus);
    let active = true;
    let statusProvided = false;
    if (!statusParsed.ok) {
      errors.push(statusParsed.error);
    } else {
      active = statusParsed.active;
      statusProvided = statusParsed.provided;
    }

    // --- Cross-check against existing catalogue ---
    let existingProductId: string | undefined;
    let action: ProductImportAction = "CREATE";

    if (sku && !isSpreadsheetError(rawSku)) {
      const skuMatches = existingBySku.get(sku) ?? [];
      if (skuMatches.length > 1) {
        errors.push(
          `Multiple existing products match SKU/SIZE "${sku}" — resolve duplicates before importing`,
        );
      } else if (skuMatches.length === 1) {
        const existing = skuMatches[0];
        existingProductId = existing.id;

        const effectiveHsn = hsnProvided ? hsn : existing.hsn;
        const effectiveActive = statusProvided ? active : (existing.active ?? true);

        const unchanged =
          (existing.sku ?? "") === sku &&
          normalizeText(existing.description) === description &&
          normalizeText(existing.itemType ?? "") === itemType &&
          (existing.hsn ?? "").trim() === (effectiveHsn ?? "").trim() &&
          (existing.active ?? true) === effectiveActive &&
          (existing.barcodeValue ?? "") === sku &&
          (existing.qrValue ?? "") === sku;

        action = unchanged ? "UNCHANGED" : "UPDATE";

        if (existing.active === false && effectiveActive) {
          warnings.push(
            "Re-activating an archived product (existing stock batches stay unchanged)",
          );
        } else if (existing.active === false && !statusProvided) {
          warnings.push("Existing product is archived (will remain Inactive)");
        } else if (existing.active !== false && statusProvided && !effectiveActive) {
          warnings.push("Will archive an active product (existing stock batches stay unchanged)");
        }
        if (
          description &&
          normalizeText(existing.description).toLowerCase() !== description.toLowerCase()
        ) {
          warnings.push(
            `Description will change from "${existing.description}" to "${description}"`,
          );
        }
        if (
          itemType &&
          existing.itemType &&
          normalizeItemTypeKey(existing.itemType) !== normalizeItemTypeKey(itemType)
        ) {
          warnings.push(`Item Type will change from "${existing.itemType}" to "${itemType}"`);
        }
        if (
          hsnProvided &&
          hsn &&
          (existing.hsn ?? "").trim() &&
          (existing.hsn ?? "").trim() !== hsn
        ) {
          warnings.push(`HSN will change from "${existing.hsn}" to "${hsn}"`);
        }
      }
    }

    // Warn when description collides with a different existing product
    if (description && !isSpreadsheetError(rawDesc)) {
      const descMatches = existingByDesc.get(description.toLowerCase()) ?? [];
      const conflicting = descMatches.find((p) => p.id !== existingProductId);
      if (conflicting) {
        warnings.push(
          `Description "${description}" already exists under SKU/SIZE "${conflicting.sku || "—"}"`,
        );
      }
    }

    const isValid = errors.length === 0;
    if (!isValid) {
      action = "ERROR";
    }

    parsed.push({
      rowNumber,
      raw,
      action,
      isValid,
      existingProductId,
      rawSku,
      sku,
      description,
      itemType,
      rawHsn,
      hsn,
      hsnProvided,
      rawStatus,
      active,
      statusProvided,
      errors,
      warnings,
      error: errors.length > 0 ? errors.join("; ") : undefined,
    });
  }

  return parsed;
}

function isBinarySpreadsheet(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 4) return false;
  // ZIP signature (XLSX/XLSM/ODS)
  if (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  ) {
    return true;
  }
  // OLE2 Compound File signature (legacy XLS)
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    return true;
  }
  return false;
}

function readWorkbookFromBuffer(buffer: ArrayBuffer, fileName?: string): XLSX.WorkBook {
  const looksCsv = (fileName ?? "").toLowerCase().endsWith(".csv") || !isBinarySpreadsheet(buffer);
  if (looksCsv) {
    const bytes = new Uint8Array(buffer);
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1252").decode(bytes);
    }
    // Strip UTF-8 BOM if present, and keep raw: true so SKUs like "1/2" or "12-20"
    // are not auto-converted into Excel dates.
    return XLSX.read(text.replace(/^\uFEFF/, ""), { type: "string", raw: true });
  }
  return XLSX.read(buffer, { type: "array", raw: true, codepage: 65001 });
}

function formatWorksheetCell(cell: XLSX.CellObject | undefined): string {
  if (!cell) return "";
  // Preserve real Excel formula error cells (sheet_to_json silently turns them into "")
  if (cell.t === "e") {
    return cell.w?.trim() || "#ERROR!";
  }
  if (cell.t === "b") {
    return cell.v ? "TRUE" : "FALSE";
  }
  if (cell.t === "s") {
    return String(cell.v ?? "");
  }
  if (cell.t === "n") {
    if (typeof cell.v === "number" && Number.isInteger(cell.v) && cell.v >= 0) {
      const formatted = (cell.w ?? "").trim();
      const rawStr = String(cell.v);
      // Avoid rejecting valid integer codes (e.g. HSN 7318) formatted with thousands commas ("7,318")
      if (formatted && formatted.replace(/[,\s]/g, "") === rawStr) {
        return rawStr;
      }
    }
    return XLSX.utils.format_cell(cell);
  }
  return XLSX.utils.format_cell(cell);
}

function readWorksheetGrid(ws: XLSX.WorkSheet): Array<{ rowNumber: number; cells: string[] }> {
  const ref = ws["!ref"];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const rows: Array<{ rowNumber: number; cells: string[] }> = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const cells: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      cells.push(formatWorksheetCell(ws[addr] as XLSX.CellObject | undefined));
    }
    rows.push({ rowNumber: r + 1, cells });
  }
  return rows;
}

function findMissingRequiredColumns(headers: string[]): string[] {
  const missing: string[] = [];
  if (!hasHeader(headers, SKU_HEADER_ALIASES)) missing.push("SKU/SIZE");
  if (!hasHeader(headers, DESCRIPTION_HEADER_ALIASES)) missing.push("Description");
  if (!hasHeader(headers, ITEM_TYPE_HEADER_ALIASES)) missing.push("Item Type");
  return missing;
}

function detectDuplicateHeaderWarnings(headers: string[]): string[] {
  const warnings: string[] = [];
  const fieldGroups: Array<{ label: string; aliases: string[] }> = [
    { label: "SKU/SIZE", aliases: SKU_HEADER_ALIASES },
    { label: "Description", aliases: DESCRIPTION_HEADER_ALIASES },
    { label: "Item Type", aliases: ITEM_TYPE_HEADER_ALIASES },
    { label: "HSN / SAC Code", aliases: HSN_HEADER_ALIASES },
    { label: "Status", aliases: STATUS_HEADER_ALIASES },
  ];

  for (const group of fieldGroups) {
    const normalizedAliases = new Set(group.aliases.map(normalizeHeader));
    const matchedHeaders = headers.filter((h) => h && normalizedAliases.has(normalizeHeader(h)));
    if (matchedHeaders.length > 1) {
      warnings.push(
        `Multiple columns map to ${group.label} (${matchedHeaders.map((h) => `"${h}"`).join(", ")}); please keep a single column per field.`,
      );
    }
  }
  return warnings;
}

/**
 * Parses an Excel/CSV workbook buffer into validated Product Master rows.
 */
export function parseProductWorkbook(
  buffer: ArrayBuffer,
  existingProducts: ProductMasterEntry[],
  fileName?: string,
): ProductSheetParseResult {
  const wb = readWorkbookFromBuffer(buffer, fileName);
  const sheetName =
    wb.SheetNames.find((n) => n.trim().toLowerCase() === "products") ?? wb.SheetNames[0];

  if (!sheetName) {
    return {
      sheetName: "",
      rows: [],
      rawRows: [],
      missingColumns: [],
      fileWarnings: [],
      fileError: "The uploaded file does not contain any sheets.",
    };
  }

  const ws = wb.Sheets[sheetName];
  const grid = readWorksheetGrid(ws);

  const firstNonEmptyIdx = grid.findIndex((r) => r.cells.some((cell) => cell.trim() !== ""));
  if (firstNonEmptyIdx === -1) {
    return {
      sheetName,
      rows: [],
      rawRows: [],
      missingColumns: [],
      fileWarnings: [],
      fileError: `Sheet "${sheetName}" is empty or missing a header row.`,
    };
  }

  // Prefer the first non-empty row; if it looks like a title/banner row, scan up to 10 rows
  // for a row containing all required headers.
  let headerIdx = firstNonEmptyIdx;
  const maxScan = Math.min(grid.length, firstNonEmptyIdx + 10);
  if (findMissingRequiredColumns(grid[headerIdx].cells.map((c) => c.trim())).length > 0) {
    for (let i = firstNonEmptyIdx + 1; i < maxScan; i++) {
      const candidateHeaders = grid[i].cells.map((c) => c.trim());
      if (findMissingRequiredColumns(candidateHeaders).length === 0) {
        headerIdx = i;
        break;
      }
    }
  }

  const headerRow = grid[headerIdx];
  const headers = headerRow.cells.map((c) => c.replace(/^\uFEFF/, "").trim());
  const missingColumns = findMissingRequiredColumns(headers);

  if (missingColumns.length > 0) {
    return {
      sheetName,
      rows: [],
      rawRows: [],
      missingColumns,
      fileWarnings: [],
      fileError: `Missing required column(s): ${missingColumns.join(", ")}. Download the sample template for the expected format.`,
    };
  }

  const fileWarnings = detectDuplicateHeaderWarnings(headers);
  if (headerIdx > firstNonEmptyIdx) {
    fileWarnings.push(
      `Header row detected at row ${headerRow.rowNumber} (rows above it were skipped).`,
    );
  }

  // Make unique object keys so duplicate exact headers don't overwrite earlier columns
  const columnKeys: string[] = [];
  const keyCounts = new Map<string, number>();
  for (let c = 0; c < headers.length; c++) {
    const base = headers[c] || `__EMPTY_${c}`;
    const count = keyCounts.get(base) ?? 0;
    keyCounts.set(base, count + 1);
    columnKeys.push(count === 0 ? base : `${base}_${count}`);
  }

  const rawRows: RawProductImportRow[] = [];
  for (let r = headerIdx + 1; r < grid.length; r++) {
    const { rowNumber, cells } = grid[r];
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < columnKeys.length; c++) {
      obj[columnKeys[c]] = cells[c] ?? "";
    }
    if (!isBlankRow(obj)) {
      rawRows.push({ rowNumber, raw: obj });
    }
  }

  if (rawRows.length === 0) {
    return {
      sheetName,
      rows: [],
      rawRows: [],
      missingColumns: [],
      fileWarnings,
      fileError: "No product rows found in the uploaded file.",
    };
  }

  const rows = parseProductImportRows(
    rawRows.map((r) => r.raw),
    existingProducts,
    rawRows.map((r) => r.rowNumber),
  );

  return { sheetName, rows, rawRows, missingColumns: [], fileWarnings };
}

/**
 * Converts validated actionable rows (CREATE / UPDATE) into ProductMasterEntry objects
 * ready for upsert. Preserves existing legacy fields and omitted optional fields on update.
 */
export function buildProductsForUpsert(
  rows: ParsedProductRow[],
  existingProducts: ProductMasterEntry[],
  makeId: () => string,
): ProductMasterEntry[] {
  const existingMap = new Map(existingProducts.map((p) => [p.id, p]));
  const result: ProductMasterEntry[] = [];

  for (const row of rows) {
    if (!row.isValid || (row.action !== "CREATE" && row.action !== "UPDATE")) {
      continue;
    }

    if (row.action === "UPDATE" && row.existingProductId) {
      const existing = existingMap.get(row.existingProductId);
      if (existing) {
        result.push({
          ...existing,
          id: existing.id,
          sku: row.sku,
          description: row.description,
          itemType: row.itemType,
          hsn: row.hsnProvided ? row.hsn : existing.hsn,
          barcodeValue: row.sku,
          qrValue: row.sku,
          active: row.statusProvided ? row.active : (existing.active ?? true),
        });
        continue;
      }
    }

    result.push({
      id: makeId(),
      sku: row.sku,
      description: row.description,
      itemType: row.itemType,
      hsn: row.hsn,
      barcodeValue: row.sku,
      qrValue: row.sku,
      active: row.active,
    });
  }

  return result;
}

/**
 * Generates the downloadable sample Excel workbook for bulk Product Master imports.
 */
export function buildProductSampleWorkbook(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const sampleRows = [
    {
      "SKU/SIZE": "M20/70",
      Description: "Hex Bolt M20x70 HDG",
      "Item Type": "bolt- nut",
      "HSN / SAC Code": "7318",
      Status: "Active",
    },
    {
      "SKU/SIZE": "M20/75",
      Description: "Hex Bolt M20x75 HDG",
      "Item Type": "bolt- nut",
      "HSN / SAC Code": "7318",
      Status: "Active",
    },
    {
      "SKU/SIZE": "M16/45",
      Description: "Hex Bolt M16x45 SS304",
      "Item Type": "bolt",
      "HSN / SAC Code": "7318",
      Status: "Active",
    },
    {
      "SKU/SIZE": "WASHER-M16-SPR",
      Description: "Spring Washer M16",
      "Item Type": "spring washer",
      "HSN / SAC Code": "7318",
      Status: "Active",
    },
  ];

  const productsSheet = XLSX.utils.json_to_sheet(sampleRows);
  productsSheet["!cols"] = [{ wch: 20 }, { wch: 32 }, { wch: 28 }, { wch: 16 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, productsSheet, "Products");

  const refData: (string | number)[][] = [
    ["Field", "Required?", "Rules / Allowed Values"],
    [
      "SKU/SIZE",
      "Yes",
      "Unique identifier/size. Uppercased and spaces replaced with '-' automatically (e.g. M20/70, BOLT-M10-50).",
    ],
    [
      "Description",
      "Yes",
      "Product display name. Should be distinct for clear search and invoicing.",
    ],
    [
      "Item Type",
      "Yes",
      "Hardware type. See standard options below (custom text is allowed with a warning).",
    ],
    [
      "HSN / SAC Code",
      "No",
      "Digits only (standard GST HSN/SAC is 4, 6, or 8 digits). Preserved on update if left blank.",
    ],
    [
      "Status",
      "No",
      "Active or Inactive (defaults to Active for new products; preserved on update if left blank).",
    ],
    [],
    ["Standard Item Types"],
    ...KNOWN_ITEM_TYPES.map((t) => [t]),
    [],
    ["Common HSN / SAC Codes", "Description"],
    ...KNOWN_HSN_CODES.map((h) => [h.code, h.label]),
  ];

  const refSheet = XLSX.utils.aoa_to_sheet(refData);
  refSheet["!cols"] = [{ wch: 48 }, { wch: 12 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(wb, refSheet, "Reference");

  return wb;
}

export function downloadProductSampleWorkbook() {
  const wb = buildProductSampleWorkbook();
  XLSX.writeFile(wb, PRODUCT_SAMPLE_FILENAME);
}
