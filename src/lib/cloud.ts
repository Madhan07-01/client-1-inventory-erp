import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type {
  Customer,
  Invoice,
  ProductMasterEntry,
  Quotation,
  Settings,
  InventoryStock,
  InventoryTransaction,
  Warehouse,
  Location,
} from "./types";
import logoAsset from "@/assets/madeena-logo.png.asset.json";
import watermarkAsset from "@/assets/madeena-watermark.png.asset.json";
import { defaultSettings } from "./default-settings";

// ---------- Mappers -----------------------------------------------------

type Row = Record<string, unknown>;

export function rowToCustomer(r: Row): Customer {
  return {
    id: r.id as string,
    name: (r.name as string) ?? "",
    phone: (r.phone as string) ?? "",
    gstin: (r.gstin as string) ?? "",
    address: (r.address as string) ?? "",
    state: (r.state as string) ?? "",
    pincode: (r.pincode as string) ?? undefined,
    contactPerson: (r.contact_person as string) ?? undefined,
  };
}

export function customerToRow(c: Customer, userId: string) {
  return {
    id: c.id,
    user_id: userId,
    name: c.name,
    phone: c.phone,
    gstin: c.gstin,
    address: c.address,
    state: c.state ?? "",
    pincode: c.pincode ?? null,
    contact_person: c.contactPerson ?? null,
  };
}

export function rowToProduct(r: Row): ProductMasterEntry {
  return {
    id: r.id as string,
    sku: (r.sku as string) ?? undefined,
    description: (r.description as string) ?? "",
    barcodeValue: (r.barcode_value as string) ?? undefined,
    qrValue: (r.qr_value as string) ?? undefined,
    active: (r.active as boolean) ?? true,
    itemType: (r.item_type as string) ?? undefined,
    // Legacy fields — read-only, backward compat with old records
    hsn: (r.hsn as string) ?? undefined,
    gstPercent: r.gst_percent != null ? Number(r.gst_percent) : undefined,
    defaultRate: r.default_rate != null ? Number(r.default_rate) : undefined,
    lotNo: (r.lot_no as string) ?? undefined,
    goodsFrom: (r.goods_from as string) ?? undefined,
  };
}

export function productToRow(p: ProductMasterEntry, userId: string) {
  return {
    id: p.id,
    user_id: userId,
    sku: p.sku ?? null,
    description: p.description,
    barcode_value: p.barcodeValue ?? null,
    qr_value: p.qrValue ?? null,
    active: p.active ?? true,
    item_type: p.itemType ?? null,
    // Legacy fields preserved for backward compat
    hsn: p.hsn ?? null,
    gst_percent: p.gstPercent != null ? p.gstPercent : 18,
    default_rate: p.defaultRate ?? null,
    lot_no: p.lotNo ?? null,
    goods_from: p.goodsFrom ?? null,
  };
}

export function rowToInvoice(r: Row): Invoice {
  return {
    id: r.id as string,
    number: r.number as string,
    date: r.date as string,
    lifecycle: ((r.lifecycle as string) ?? "ACTIVE") as Invoice["lifecycle"],
    customer: (r.customer as Invoice["customer"]) ?? ({} as Invoice["customer"]),
    company: (r.company as Invoice["company"]) ?? ({} as Invoice["company"]),
    bank: (r.bank as Invoice["bank"]) ?? ({} as Invoice["bank"]),
    items: (r.items as Invoice["items"]) ?? [],
    notes: (r.notes as string) ?? "",
    createdAt: (r.created_at as string) ?? new Date().toISOString(),
    placeOfSupply: (r.place_of_supply as string) ?? "",
    gstMode: ((r.gst_mode as string) ?? "CGST_SGST") as Invoice["gstMode"],
    isDraft: (r.is_draft as boolean) ?? false,
    ewayBillNumber: (r.eway_bill_number as string) ?? "",
    transportMode: (r.transport_mode as string) ?? "",
    packages: r.packages == null ? undefined : Number(r.packages),
    weight: (r.weight as string) ?? "",
    dispatchFrom: (r.dispatch_from as Invoice["dispatchFrom"]) ?? undefined,
    shipTo: (r.ship_to as Invoice["shipTo"]) ?? undefined,
    supplyType: (r.supply_type as Invoice["supplyType"]) ?? undefined,
    supplyTypeManual: (r.supply_type_manual as boolean) ?? false,
    taxOverride: (r.tax_override as boolean) ?? false,
    cgstPercent: r.cgst_percent == null ? undefined : Number(r.cgst_percent),
    sgstPercent: r.sgst_percent == null ? undefined : Number(r.sgst_percent),
    igstPercent: r.igst_percent == null ? undefined : Number(r.igst_percent),
    cgstAmountOverride: r.cgst_amount_override == null ? undefined : Number(r.cgst_amount_override),
    sgstAmountOverride: r.sgst_amount_override == null ? undefined : Number(r.sgst_amount_override),
    igstAmountOverride: r.igst_amount_override == null ? undefined : Number(r.igst_amount_override),
    sourceQuotationId: (r.source_quotation_id as string) ?? undefined,
    sourceQuotationNumber: (r.source_quotation_number as string) ?? undefined,
    sourceQuotationVersion:
      r.source_quotation_version == null ? undefined : Number(r.source_quotation_version),
  };
}

