import { toDate } from "./toDate";

export interface AccountingMetrics {
  saldoAnterior: number;
  facturacion: number;
  nd: number;
  nc: number;
  retencion: number;
  cobro: number;
  saldoActual: number;
}

const FECHA_BASE_2026 = new Date("2026-01-01T00:00:00");

/**
 * MOTOR CONTABLE CENTRAL LDDEC 1.1 - OPTIMIZADO
 * Calcula métricas contables consistentes para un cliente en un rango de fechas.
 * El saldo inicial 2026 es el ancla de toda la contabilidad.
 */
function classifyPaymentType(rawTipo: any): 'nd' | 'nc' | 'ret' | 'reverso' | 'cobro' {
  const norm = String(rawTipo || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (norm.includes("reverso")) return "reverso";
  if (norm.includes("debito") || norm === "saldo inicial") return "nd";
  if (norm.includes("retencion")) return "ret";
  if (norm.includes("credito") || norm.includes("descuento") || norm.includes("ajuste")) return "nc";
  return "cobro";
}

export function calculateClientAccountingMetrics(
  baseDebt: number,
  dateFrom: string,
  dateTo: string,
  invoices: any[],
  payments: any[],
  clientData?: any
): AccountingMetrics {
  const from = new Date(dateFrom + "T00:00:00");
  const to = new Date(dateTo + "T23:59:59.999");

  // ASEGURAR QUE EL FILTRO "DESDE" NUNCA SEA ANTERIOR A 2026 PARA ESTA LÓGICA
  const effectiveFrom = from < FECHA_BASE_2026 ? FECHA_BASE_2026 : from;

  let previousBilling = 0;
  let previousMovementsNet = 0; 

  let periodBilling = 0;
  let periodND = 0;
  let periodNC = 0;
  let periodRetencion = 0;
  let periodCobro = 0;

  // 1. Procesar Facturación (Solo 2026+)
  invoices.forEach(inv => {
    const d = toDate(inv.fechaFactura || inv.invoiceDate || inv.date || inv.createdAt);
    if (!d || d < FECHA_BASE_2026) return;

    const monto = Number(inv.totalFactura || inv.total || 0);

    if (d < effectiveFrom) {
      previousBilling += monto;
    } else if (d <= to) {
      periodBilling += monto;
    }
  });

  // 2. Procesar Movimientos de Facturas y Notas Directas (Payments)
  const filteredPayments = filterPaymentsByDate(payments, FECHA_BASE_2026, to);
  filteredPayments.forEach(p => {
    // IMPORTANTE: Los pagos a saldo inicial se procesan de forma exclusiva y autoritativa en el paso 3
    // a través de clientData.pagosSaldoInicial para evitar duplicaciones y respetar anulaciones.
    const isSI = p.origen === 'saldoInicial' || 
                 p.facturaId === 'INITIAL_BALANCE_2026' || 
                 p.numeroFactura === 'SALDO INICIAL 2026' || 
                 p.tipoTransaccion === 'PAGO_INICIAL';
    if (isSI) return;

    const monto = Number(p.monto || 0);
    const kind = classifyPaymentType(p.tipoTransaccion || p.tipo);
    const impact = (kind === 'nd' || kind === 'reverso') ? monto : -monto;

    const pDate = toDate(p.fechaTransaccion || p.fecha || p.createdAt);
    if (pDate && pDate < effectiveFrom) {
      previousMovementsNet += impact;
    } else {
      if (kind === 'reverso') periodCobro -= monto;
      else if (kind === 'cobro') periodCobro += monto;
      else if (kind === 'ret') periodRetencion += monto;
      else if (kind === 'nc') periodNC += monto;
      else if (kind === 'nd') periodND += monto;
    }
  });

  // 3. PROCESAR PAGOS Y AJUSTES DE SALDO INICIAL ESPECÍFICOS DEL CLIENTE (Solo 2026+)
  const pagosInicial = clientData?.pagosSaldoInicial || [];
  let siPaymentsBeforeFrom = 0;
  let siPaymentsDuringPeriod = 0;

  // Filter initial balance payments using helper from base 2026 onwards
  const filteredSI = filterPaymentsByDate(pagosInicial, FECHA_BASE_2026, to);
  filteredSI.forEach(p => {
    const monto = Number(p.monto || 0);
    const kind = classifyPaymentType(p.tipoTransaccion || p.tipo);
    const d = toDate(p.fechaTransaccion || p.fecha || p.createdAt);
    if (d && d < effectiveFrom) {
      if (kind === 'nd' || kind === 'reverso') {
        siPaymentsBeforeFrom -= monto;
      } else {
        siPaymentsBeforeFrom += monto;
      }
    } else {
      if (kind === 'reverso') siPaymentsDuringPeriod -= monto;
      else if (kind === 'cobro') siPaymentsDuringPeriod += monto;
      else if (kind === 'ret') periodRetencion += monto;
      else if (kind === 'nc') periodNC += monto;
      else if (kind === 'nd') periodND += monto;
    }
  });

  // Saldo Anterior = (Deuda Base 2026 - Pagos SI previos) + (Ventas previas - Pagos Facturas previos)
  const saldoAnteriorCalculado = baseDebt - siPaymentsBeforeFrom + previousBilling + previousMovementsNet;
  
  // Ajustar cobro del periodo con los pagos al saldo inicial que ocurrieron en el rango
  const finalPeriodCobro = periodCobro + siPaymentsDuringPeriod;

  const saldoActual = saldoAnteriorCalculado + periodBilling + periodND - periodNC - periodRetencion - finalPeriodCobro;

  return {
    saldoAnterior: saldoAnteriorCalculado,
    facturacion: periodBilling,
    nd: periodND,
    nc: periodNC,
    retencion: periodRetencion,
    cobro: finalPeriodCobro,
    saldoActual
  };
}

// Helper to filter payments by a date range inclusive
export function filterPaymentsByDate(payments: any[], fromDate: Date, toDateVal: Date): any[] {
  const from = fromDate instanceof Date ? fromDate : new Date(fromDate);
  const to = toDateVal instanceof Date ? toDateVal : new Date(toDateVal);
  return (payments || []).filter(p => {
    if (!p) return false;
    const isAnulado = Boolean(p.anulado) || p.estado === 'anulado' || p.estado === 'Anulado' || p.status === 'anulado';
    if (isAnulado) return false;
    const d = toDate(p.fechaTransaccion || p.fecha || p.createdAt);
    if (!d) return false;
    return d >= from && d <= to;
  });
}
