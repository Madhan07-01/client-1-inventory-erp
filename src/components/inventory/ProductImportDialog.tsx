import React, { useState, useRef, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Download,
  Upload,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  MinusCircle,
} from "lucide-react";
import { useApp, newId } from "@/lib/store";
import { toast } from "sonner";
import { cloud, currentUserId } from "@/lib/cloud";
import type { ProductMasterEntry } from "@/lib/types";
import {
  buildProductsForUpsert,
  downloadProductSampleWorkbook,
  parseProductImportRows,
  parseProductWorkbook,
  type ParsedProductRow,
  type RawProductImportRow,
} from "@/lib/productImport";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

type RowFilter = "ALL" | "ERROR" | "WARNING" | "CREATE" | "UPDATE" | "UNCHANGED";

function mergeSavedProductsIntoStore(saved: ProductMasterEntry[]) {
  if (saved.length === 0) return;
  useApp.setState((s) => {
    const existingList = s.settings.productMaster;
    const savedById = new Map(saved.map((p) => [p.id, p]));
    const updatedExisting = existingList.map((p) => savedById.get(p.id) ?? p);
    const existingIds = new Set(existingList.map((p) => p.id));
    const created = saved.filter((p) => !existingIds.has(p.id));
    return {
      settings: {
        ...s.settings,
        productMaster: [...created, ...updatedExisting],
      },
    };
  });
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string") {
    return err.message;
  }
  return fallback;
}