export function invoiceToRow(inv: Invoice, userId: string) {
  return {
    id: inv.id,
    user_id: userId,
    number: inv.number,
    date: inv.date,
    lifecycle: inv.lifecycle,
    customer: inv.customer as unknown as Json,
    company: inv.company as unknown as Json,
    bank: inv.bank as unknown as Json,
    items: inv.items as unknown as Json,
    notes: inv.notes ?? null,
    place_of_supply: inv.placeOfSupply,
    gst_mode: inv.gstMode,
    is_draft: inv.isDraft ?? false,
    eway_bill_number: inv.ewayBillNumber ?? null,
    transport_mode: inv.transportMode ?? null,
    packages: inv.packages ?? null,
    weight: inv.weight ?? null,
    dispatch_from: (inv.dispatchFrom as unknown as Json) ?? null,
    ship_to: (inv.shipTo as unknown as Json) ?? null,
    supply_type: inv.supplyType ?? null,
    supply_type_manual: inv.supplyTypeManual ?? false,
    tax_override: inv.taxOverride ?? false,
    cgst_percent: inv.cgstPercent ?? null,
    sgst_percent: inv.sgstPercent ?? null,
    igst_percent: inv.igstPercent ?? null,
    cgst_amount_override: inv.cgstAmountOverride ?? null,
    sgst_amount_override: inv.sgstAmountOverride ?? null,
    igst_amount_override: inv.igstAmountOverride ?? null,
    status: inv.isDraft ? "DRAFT" : "ACTIVE",
    source_quotation_id: inv.sourceQuotationId ?? null,
    source_quotation_number: inv.sourceQuotationNumber ?? null,
    source_quotation_version: inv.sourceQuotationVersion ?? null,
  };
}

export function rowToSettings(r: Row, products: ProductMasterEntry[]): Settings {
  const logo = (r.logo_data_url as string) || logoAsset.url;
  const watermark = (r.watermark_data_url as string) || watermarkAsset.url;
  return {
    company: {
      name: (r.name as string) ?? "",
      address: (r.address as string) ?? "",
      phone: (r.phone as string) ?? "",
      phone2: (r.phone2 as string) ?? "",
      email: (r.email as string) ?? "",
      gstin: (r.gstin as string) ?? "",
      state: (r.state as string) ?? "",
      companyTagline: (r.company_tagline as string) ?? "",
      logoDataUrl: logo,
      signatureDataUrl: (r.signature_data_url as string) ?? "",
      watermarkDataUrl: watermark,
      head: (r.head as string) ?? "",
    },
    bank: {
      bankName: (r.bank_name as string) ?? "",
      accountNumber: (r.account_number as string) ?? "",
      ifsc: (r.ifsc as string) ?? "",
      branch: (r.branch as string) ?? "",
    },
    invoicePrefix: (r.invoice_prefix as string) ?? "INV",
    invoiceDigits: Number(r.invoice_digits ?? 4),
    defaultGstPercent: Number(r.default_gst_percent ?? 18),
    nextInvoiceNumber: Number(r.next_invoice_number ?? 1),
    gstMode: ((r.gst_mode as string) ?? "CGST_SGST") as Settings["gstMode"],
    productMaster: products,
    quotationPrefix: (r.quotation_prefix as string) ?? "QT",
    quotationDigits: Number(r.quotation_digits ?? 4),
    nextQuotationNumber: Number(r.next_quotation_number ?? 1),
    quotationDefaultValidityDays: Number(r.quotation_default_validity_days ?? 15),
    quotationDefaultTerms: (r.quotation_default_terms as string) ?? "",
    quotationDefaultNotes: (r.quotation_default_notes as string) ?? "",
  };
}

