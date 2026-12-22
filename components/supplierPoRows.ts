// v1.0001356: the Supplier PO list of Finance > Supplier Reporting, moved here unchanged from FinanceModule.tsx (supplierPOsList)
// so the Finance Dashboard supplier pie reads the very same rows, paid amounts and balances as the list a slice opens.
import { plainText, numOf } from '../utils';
import { isTakenFromStockEntry, ownRowAllocIndex, heldAwayQty, partStatusAP } from '../shared/allocHeld';
import { compTaxPctAP, supplierAllocViewAP, viewAllocationsOfAP } from '../shared/arap';
import { OrderStatus } from '../types';

const NOT_ISSUED_PO_STATUSES = ['CANCELLED', 'NEW', 'PENDING_OFFER', 'RFP_SENT', 'AWARDED'];
// same test as FinanceModule.tsx isKeptPo
const isKeptPo = (c: any) => Boolean(c && c.poNumber && (c.keptOnOrderCancel || c.keptOnPoRevert || c.lastAction === 'KEPT_ON_ORDER_CANCEL') && !NOT_ISSUED_PO_STATUSES.includes(String(c.status || '').toUpperCase()));

export const buildSupplierPoRows = (orders: any[], suppliers: any[], supplierPayments: any[]) => {
  const allocView = supplierAllocViewAP((orders || []) as any[], (supplierPayments || []) as any[]); // v1.0001341 round 2 (ERP-1341-F1)
  const posMap = new Map<string, {
    id: string;
    orderId: string;
    orderNumber: string;
    customerReferenceNumber: string;
    customerName: string;
    supplierId: string;
    supplierName: string;
    poNumber: string;
    components: any[];
    netValue: number;
    taxAmount: number;
    grossTotal: number;
    totalOrderedQty: number;
    totalReceivedQty: number;
    receivedComponentsCount: number;
    totalComponentsCount: number;
    receiptStatus: 'ALL_RECEIVED' | 'PARTIALLY_RECEIVED' | 'PENDING_DELIVERY';
    paidAmount: number;
    balanceDue: number;
    isOverpaid: boolean;
    isSettled: boolean;
    payments: any[];
    isExtension?: boolean;
    paidUnreceivedQty?: number;
    paidUnreceivedValue?: number;
    isKept?: boolean;
    isKeptRevert?: boolean;
  }>();

  // v1.0001219 (validator pass 4, item 3): a supplier PO that an order cancel kept because the supplier delivered on it is listed too
  // (read-only), isKeptPo (module level, shared with the AP master table since v1.0001332 round 2)
  const allocOwnRows = ownRowAllocIndex(orders || []); // ERP-ALLOC-DUPBLOCK
  (orders || []).forEach(o => {
    const rejected = o.status === OrderStatus.REJECTED;
    const lineGroups: { it: any; comps: any[] }[] = (o.items || []).map(it => ({ it, comps: (it.components || []).filter((c: any) => !rejected || isKeptPo(c)) }));
    const keptOff = ((o as any).keptSupplierPos || []).filter((c: any) => isKeptPo(c));
    if (keptOff.length) lineGroups.push({ it: { description: keptOff[0].keptFromItemDescription || '' }, comps: keptOff });
    lineGroups.forEach(({ it, comps }) => {
      comps.forEach((c: any) => {
        if (!c.supplierId && !c.supplierName) return;
        const rowStatus = partStatusAP(allocOwnRows, o, c); // v1.0001341 round 3 (ERP-1341-R3): an older used-up stock part reads DEPLETED (filter and row)
        if (['CANCELLED', 'NEW', 'PENDING_OFFER', 'RFP_SENT', 'AWARDED'].includes(rowStatus)) return;
        // ERP-ALLOC-DUPBLOCK: goods allocated out of RECEIVED stock are no purchase of this order (the server AP, supplier ledger and
        // supplier payments never count them); the PO stays with the stock part, which counts them through heldAwayQty below
        if (isTakenFromStockEntry(c)) return;
        const kept = isKeptPo(c);

        // second gap fix (sweep): a stored supplier name or PO number that is not text (object, number) is read through plainText
        // (an object blanked Finance at sign-in, a number threw on .trim); stored text reads exactly as before
        const cSupName = plainText(c.supplierName);
        const sId = c.supplierId || (suppliers || []).find(s => cSupName !== '' && s.name?.trim().toLowerCase() === cSupName.trim().toLowerCase())?.id || 'unknown';
        const sName = cSupName || (suppliers || []).find(s => s.id === c.supplierId)?.name || 'Unknown Supplier';
        const poNum = plainText(c.poNumber).trim() || 'NO_PO';
        // v1.0001340 (ERP-1340-F1): the delivered part a PO revert kept is its own read-only row (the live parts of that PO keep their actions)
        const groupKey = `${o.id}__${sId}__${poNum}${c.keptOnPoRevert ? '__kept_rv' : ''}`;

        // ERP-ALLOC-DUPBLOCK: a stock part's PO also holds the units allocated away from it as received stock (0 for a part never allocated)
        const heldAway = heldAwayQty(allocOwnRows, o, c);
        const poQty = numOf(c.quantity) + heldAway;
        const net = poQty * numOf(c.unitCost); // second gap fix (sweep): text figures read as numbers or 0, never added as text
        const taxRate = compTaxPctAP(c, 0); // same reading as before (missing 14, null 0, unreadable 0), now from one shared place
        const tax = net * (taxRate / 100);
        const gross = net + tax;
        const recQty = kept ? numOf(c.quantity) : numOf(c.receivedQty);
        const isRec = kept || c.status === 'RECEIVED' || c.status === 'STOCKED' || (recQty >= poQty && poQty > 0);
        const itemDesc = plainText((c as any).keptFromItemDescription) || plainText(it.description); // gap fix: stored text only

        if (!posMap.has(groupKey)) {
          posMap.set(groupKey, {
            id: groupKey,
            orderId: o.id,
            orderNumber: o.internalOrderNumber,
            customerReferenceNumber: o.customerReferenceNumber || o.internalOrderNumber,
            customerName: o.customerName,
            supplierId: sId,
            supplierName: sName,
            poNumber: poNum === 'NO_PO' ? 'N/A' : poNum,
            components: [],
            netValue: 0,
            taxAmount: 0,
            grossTotal: 0,
            totalOrderedQty: 0,
            totalReceivedQty: 0,
            receivedComponentsCount: 0,
            totalComponentsCount: 0,
            receiptStatus: 'PENDING_DELIVERY',
            paidAmount: 0,
            balanceDue: 0,
            isOverpaid: false,
            isSettled: false,
            payments: [],
            isExtension: false,
            paidUnreceivedQty: 0,
            paidUnreceivedValue: 0,
            isKept: false
          });
        }

        const po = posMap.get(groupKey)!;
        if (kept) po.isKept = true;
        if (kept && c.keptOnPoRevert) po.isKeptRevert = true;
        po.components.push({
          ...c,
          ...(rowStatus !== c.status ? { status: rowStatus } : {}),
          parentItemDesc: itemDesc,
          netCost: net,
          taxRate,
          taxAmount: tax,
          grossCost: gross,
          receivedQty: recQty,
          isReceived: isRec,
          ...(heldAway > 0 ? { allocPoQty: poQty, heldAwayQty: heldAway } : {}) // ERP-ALLOC-DUPBLOCK: the row shows the PO quantity
        });
        po.netValue += net;
        po.taxAmount += tax;
        po.grossTotal += gross;
        po.totalOrderedQty += poQty;
        po.totalReceivedQty += recQty;
        po.totalComponentsCount += 1;
        if (isRec) po.receivedComponentsCount += 1;
      });
    });
  });

  // Compute fulfillment status and allocate payments per PO
  return Array.from(posMap.values()).map(po => {
    // 1. Receipt status
    if (po.totalComponentsCount > 0 && po.receivedComponentsCount === po.totalComponentsCount) {
      po.receiptStatus = 'ALL_RECEIVED';
    } else if (po.totalReceivedQty >= po.totalOrderedQty && po.totalOrderedQty > 0) {
      po.receiptStatus = 'ALL_RECEIVED';
    } else if (po.totalReceivedQty > 0 || po.receivedComponentsCount > 0) {
      po.receiptStatus = 'PARTIALLY_RECEIVED';
    } else {
      po.receiptStatus = 'PENDING_DELIVERY';
    }

    // 2. Payments & Allocations
    // v1.0001341 round 2 (ERP-1341-F1): the payments' allocations as they count (shared/arap.js supplierAllocViewAP, as the AP and the
    // supplier ledger read them: money on an entry taken from stock counts on its stock part, a paid stock PO covers its in-transit entries)
    const compIds = new Set(po.components.map(c => String(c.id)));
    let paid = 0;
    const matchedPayments: any[] = [];

    (supplierPayments || []).forEach(sp => {
      const matchesSupplier = sp.supplierId === po.supplierId || sp.supplierName?.toLowerCase() === po.supplierName.toLowerCase();
      if (!matchesSupplier) return;

      let allocSum = 0;
      const spAllocs = viewAllocationsOfAP(allocView, sp);
      spAllocs.forEach((a: any) => {
        if (compIds.has(String(a.componentId))) {
          allocSum += numOf(a.amount); // odd-tax fix: added as a number, never joined as text
        }
      });

      if (allocSum > 0) {
        paid += allocSum;
        matchedPayments.push({
          ...sp,
          allocatedToThisPo: allocSum,
          viewAllocations: spAllocs
        });
      } else if ((!sp.allocations || sp.allocations.length === 0) && sp.orderId === po.orderId && (sp.poNumber === po.poNumber || po.poNumber === 'N/A')) {
        paid += numOf(sp.amount); // odd-tax fix
        matchedPayments.push({
          ...sp,
          allocatedToThisPo: sp.amount
        });
      }
    });

    po.paidAmount = Math.round(paid * 100) / 100;
    po.balanceDue = Math.max(0, Math.round((po.grossTotal - po.paidAmount) * 100) / 100);
    po.isSettled = po.grossTotal > 0 && po.paidAmount >= po.grossTotal - 0.05;
    po.isOverpaid = po.paidAmount > po.grossTotal + 0.05;
    po.payments = matchedPayments;

    // 3. PO Extension & Paid-Unreceived Qty tracking
    po.isExtension = po.components.some((c: any) => c.isExtension);

    // Compute allocated paid amount and paid-unreceived qty for each component
    po.components.forEach((c: any) => {
      let compPaid = 0;
      (matchedPayments || []).forEach(sp => {
        (sp.viewAllocations || sp.allocations || []).forEach((a: any) => { // v1.0001341 round 2: as they count
          if (String(a.componentId) === String(c.id)) compPaid += numOf(a.amount); // odd-tax fix
        });
      });
      if (compPaid === 0 && po.components.length === 1) {
        compPaid = po.paidAmount;
      }
      c.allocatedPaidAmount = Math.round(compPaid * 100) / 100;
      const grossUnitCost = numOf(c.unitCost) * (1 + ((c.taxRate !== undefined ? c.taxRate : 14) / 100)); // odd-tax fix: object cost = 0
      const paidUnits = grossUnitCost > 0 ? (compPaid / grossUnitCost) : 0;
      c.paidUnits = Math.round(paidUnits * 1000) / 1000;
      const recQty = c.receivedQty || 0;
      const compPaidUnrecQty = Math.max(0, Math.round((c.paidUnits - recQty) * 1000) / 1000);
      c.paidUnreceivedQty = compPaidUnrecQty;
      c.paidUnreceivedValue = Math.round(compPaidUnrecQty * grossUnitCost * 100) / 100;
    });

    po.paidUnreceivedQty = Math.round(po.components.reduce((sum: number, c: any) => sum + (c.paidUnreceivedQty || 0), 0) * 1000) / 1000;
    po.paidUnreceivedValue = Math.round(po.components.reduce((sum: number, c: any) => sum + (c.paidUnreceivedValue || 0), 0) * 100) / 100;

    return po;
  }).sort((a, b) => b.orderNumber.localeCompare(a.orderNumber));

};