export function ProductImportDialog({ open, onOpenChange, onSuccess }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ParsedProductRow[]>([]);
  const [rawRows, setRawRows] = useState<RawProductImportRow[]>([]);
  const [fileWarnings, setFileWarnings] = useState<string[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [sheetName, setSheetName] = useState<string | null>(null);
  const [filter, setFilter] = useState<RowFilter>("ALL");
  const [isProcessing, setIsProcessing] = useState(false);

  function resetState() {
    setRows([]);
    setRawRows([]);
    setFileWarnings([]);
    setFileError(null);
    setFileName(null);
    setSheetName(null);
    setFilter("ALL");
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && !isProcessing) {
      resetState();
    }
    onOpenChange(nextOpen);
  }

  function handleDownloadSample() {
    try {
      downloadProductSampleWorkbook();
    } catch (err) {
      console.error("Error generating sample product workbook:", err);
      toast.error("Failed to generate sample Excel file.");
    }
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result;
        if (!(buffer instanceof ArrayBuffer)) {
          throw new Error("Could not read file contents.");
        }
        const currentProducts = useApp.getState().settings.productMaster;
        const result = parseProductWorkbook(buffer, currentProducts, file.name);
        setFileName(file.name);
        setSheetName(result.sheetName || null);
        setFileWarnings(result.fileWarnings);
        setFilter("ALL");
        if (result.fileError) {
          setRows([]);
          setRawRows([]);
          setFileError(result.fileError);
          toast.error(result.fileError);
          return;
        }
        setFileError(null);
        setRawRows(result.rawRows);
        setRows(result.rows);
      } catch (err) {
        console.error("Error reading product excel:", err);
        setRows([]);
        setRawRows([]);
        setFileWarnings([]);
        setFileError("Failed to parse Excel/CSV file. Please verify the file is valid.");
        toast.error("Failed to parse Excel file.");
      }
    };
    reader.readAsArrayBuffer(file);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function revalidateAgainstCurrentStore(): ParsedProductRow[] {
    if (rawRows.length === 0) return rows;
    const latestProducts = useApp.getState().settings.productMaster;
    const refreshed = parseProductImportRows(
      rawRows.map((r) => r.raw),
      latestProducts,
      rawRows.map((r) => r.rowNumber),
    );
    setRows(refreshed);
    return refreshed;
  }

  async function handleImport() {
    const latestProducts = useApp.getState().settings.productMaster;
    const freshRows =
      rawRows.length > 0
        ? parseProductImportRows(
            rawRows.map((r) => r.raw),
            latestProducts,
            rawRows.map((r) => r.rowNumber),
          )
        : rows;

    const toSave = buildProductsForUpsert(freshRows, latestProducts, newId);
    if (toSave.length === 0) {
      setRows(freshRows);
      toast.info("No new or updated products to import.");
      return;
    }

    const existingIdsBefore = new Set(latestProducts.map((p) => p.id));
    let createdCount = 0;
    let updatedCount = 0;
    for (const p of toSave) {
      if (existingIdsBefore.has(p.id)) updatedCount++;
      else createdCount++;
    }

    setIsProcessing(true);

    let userId: string;
    try {
      userId = await currentUserId();
    } catch {
      toast.error("Not authenticated. Please log in and try again.");
      setIsProcessing(false);
      return;
    }

    let savedSoFar = 0;
    try {
      await cloud.batchUpsertProducts(toSave, userId, (savedChunk) => {
        // Persist each committed chunk immediately in Zustand so retries never
        // re-insert committed SKUs with newly generated UUIDs (which would hit 23505).
        mergeSavedProductsIntoStore(savedChunk);
        savedSoFar += savedChunk.length;
      });
    } catch (err: unknown) {
      console.error("[product import batch sync]", err);
      const message = getErrorMessage(err, "Failed to save products to cloud");
      // Re-validate so any committed rows flip to UNCHANGED before the user retries.
      revalidateAgainstCurrentStore();
      if (savedSoFar > 0) {
        toast.error(
          `Saved ${savedSoFar} of ${toSave.length} products before sync error: ${message}. Click Import again to retry the remaining rows.`,
        );
      } else {
        toast.error(`Import sync error: ${message}`);
      }
      setIsProcessing(false);
      return;
    }

    const parts: string[] = [];
    if (createdCount > 0) parts.push(`${createdCount} created`);
    if (updatedCount > 0) parts.push(`${updatedCount} updated`);
    toast.success(`Successfully imported ${toSave.length} products (${parts.join(", ")})!`);

    setIsProcessing(false);
    resetState();
    onSuccess();
    onOpenChange(false);
  }

  const counts = useMemo(() => {
    let create = 0;
    let update = 0;
    let unchanged = 0;
    let error = 0;
    let warning = 0;
    for (const r of rows) {
      if (r.action === "CREATE") create++;
      else if (r.action === "UPDATE") update++;
      else if (r.action === "UNCHANGED") unchanged++;
      else error++;
      if (r.isValid && r.warnings.length > 0) warning++;
    }
    return { create, update, unchanged, error, warning, actionable: create + update };
  }, [rows]);

  const visibleRows = useMemo(() => {
    if (filter === "ALL") return rows;
    if (filter === "ERROR") return rows.filter((r) => !r.isValid);
    if (filter === "WARNING") return rows.filter((r) => r.isValid && r.warnings.length > 0);
    return rows.filter((r) => r.action === filter);
  }, [rows, filter]);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Bulk Import Products</DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              ref={fileInputRef}
              className="hidden"
              onChange={handleFile}
            />
            <Button
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessing}
              className="gap-2 bg-slate-800 text-white hover:bg-slate-700"
            >
              <Upload className="w-4 h-4" />
              Select Excel File
            </Button>
            <Button
              variant="outline"
              onClick={handleDownloadSample}
              disabled={isProcessing}
              className="gap-2"
            >
              <Download className="h-4 w-4" />
              Download Sample
            </Button>
            {fileName && (
              <span className="text-xs text-muted-foreground truncate max-w-xs">
                {fileName}
                {sheetName ? ` (${sheetName})` : ""}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Required columns: <strong>SKU/SIZE</strong>, <strong>Description</strong>,{" "}
            <strong>Item Type</strong>. Optional: <strong>HSN / SAC Code</strong>,{" "}
            <strong>Status</strong> (Active/Inactive). Existing products matching SKU/SIZE are
            updated; identical rows are skipped.
          </p>
        </div>

        {fileError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{fileError}</span>
          </div>
        )}

        {fileWarnings.length > 0 && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 space-y-1">
            {fileWarnings.map((warn, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{warn}</span>
              </div>
            ))}
          </div>
        )}

        {rows.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "ALL", label: `All (${rows.length})` },
                  { key: "CREATE", label: `New (${counts.create})` },
                  { key: "UPDATE", label: `Update (${counts.update})` },
                  { key: "UNCHANGED", label: `Unchanged (${counts.unchanged})` },
                  { key: "WARNING", label: `Warnings (${counts.warning})` },
                  { key: "ERROR", label: `Errors (${counts.error})` },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setFilter(chip.key)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    filter === chip.key
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-auto border rounded-md min-h-[280px]">
              <table className="w-full text-sm text-left relative">
                <thead className="bg-slate-100 text-slate-700 sticky top-0 z-10 shadow-sm">
                  <tr>
                    <th className="px-3 py-2 font-medium w-10">Check</th>
                    <th className="px-3 py-2 font-medium w-12">Row</th>
                    <th className="px-3 py-2 font-medium w-24">Action</th>
                    <th className="px-3 py-2 font-medium">SKU/SIZE</th>
                    <th className="px-3 py-2 font-medium">Description</th>
                    <th className="px-3 py-2 font-medium">Item Type</th>
                    <th className="px-3 py-2 font-medium">HSN</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium min-w-[220px]">Consistency Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {visibleRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-4 py-8 text-center text-muted-foreground text-sm"
                      >
                        No rows match this filter.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((r) => (
                      <tr
                        key={r.rowNumber}
                        className={
                          !r.isValid
                            ? "bg-red-50 hover:bg-red-100/50"
                            : r.warnings.length > 0
                              ? "bg-amber-50/50 hover:bg-amber-50"
                              : r.action === "UNCHANGED"
                                ? "bg-slate-50/60 text-muted-foreground"
                                : "hover:bg-slate-50"
                        }
                      >
                        <td className="px-3 py-2">
                          {!r.isValid ? (
                            <AlertTriangle className="w-4 h-4 text-red-600" />
                          ) : r.warnings.length > 0 ? (
                            <AlertTriangle className="w-4 h-4 text-amber-600" />
                          ) : r.action === "UNCHANGED" ? (
                            <MinusCircle className="w-4 h-4 text-slate-400" />
                          ) : r.action === "UPDATE" ? (
                            <RefreshCw className="w-4 h-4 text-blue-600" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-green-600" />
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-500">{r.rowNumber}</td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={
                              r.action === "ERROR"
                                ? "destructive"
                                : r.action === "CREATE"
                                  ? "default"
                                  : "secondary"
                            }
                            className={`text-[10px] ${
                              r.action === "UPDATE"
                                ? "bg-blue-100 text-blue-800 hover:bg-blue-100"
                                : r.action === "UNCHANGED"
                                  ? "bg-slate-100 text-slate-600"
                                  : ""
                            }`}
                          >
                            {r.action === "CREATE" ? "NEW" : r.action}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                          {r.sku || r.rawSku || "-"}
                        </td>
                        <td className="px-3 py-2">{r.description || "-"}</td>
                        <td className="px-3 py-2 text-xs">{r.itemType || "-"}</td>
                        <td className="px-3 py-2 font-mono text-xs">
                          {r.hsnProvided ? r.rawHsn : r.existingProductId ? "Keep" : "-"}
                        </td>
                        <td className="px-3 py-2 text-xs">
                          {r.rawStatus
                            ? r.statusProvided
                              ? r.active
                                ? "Active"
                                : "Inactive"
                              : r.rawStatus
                            : r.existingProductId
                              ? "Keep"
                              : "Active (default)"}
                        </td>
                        <td className="px-3 py-2 text-xs space-y-1">
                          {r.errors.map((err, idx) => (
                            <div key={`e-${idx}`} className="text-red-600 font-medium">
                              {err}
                            </div>
                          ))}
                          {r.warnings.map((warn, idx) => (
                            <div key={`w-${idx}`} className="text-amber-700">
                              {warn}
                            </div>
                          ))}
                          {r.isValid && r.warnings.length === 0 && r.action === "UNCHANGED" && (
                            <span className="text-slate-500">Matches existing record</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t mt-2">
              <div className="text-sm flex flex-wrap gap-x-3 gap-y-1">
                <span className="font-semibold text-green-700">{counts.create} new</span>
                <span className="font-semibold text-blue-700">{counts.update} update</span>
                <span className="text-slate-500">{counts.unchanged} unchanged</span>
                {counts.warning > 0 && (
                  <span className="font-semibold text-amber-700">
                    {counts.warning} with warnings
                  </span>
                )}
                <span className="font-semibold text-red-600">{counts.error} errors</span>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={resetState} disabled={isProcessing}>
                  Clear
                </Button>
                <Button
                  onClick={handleImport}
                  disabled={isProcessing || counts.actionable === 0}
                  className="bg-green-600 hover:bg-green-700 text-white"
                >
                  {isProcessing
                    ? "Importing..."
                    : `Import ${counts.actionable} Valid ${counts.actionable === 1 ? "Row" : "Rows"}`}
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