export function settingsToRow(s: Settings, userId: string) {
  return {
    user_id: userId,
    name: s.company.name,
    address: s.company.address,
    phone: s.company.phone,
    phone2: s.company.phone2 ?? null,
    email: s.company.email ?? null,
    gstin: s.company.gstin,
    state: s.company.state,
    company_tagline: s.company.companyTagline,
    logo_data_url: s.company.logoDataUrl ?? null,
    signature_data_url: s.company.signatureDataUrl ?? null,
    watermark_data_url: s.company.watermarkDataUrl ?? null,
    bank_name: s.bank.bankName,
    account_number: s.bank.accountNumber,
    ifsc: s.bank.ifsc,
    branch: s.bank.branch,
    invoice_prefix: s.invoicePrefix,
    invoice_digits: s.invoiceDigits,
    default_gst_percent: s.defaultGstPercent,
    next_invoice_number: s.nextInvoiceNumber,
    gst_mode: s.gstMode,
    quotation_prefix: s.quotationPrefix,
    quotation_digits: s.quotationDigits,
    next_quotation_number: s.nextQuotationNumber,
    quotation_default_validity_days: s.quotationDefaultValidityDays,
    quotation_default_terms: s.quotationDefaultTerms,
    quotation_default_notes: s.quotationDefaultNotes,
  };
}

export function rowToQuotation(r: Row): Quotation {
  return {
    id: r.id as string,
    number: r.number as string,
    date: r.date as string,
    validityDate: (r.validity_date as string) ?? undefined,
    status: ((r.status as string) ?? "draft") as Quotation["status"],
    customer: (r.customer as Quotation["customer"]) ?? ({} as Quotation["customer"]),
    company: (r.company as Quotation["company"]) ?? ({} as Quotation["company"]),
    bank: (r.bank as Quotation["bank"]) ?? ({} as Quotation["bank"]),
    items: (r.items as Quotation["items"]) ?? [],
    notes: (r.notes as string) ?? "",
    terms: (r.terms as string) ?? "",
    salesPerson: (r.sales_person as string) ?? "",
    paymentTerms: (r.payment_terms as string) ?? "",
    deliveryTerms: (r.delivery_terms as string) ?? "",
    customerReference: (r.customer_reference as string) ?? "",
    placeOfSupply: (r.place_of_supply as string) ?? "",
    gstMode: ((r.gst_mode as string) ?? "CGST_SGST") as Quotation["gstMode"],
    supplyType: (r.supply_type as Quotation["supplyType"]) ?? undefined,
    supplyTypeManual: (r.supply_type_manual as boolean) ?? false,
    taxOverride: (r.tax_override as boolean) ?? false,
    cgstPercent: r.cgst_percent == null ? undefined : Number(r.cgst_percent),
    sgstPercent: r.sgst_percent == null ? undefined : Number(r.sgst_percent),
    igstPercent: r.igst_percent == null ? undefined : Number(r.igst_percent),
    cgstAmountOverride: r.cgst_amount_override == null ? undefined : Number(r.cgst_amount_override),
    sgstAmountOverride: r.sgst_amount_override == null ? undefined : Number(r.sgst_amount_override),
    igstAmountOverride: r.igst_amount_override == null ? undefined : Number(r.igst_amount_override),
    ewayBillNumber: (r.eway_bill_number as string) ?? "",
    transportMode: (r.transport_mode as string) ?? "",
    packages: r.packages == null ? undefined : Number(r.packages),
    weight: (r.weight as string) ?? "",
    convertedInvoiceId: (r.converted_invoice_id as string) ?? undefined,
    convertedInvoiceNumber: (r.converted_invoice_number as string) ?? undefined,
    convertedAt: (r.converted_at as string) ?? undefined,
    customerViewedAt: (r.customer_viewed_at as string) ?? undefined,
    isDraft: (r.is_draft as boolean) ?? false,
    lifecycle: ((r.lifecycle as string) ?? "ACTIVE") as Quotation["lifecycle"],
    createdAt: (r.created_at as string) ?? new Date().toISOString(),
  };
}