// v1.0001356: Finance Dashboard supplier pie. One slice per supplier PO row of the list above, first match wins:
// paid (the list's isSettled) -> overdue (still owed more than SUPPLIER_PAYMENT_DAYS days after the PO was fully received) -> not due
// (still owed, not received yet or received within the days). Paid shows the PO value (gross), the other slices the balance still owed.
// Received date: the latest receivedAt of the PO's parts (stamped once by the server, server.js stampPoReceivedAt); a part saved before
// v1.0001356 and not stamped yet reads its statusUpdatedAt until the next save fixes it.
export type SupplierSliceKey = 'paid' | 'overdue' | 'not_due';
export const SUPPLIER_PAYMENT_DAYS = 30;
type SupplierPoRow = ReturnType<typeof buildSupplierPoRows>[number];
export const supplierPoReceivedAt = (po: SupplierPoRow): number | null => {
  if (po.receiptStatus !== 'ALL_RECEIVED') return null;
  let latest: number | null = null;
  po.components.forEach((c: any) => {
    const t = Date.parse(c.receivedAt || c.statusUpdatedAt || '');
    if (Number.isFinite(t) && (latest === null || t > latest)) latest = t;
  });
  return latest;
};
export const supplierPoSlice = (po: SupplierPoRow, now: number): SupplierSliceKey => {
  if (po.isSettled) return 'paid';
  const at = supplierPoReceivedAt(po);
  if (at !== null && po.balanceDue > 0.004 && (now - at) / (1000 * 60 * 60 * 24) > SUPPLIER_PAYMENT_DAYS) return 'overdue';
  return 'not_due';
};
export const supplierPieSlices = (rows: SupplierPoRow[], now: number) => {
  const slices: Record<SupplierSliceKey, { count: number; amount: number; poIds: string[] }> = {
    paid: { count: 0, amount: 0, poIds: [] }, overdue: { count: 0, amount: 0, poIds: [] }, not_due: { count: 0, amount: 0, poIds: [] },
  };
  rows.forEach(po => {
    if (!(po.grossTotal > 0.004)) return; // a PO with no value has nothing to pay
    const k = supplierPoSlice(po, now);
    slices[k].count += 1;
    slices[k].amount += k === 'paid' ? po.grossTotal : po.balanceDue;
    slices[k].poIds.push(po.id);
  });
  (Object.keys(slices) as SupplierSliceKey[]).forEach(k => { slices[k].amount = Math.round(slices[k].amount * 100) / 100; });
  return slices;
};