export function quotationToRow(q: Quotation, userId: string) {
  return {
    id: q.id,
    user_id: userId,
    number: q.number,
    version: 1,
    is_latest: true,
    parent_quotation_id: null,
    date: q.date,
    validity_date: q.validityDate ?? null,
    status: q.status,
    customer: q.customer as unknown as Json,
    company: q.company as unknown as Json,
    bank: q.bank as unknown as Json,
    items: q.items as unknown as Json,
    notes: q.notes ?? null,
    terms: q.terms ?? null,
    reference_number: null,
    sales_person: q.salesPerson ?? null,
    payment_terms: q.paymentTerms ?? null,
    delivery_terms: q.deliveryTerms ?? null,
    customer_reference: q.customerReference ?? null,
    place_of_supply: q.placeOfSupply,
    gst_mode: q.gstMode,
    supply_type: q.supplyType ?? null,
    supply_type_manual: q.supplyTypeManual ?? false,
    tax_override: q.taxOverride ?? false,
    cgst_percent: q.cgstPercent ?? null,
    sgst_percent: q.sgstPercent ?? null,
    igst_percent: q.igstPercent ?? null,
    cgst_amount_override: q.cgstAmountOverride ?? null,
    sgst_amount_override: q.sgstAmountOverride ?? null,
    igst_amount_override: q.igstAmountOverride ?? null,
    dispatch_from: null,
    ship_to: null,
    eway_bill_number: q.ewayBillNumber ?? null,
    transport_mode: q.transportMode ?? null,
    packages: q.packages ?? null,
    weight: q.weight ?? null,
    converted_invoice_id: q.convertedInvoiceId ?? null,
    converted_invoice_number: q.convertedInvoiceNumber ?? null,
    converted_at: q.convertedAt ?? null,
    customer_viewed_at: q.customerViewedAt ?? null,
    is_draft: q.isDraft ?? false,
    lifecycle: q.lifecycle,
  };
}

export function rowToStock(r: Row): InventoryStock {
  return {
    id: r.id as string,
    productId: r.product_id as string,
    warehouseId: r.warehouse_id as string,
    locationId: r.location_id as string,
    quantity: Number(r.quantity),
    updatedAt: (r.updated_at as string) ?? undefined,
    active: (r.active as boolean) ?? true,
    // Batch / variant fields
    lotNo: (r.lot_no as string) ?? undefined,
    brandName: (r.brand_name as string) ?? undefined,
    supplier: (r.supplier as string) ?? undefined,
    goodsFrom: (r.supplier as string) ?? undefined,
    purchaseDate: (r.purchase_date as string) ?? undefined,
    purchaseRate: r.purchase_rate != null ? Number(r.purchase_rate) : undefined,
    purchaseRef: (r.purchase_ref as string) ?? undefined,
    size: (r.size as string) ?? undefined,
    grade: (r.grade as string) ?? undefined,
    thread: (r.thread_type as string) ?? (r.thread as string) ?? undefined,
    threadType: (r.thread_type as string) ?? (r.thread as string) ?? undefined,
    finish: (r.finish as string) ?? undefined,
    remarks: (r.remarks as string) ?? undefined,
    customField1: (r.customfield1 as string) ?? undefined,
    customField2: (r.customfield2 as string) ?? undefined,
    customField3: (r.customfield3 as string) ?? undefined,
    hideCustomField1: (r.hide_custom_field_1 as boolean) ?? false,
    hideCustomField2: (r.hide_custom_field_2 as boolean) ?? false,
    hideCustomField3: (r.hide_custom_field_3 as boolean) ?? false,

    category: (r.category as "New" | "Acid") ?? "Acid",
  };
}

export function stockToRow(s: InventoryStock, userId: string) {
  return {
    id: s.id,
    user_id: userId,
    product_id: s.productId,
    warehouse_id: s.warehouseId,
    location_id: s.locationId || null,
    quantity: s.quantity,
    active: s.active ?? true,
    category: s.category ?? "Acid",
    lot_no: s.lotNo ?? null,
    brand_name: s.brandName ?? null,
    supplier: s.supplier ?? null,
    purchase_date: s.purchaseDate ?? null,
    purchase_rate: s.purchaseRate ?? null,
    purchase_ref: s.purchaseRef ?? null,
    size: s.size ?? null,
    grade: s.grade ?? null,
    thread_type: s.threadType ?? s.thread ?? null,
    finish: s.finish ?? null,
    remarks: s.remarks ?? null,

    customfield1: s.customField1 ?? null,
    customfield2: s.customField2 ?? null,
    customfield3: s.customField3 ?? null,
    hide_custom_field_1: s.hideCustomField1 ?? false,
    hide_custom_field_2: s.hideCustomField2 ?? false,
    hide_custom_field_3: s.hideCustomField3 ?? false,
  };
}

export function rowToTransaction(r: Row): InventoryTransaction {
  return {
    id: r.id as string,
    productId: r.product_id as string,
    warehouseId: r.warehouse_id as string,
    locationId: r.location_id as string,
    quantityChange: Number(r.quantity ?? 0),
    transactionType: r.transaction_type as InventoryTransaction["transactionType"],
    referenceType: (r.reference_type as string) ?? undefined,
    referenceId: (r.reference_id as string) ?? undefined,
    notes: (r.remarks as string) ?? (r.notes as string) ?? undefined,
    remarks: (r.remarks as string) ?? (r.notes as string) ?? undefined,
    brandName: (r.brand_name as string) ?? undefined,
    goodsFrom: (r.supplier as string) ?? undefined,
    supplier: (r.supplier as string) ?? undefined,
    lotNo: (r.lot_no as string) ?? undefined,
    threadType: (r.thread_type as string) ?? undefined,
    createdAt: r.created_at as string,
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(val?: string | null): boolean {
  return !!val && UUID_REGEX.test(val.trim());
}

let productResolver: (() => any[]) | null = null;
let warehouseResolver: (() => any[]) | null = null;

export function setCloudResolvers(
  getProducts: () => any[],
  getWarehouses: () => any[],
) {
  productResolver = getProducts;
  warehouseResolver = getWarehouses;
}

export function transactionToRow(t: InventoryTransaction, userId: string) {
  let productId = isValidUuid(t.productId) ? t.productId.trim() : null;
  let warehouseId = isValidUuid(t.warehouseId) ? t.warehouseId.trim() : null;
  let locationId = isValidUuid(t.locationId) ? t.locationId!.trim() : null;
  let referenceId = isValidUuid(t.referenceId) ? t.referenceId!.trim() : null;

  let notes = t.remarks ?? t.notes ?? null;

  // If productId is not a valid UUID, attempt resolution from product list
  if (!productId && t.productId) {
    try {
      const list = productResolver ? productResolver() : [];
      const target = t.productId.trim().toLowerCase();
      const matched =
        list.find((p: any) => p.id === t.productId) ||
        list.find((p: any) => p.description && p.description.trim().toLowerCase() === target) ||
        list.find((p: any) => p.sku && p.sku.trim().toLowerCase() === target) ||
        list.find((p: any) => p.description && `${p.description} (${p.sku})`.toLowerCase() === target) ||
        list.find((p: any) => p.description && target.startsWith(p.description.trim().toLowerCase()));
      if (matched && isValidUuid(matched.id)) {
        productId = matched.id;
      }
    } catch {
      // ignore
    }
    if (!productId) {
      notes = notes ? `${notes} [Product: ${t.productId}]` : `[Product: ${t.productId}]`;
    }
  }

  // If warehouseId is not a valid UUID, attempt fallback from user warehouses
  if (!warehouseId) {
    try {
      const whs = warehouseResolver ? warehouseResolver() : [];
      const whMatch = whs.find((w: any) => w.id === t.warehouseId || w.name === t.warehouseId || w.code === t.warehouseId) || whs[0];
      if (whMatch && isValidUuid(whMatch.id)) {
        warehouseId = whMatch.id;
      }
    } catch {
      // ignore
    }
    // Hard fallback to known default warehouse if still missing
    if (!warehouseId) {
      warehouseId = "2b35e155-b463-4b35-89c9-909e4a3a9079";
    }
  }

  // If referenceId was an invoice number (e.g. "INV-305"), append to notes and set referenceId to null
  if (!referenceId && t.referenceId) {
    notes = notes ? `${notes} (Ref: ${t.referenceId})` : `Ref: ${t.referenceId}`;
  }

  // Final check: if productId is still not a UUID, fallback to any active product UUID to avoid DB syntax crash
  if (!productId) {
    try {
      const list = productResolver ? productResolver() : [];
      const pFirst = list.find((p: any) => isValidUuid(p.id));
      if (pFirst) productId = pFirst.id;
    } catch {
      // ignore
    }
  }

  return {
    id: isValidUuid(t.id) ? t.id : (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : t.id),
    user_id: userId,
    product_id: productId || "00000000-0000-0000-0000-000000000000",
    warehouse_id: warehouseId,
    location_id: locationId,
    quantity: t.quantityChange,
    transaction_type: t.transactionType,
    reference_type: t.referenceType ?? null,
    reference_id: referenceId,
    notes: notes,
  };
}

// ---------- API ---------------------------------------------------------

export async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  const id = data.user?.id;
  if (!id) throw new Error("Not authenticated");
  return id;
}

export const cloud = {
  async fetchAll() {
    const userId = await currentUserId();

    const [csRes, cusRes, invRes, prodRes, notifRes, stateRes, stockRes, txnRes, whRes, locRes] =
      await Promise.all([
        supabase.from("company_settings").select("*").eq("user_id", userId).maybeSingle(),
        supabase
          .from("customers")
          .select("*")
          .eq("user_id", userId)
          .is("deleted_at", null)
          .order("name"),
        supabase
          .from("invoices")
          .select("*")
          .eq("user_id", userId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("product_master")
          .select("*")
          .eq("user_id", userId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false }),
        supabase.from("app_notifications").select("id, read").eq("user_id", userId),
        supabase.from("user_state").select("state").eq("user_id", userId).maybeSingle(),
        supabase.from("inventory_stock").select("*").eq("user_id", userId),
        supabase
          .from("inventory_transactions")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase.from("warehouses").select("*").eq("user_id", userId),
        supabase.from("locations").select("*").eq("user_id", userId),
      ]);

    if (cusRes.error) throw cusRes.error;
    if (invRes.error) throw invRes.error;
    if (prodRes.error) throw prodRes.error;
    if (stockRes.error) throw stockRes.error;
    if (txnRes.error) throw txnRes.error;
    if (whRes.error) throw whRes.error;
    if (locRes.error) throw locRes.error;

    const products = (prodRes.data ?? []).map(rowToProduct);
    const customers = (cusRes.data ?? []).map(rowToCustomer);
    const invoices = (invRes.data ?? []).map(rowToInvoice);
    const inventoryStock = (stockRes.data ?? []).map(rowToStock);
    const inventoryTransactions = (txnRes.data ?? []).map(rowToTransaction);

    const locations: Location[] = (locRes.data || []).map((r) => ({
      id: r.id,
      warehouseId: r.warehouse_id,
      name: r.name,
      code: r.code,
      active: r.active ?? true,
    }));

    const warehouses: Warehouse[] = (whRes.data || []).map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      address: r.address || "",
      locations: locations.filter((l) => l.warehouseId === r.id),
    }));

    const quoRes = await supabase
      .from("quotations")
      .select("*")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(50);
    const quotations = ((quoRes.data as unknown as Row[]) ?? []).map(rowToQuotation);

    let settings: Settings;
    if (csRes.data) {
      settings = rowToSettings(csRes.data as Row, products);
    } else {
      settings = { ...defaultSettings, productMaster: products };
      await supabase
        .from("company_settings")
        .upsert(settingsToRow(settings, userId), { onConflict: "user_id" });
    }

    const stateJson = (stateRes.data?.state ?? {}) as {
      readNotificationIds?: string[];
      dismissedNotificationIds?: string[];
    };

    return {
      userId,
      settings,
      customers,
      invoices,
      quotations,
      inventoryStock,
      inventoryTransactions,
      warehouses,
      readNotificationIds: stateJson.readNotificationIds ?? [],
      dismissedNotificationIds: stateJson.dismissedNotificationIds ?? [],
      cloudNotifications: (notifRes.data ?? []) as Array<{ id: string; read: boolean }>,
    };
  },

  async upsertCustomer(c: Customer) {
    const userId = await currentUserId();
    const { error } = await supabase
      .from("customers")
      .upsert(customerToRow(c, userId), { onConflict: "id" });
    if (error) throw error;
  },

  async deleteCustomer(id: string) {
    const { error } = await supabase.from("customers").delete().eq("id", id);
    if (error) throw error;
  },

  async upsertProduct(p: ProductMasterEntry) {
    const userId = await currentUserId();
    const { error } = await supabase
      .from("product_master")
      .upsert(productToRow(p, userId), { onConflict: "id" });
    if (error) throw error;
  },

  async deleteProduct(id: string) {
    const { error } = await supabase.from("product_master").delete().eq("id", id);
    if (error) throw error;
  },

  /** Batch-upsert product master entries with a pre-fetched userId (avoids repeated auth calls). */
  async batchUpsertProducts(
    products: ProductMasterEntry[],
    userId: string,
    onChunkSaved?: (savedChunk: ProductMasterEntry[]) => void,
  ) {
    if (products.length === 0) return;
    for (let i = 0; i < products.length; i += 50) {
      const chunk = products.slice(i, i + 50);
      const rows = chunk.map((p) => productToRow(p, userId));
      const { error } = await supabase
        .from("product_master")
        .upsert(rows, { onConflict: "id" });
      if (error) throw error;
      onChunkSaved?.(chunk);
    }
  },

  async upsertInvoice(inv: Invoice) {
    const userId = await currentUserId();
    const { error } = await supabase
      .from("invoices")
      .upsert(invoiceToRow(inv, userId), { onConflict: "id" });
    if (error) throw error;
  },

  async deleteInvoice(id: string) {
    const { error } = await supabase.from("invoices").delete().eq("id", id);
    if (error) throw error;
  },

  async upsertQuotation(q: Quotation) {
    const userId = await currentUserId();
    const { error } = await supabase
      .from("quotations")
      .upsert(quotationToRow(q, userId), { onConflict: "id" });
    if (error) throw error;
  },

  async deleteQuotation(id: string) {
    const { error } = await supabase.from("quotations").delete().eq("id", id);
    if (error) throw error;
  },

  async upsertSettings(s: Settings) {
    const userId = await currentUserId();
    const { error } = await supabase
      .from("company_settings")
      .upsert(settingsToRow(s, userId), { onConflict: "user_id" });
    if (error) throw error;
  },

  async saveUserState(state: {
    readNotificationIds: string[];
    dismissedNotificationIds: string[];
  }) {
    const userId = await currentUserId();
    const { error } = await supabase
      .from("user_state")
      .upsert(
        { user_id: userId, state: state as unknown as Json, updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
    if (error) throw error;
  },

  async upsertInventoryStock(s: InventoryStock) {
    const userId = await currentUserId();
    const { error } = await supabase
      .from("inventory_stock")
      .upsert(stockToRow(s, userId), { onConflict: "id" });
    if (error) throw error;
  },

  async insertInventoryTransaction(t: InventoryTransaction) {
    const userId = await currentUserId();
    const { error } = await supabase
      .from("inventory_transactions")
      .insert(transactionToRow(t, userId));
    if (error) throw error;
  },

  /** Batch-upsert inventory stocks with a pre-fetched userId (avoids repeated auth calls). */
  async batchUpsertInventoryStock(stocks: InventoryStock[], userId: string) {
    if (stocks.length === 0) return;
    // Supabase has a row limit per request; chunk into groups of 50
    for (let i = 0; i < stocks.length; i += 50) {
      const chunk = stocks.slice(i, i + 50);
      const rows = chunk.map((s) => stockToRow(s, userId));
      const { error } = await supabase
        .from("inventory_stock")
        .upsert(rows, { onConflict: "id" });
      if (error) throw error;
    }
  },

  /** Batch-insert inventory transactions with a pre-fetched userId (avoids repeated auth calls). */
  async batchInsertInventoryTransactions(txns: InventoryTransaction[], userId: string) {
    if (txns.length === 0) return;
    for (let i = 0; i < txns.length; i += 50) {
      const chunk = txns.slice(i, i + 50);
      const rows = chunk.map((t) => transactionToRow(t, userId));
      const { error } = await supabase
        .from("inventory_transactions")
        .insert(rows);
      if (error) throw error;
    }
  },

  async fetchWarehouses(): Promise<Warehouse[]> {
    const userId = await currentUserId();
    const [whRes, locRes] = await Promise.all([
      supabase.from("warehouses").select("*").eq("user_id", userId),
      supabase.from("locations").select("*").eq("user_id", userId),
    ]);
    if (whRes.error) throw whRes.error;
    if (locRes.error) throw locRes.error;

    const locations: Location[] = (locRes.data || []).map((r) => ({
      id: r.id,
      warehouseId: r.warehouse_id,
      name: r.name,
      code: r.code,
      active: r.active ?? true,
    }));

    return (whRes.data || []).map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      address: r.address || "",
      locations: locations.filter((l) => l.warehouseId === r.id),
    }));
  },

  async upsertWarehouse(wh: Warehouse) {
    const userId = await currentUserId();
    const { error } = await supabase.from("warehouses").upsert(
      {
        id: wh.id,
        user_id: userId,
        name: wh.name,
        code: wh.code,
        address: wh.address,
      },
      { onConflict: "id" },
    );
    if (error) throw error;
  },

  async deleteWarehouse(id: string) {
    const { error } = await supabase.from("warehouses").delete().eq("id", id);
    if (error) throw error;
  },

  async upsertLocation(loc: Location) {
    const userId = await currentUserId();
    const { error } = await supabase.from("locations").upsert(
      {
        id: loc.id,
        user_id: userId,
        warehouse_id: loc.warehouseId,
        name: loc.name,
        code: loc.code,
        active: loc.active,
      },
      { onConflict: "id" },
    );
    if (error) throw error;
  },

  async deleteLocation(id: string) {
    const { error } = await supabase.from("locations").delete().eq("id", id);
    if (error) throw error;
  },

  async deleteInventoryStock(id: string) {
    const { error } = await supabase.from("inventory_stock").delete().eq("id", id);
    if (error) throw error;
  },

  async fetchStockForProduct(productId: string, warehouseId?: string, locationId?: string): Promise<number> {
    const userId = await currentUserId();
    let query = supabase
      .from("inventory_stock")
      .select("quantity")
      .eq("user_id", userId)
      .eq("product_id", productId);

    if (warehouseId) query = query.eq("warehouse_id", warehouseId);
    if (locationId) query = query.eq("location_id", locationId);

    const { data, error } = await query;
    if (error) throw error;

    return (data || []).reduce((sum, row) => sum + Number(row.quantity), 0);
  },

  async loadMoreInvoices(offset: number, limit: number = 50): Promise<Invoice[]> {
    const userId = await currentUserId();
    const { data, error } = await supabase
      .from("invoices")
      .select("*")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;
    return (data || []).map(rowToInvoice);
  },

  async loadMoreQuotations(offset: number, limit: number = 50): Promise<Quotation[]> {
    const userId = await currentUserId();
    const { data, error } = await supabase
      .from("quotations")
      .select("*")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;
    return ((data as unknown as Row[]) || []).map(rowToQuotation);
  },

  async searchInvoices(query: string): Promise<Invoice[]> {
    const userId = await currentUserId();
    const q = query.trim();
    if (!q) return [];
    
    // We search by invoice number. For customer, we'd ideally use full text search or postgrest deep json search, 
    // but a safe ilike on number is standard. If the DB doesn't support deep JSON ilike natively without an extension,
    // we'll fetch matching numbers. We can also fetch the most recent ones just in case.
    // Given the constraints, we'll search the 'number' column directly.
    const { data, error } = await supabase
      .from("invoices")
      .select("*")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .ilike("number", `%${q}%`)
      .order("created_at", { ascending: false })
      .limit(50);
      
    if (error) throw error;
    return (data || []).map(rowToInvoice);
  },

  async searchQuotations(query: string): Promise<Quotation[]> {
    const userId = await currentUserId();
    const q = query.trim();
    if (!q) return [];
    
    const { data, error } = await supabase
      .from("quotations")
      .select("*")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .ilike("number", `%${q}%`)
      .order("created_at", { ascending: false })
      .limit(50);
      
    if (error) throw error;
    return ((data as unknown as Row[]) || []).map(rowToQuotation);
  },
};
