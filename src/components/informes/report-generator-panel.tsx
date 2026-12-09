"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import {
  FileText,
  TrendingUp,
  Loader2,
  Calendar as CalendarIcon,
  User,
  Users,
  Beaker
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { InventorySummaryReport } from "./inventory-summary-report";
import { StatementOfAccountsReport } from "./statement-of-accounts-report";
import { StatementOfAccountsDetailed } from "./statement-of-accounts-detailed";
import { EntriesVsBillingReport } from "./entries-vs-billing-report";
import { BillingVsCollectionsReport } from "./billing-vs-collections-report";
import { ManualWorksDetailedReport } from "./manual-works-detailed-report";
import { filterPaymentsByDate } from "@/lib/accounting-motor";
import { toDate } from "@/lib/toDate";
import { OperatorPayoutReport } from "./operator-payout-report";
import { BankMovementsReport } from "./bank-movements-report";
import { CollectionsDetailedReport } from "./collections-detailed-report";
import { EntriesDetailedReport } from "./entries-detailed-report";
import { OutputsDetailedReport } from "./outputs-detailed-report";
import { ChemicalMovementsDetailedReport } from "./chemical-movements-detailed-report";
import { SalesDetailedReport } from "./sales-detailed-report";
import { calculateInventorySummary } from "@/lib/inventoryEngine";
import { formatClientName } from "@/lib/format-name";
import { db } from "@/lib/firebase";
import { collection, getDocs, query, orderBy, where, Timestamp, limit, doc, onSnapshot } from "firebase/firestore";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format, parseISO, isValid } from "date-fns";
import { es } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { getTabCache, setTabCache, fetchTabOnce } from "@/lib/tab-session-cache";

const ALL_REPORT_TYPES = [
  "Resumen Operativo Mes a Mes",
  "Informe de Ingresos Detallado",
  "Informe de Salidas Detallado",
  "Informe de Ingresos vs. Facturación",
  "Informe de Facturación vs. Cobranzas",
  "Informe Detallado de Ventas (Libro de Ventas)",
  "Estado de Cuenta Semanal por Cliente",
  "Estado de Cuentas por Cliente a Fecha de Corte",
  "Informe Detallado de Cobranzas",
  "Informe de Movimientos Bancarios",
  "Informe Detallado de Manualidades",
  "Liquidación de Pagos a Operarios",
  "Informe Detallado de Movimientos Químicos"
];

const normalizeSustancia = (s: string) =>
  String(s || "").trim().toUpperCase().replace(/\s+/g, " ");

interface ReportGeneratorPanelProps {
  clients: any[];
  onClientsUpdated?: (clients: any[]) => void;
}

export function ReportGeneratorPanel({ clients, onClientsUpdated }: ReportGeneratorPanelProps) {
  const { toast } = useToast();
  const { user } = useAuth();

  const [loading, setLoading] = useState(false);
  const [reportGenerated, setReportGenerated] = useState(false);
  const [operators, setOperators] = useState<string[]>([]);
  const [chemicalList, setChemicals] = useState<string[]>([]);

  const [reportData, setReportData] = useState<any>({
    clients: [],
    entries: [],
    outputs: [],
    invoices: [],
    payments: [],
    manualidades: [],
    cuentas: [],
    bankTransactions: [],
    chemicalMovements: [],
    chemicalsStock: [],
    allEntries: [],
    allOutputs: [],
    allInvoices: []
  });

  const [isFromOpen, setIsFromOpen] = useState(false);
  const [isToOpen, setIsToOpen] = useState(false);

  // Determinar reportes permitidos por rol
  const reportTypes = useMemo(() => {
    if (!user) return [];
    const role = user.role;
    if (role === "admin" || role === "contador" || role === "financiero" || role === "socio" || role === "colaboradora") return ALL_REPORT_TYPES;
    if (role === "bodega") return ["Resumen Operativo Mes a Mes", "Informe de Ingresos Detallado", "Informe de Salidas Detallado"];
    if (role === "bodega_quimicos") return ["Informe Detallado de Movimientos Químicos"];
    if (role === "facturacion") return [
      "Informe de Ingresos vs. Facturación",
      "Informe Detallado de Ventas (Libro de Ventas)",
      "Informe de Salidas Detallado"
    ];
    if (role === "produccion") return ["Informe Detallado de Manualidades", "Liquidación de Pagos a Operarios", "Informe Detallado de Movimientos Químicos"];
    if (role === "banco") return ["Informe de Movimientos Bancarios"];
    return ["Resumen Operativo Mes a Mes"];
  }, [user]);

  const [filters, setFilters] = useState({
    type: "",
    dateFrom: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
    dateTo: new Date().toISOString().split('T')[0],
    clientId: "all",
    operatorName: "all",
    accountId: "all",
    chemicalId: "all"
  });

  // Sincronizar reporte por defecto cuando se cargan los permisos del usuario
  useEffect(() => {
    if (reportTypes.length > 0 && (!filters.type || !reportTypes.includes(filters.type))) {
      setFilters(prev => ({ ...prev, type: reportTypes[0] }));
      setReportGenerated(false);
    }
  }, [reportTypes, filters.type]);

  // Cargar catálogos dinámicos bajo demanda y con caché (solo cuando se selecciona el reporte que los usa; sin onSnapshot permanente)
  useEffect(() => {
    if (!db || !user) return;
    let cancelled = false;
    const TTL = 10 * 60 * 1000;

    if (filters.type === "Liquidación de Pagos a Operarios") {
      const cached = getTabCache<string[]>(user.uid, user.role, "informes:operators");
      if (cached) {
        setOperators(cached.data);
        if (Date.now() - cached.fetchedAt <= TTL) return;
      }
      fetchTabOnce(user.uid, user.role, "informes:operators", async () => {
        const snap = await getDocs(collection(db, "trabajadores_manualidades"));
        return snap.docs.map(d => String(d.data().nombre).toUpperCase()).sort();
      }).then((list) => {
        if (cancelled) return;
        setOperators(list);
        setTabCache(user.uid, user.role, "informes:operators", list);
      }).catch(() => {});
    } else if (filters.type.includes("Químicos")) {
      const cached = getTabCache<string[]>(user.uid, user.role, "informes:chemicals");
      if (cached) {
        setChemicals(cached.data);
        if (Date.now() - cached.fetchedAt <= TTL) return;
      }
      fetchTabOnce(user.uid, user.role, "informes:chemicals", async () => {
        const snap = await getDocs(collection(db, "quimicos_procesos_maestro"));
        return Array.from(new Set(snap.docs.map(d => normalizeSustancia(d.data().sustancia)))).sort();
      }).then((list) => {
        if (cancelled) return;
        setChemicals(list);
        setTabCache(user.uid, user.role, "informes:chemicals", list);
      }).catch(() => {});
    }

    return () => { cancelled = true; };
  }, [filters.type, user]);

  const handleGenerate = async () => {
    if (loading) return;
    if ((filters.type === "Estado de Cuenta Semanal por Cliente" || filters.type === "Estado de Cuenta Detallado (Formato Contable)") && filters.clientId === "all") {
      toast({ variant: "destructive", title: "Seleccione un socio industrial para generar el estado de cuenta." });
      return;
    }

    setLoading(true);
    setReportGenerated(false);

    try {
      const from = Timestamp.fromDate(new Date(filters.dateFrom + "T00:00:00"));
      const to = Timestamp.fromDate(new Date(filters.dateTo + "T23:59:59.999"));

      const data: any = {
        clients: [],
        entries: [],
        outputs: [],
        sampleOutputs: [],
        invoices: [],
        payments: [],
        manualidades: [],
        cuentas: [],
        bankTransactions: [],
        chemicalMovements: [],
        chemicalsStock: [],
        allEntries: [],
        allOutputs: [],
        allInvoices: []
      };

      // MOTOR DE CONSULTA SELECTIVO (Tolerante a esquemas legacy)
      const fromDate = from.toDate();
      const toDateObj = to.toDate();

      const typeLower = filters.type.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const isResumen = typeLower.includes("resumen operativo");
      const isIngresos = typeLower.includes("ingreso") || isResumen;
      const isSalidas = typeLower.includes("salida") || isResumen;
      const isFacturacion = typeLower.includes("factur") || typeLower.includes("venta") || typeLower.includes("cuenta") || typeLower.includes("cobranza") || isResumen;
      const isManualidades = typeLower.includes("manualidad") || typeLower.includes("operario");
      const isBancos = typeLower.includes("banc");
      const isQuimicos = typeLower.includes("quimic");

      const hasClientFilter = !typeLower.includes("operario") && !isQuimicos;

      // Recargar siempre clientes frescos desde Firestore en reportes contables para reflejar al instante pagosSaldoInicial y vínculos familiares
      let workingClients = clients;
      if (isFacturacion) {
        try {
          const cSnap = await getDocs(collection(db, "clients"));
          workingClients = cSnap.docs.map(d => ({ id: d.id, ...d.data() } as any)).sort((a, b) => {
            const nameA = (a.name || a.nombre || "").trim().toUpperCase();
            const nameB = (b.name || b.nombre || "").trim().toUpperCase();
            return nameA.localeCompare(nameB, "es", { sensitivity: "base" });
          });
          data.clients = workingClients;
          if (user) {
            setTabCache(user.uid, user.role, "informes:clients", workingClients);
          }
          onClientsUpdated?.(workingClients);
        } catch (errClients) {
          console.warn("Could not refresh clients for report:", errClients);
        }
      }

      const selectedClientObj = workingClients.find(c => c.id === filters.clientId);
      const normalizeStr = (s: any) => String(s ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
      const targetClientId = filters.clientId && filters.clientId !== "all" ? normalizeStr(filters.clientId) : "";
      
      const targetClientNames = selectedClientObj ? Array.from(new Set([
        selectedClientObj.name,
        selectedClientObj.nombre,
        `${selectedClientObj.firstName || ""} ${selectedClientObj.lastName || ""}`.trim(),
        `${selectedClientObj.lastName || ""} ${selectedClientObj.firstName || ""}`.trim(),
        formatClientName(selectedClientObj.name, selectedClientObj.firstName, selectedClientObj.lastName)
      ].filter(Boolean).map(normalizeStr))) : [];
      const targetClientName = targetClientNames[0] || "";

      // Miembros del grupo familiar para consolidación en reportes
      const rootTitularId = selectedClientObj?.parentClientId || selectedClientObj?.id || filters.clientId;
      const familyGroup = (filters.clientId && filters.clientId !== "all")
        ? workingClients.filter(c => c.id === rootTitularId || c.parentClientId === rootTitularId || (selectedClientObj?.parentClientId && c.id === selectedClientObj.parentClientId))
        : [];
      const familyGroupIds = Array.from(new Set(familyGroup.map(c => normalizeStr(c.id)).filter(Boolean)));
      const familyGroupNames = Array.from(new Set(familyGroup.flatMap(c => [
        c.name,
        c.nombre,
        `${c.firstName || ""} ${c.lastName || ""}`.trim(),
        `${c.lastName || ""} ${c.firstName || ""}`.trim(),
        formatClientName(c.name, c.firstName, c.lastName)
      ].filter(Boolean).map(normalizeStr))));

      const matchesClientFilter = (docItem: any): boolean => {
        if (!targetClientId && targetClientNames.length === 0) return true;

        // 1. Coincidencia por ID directo o miembros del grupo familiar
        const docClientId = normalizeStr(docItem.clientId || docItem.clienteId);
        if (docClientId) {
          if (familyGroupIds.length > 0 && familyGroupIds.includes(docClientId)) return true;
          if (docClientId === targetClientId) return true;
        }

        // 2. Coincidencia por nombres a nivel de documento
        const clientNames = [
          docItem.clienteNombre,
          docItem.cliente,
          docItem.clientName,
          docItem.socio,
          docItem.customer
        ].filter(Boolean).map(normalizeStr);

        if (familyGroupNames.some(fn => fn && clientNames.some(cn => cn.includes(fn) || fn.includes(cn)))) return true;
        if (targetClientNames.some(tn => tn && clientNames.some(cn => cn.includes(tn) || tn.includes(cn)))) return true;

        // 3. Arreglo de clientes contenidos (containedClientNames)
        if (Array.isArray(docItem.containedClientNames)) {
          if (docItem.containedClientNames.some((cn: any) => {
            const norm = normalizeStr(cn);
            if (familyGroupNames.some(fn => fn && (norm.includes(fn) || fn.includes(norm)))) return true;
            if (familyGroupIds.includes(norm)) return true;
            return targetClientNames.some(tn => tn && (norm.includes(tn) || tn.includes(norm))) || (targetClientId && norm === targetClientId);
          })) return true;
        }

        // 4. Lotes o ítems despachados individuales
        const subItems = Array.isArray(docItem.itemsDispatched) 
          ? docItem.itemsDispatched 
          : (Array.isArray(docItem.lotes) ? docItem.lotes : (Array.isArray(docItem.items) ? docItem.items : []));

        if (subItems.some((it: any) => {
          const itId = normalizeStr(it.clientId || it.clienteId);
          if (itId && (familyGroupIds.includes(itId) || itId === targetClientId || (targetClientName && itId === targetClientName))) return true;
          const itNames = [it.clientName, it.clienteNombre, it.cliente].filter(Boolean).map(normalizeStr);
          if (familyGroupNames.some(fn => fn && itNames.some(cn => cn.includes(fn) || fn.includes(cn)))) return true;
          return targetClientName && itNames.some(cn => cn.includes(targetClientName) || targetClientName.includes(cn));
        })) return true;

        return false;
      };

      if (isIngresos || isFacturacion) {
        const snap = await getDocs(collection(db, "entries"));
        let raw = snap.docs.map(d => ({ id: d.id, ...d.data() }));

        if (hasClientFilter && filters.clientId !== "all") {
          raw = raw.filter((d: any) => matchesClientFilter(d));
        }

        data.allEntries = raw;
        data.entries = raw.filter((d: any) => {
          const parsedDate = toDate(d.date || d.entryDate || d.createdAt || d.fecha);
          return parsedDate && parsedDate >= fromDate && parsedDate <= toDateObj;
        });
      }

      if (isSalidas) {
        const [snapOutputs, snapSalidas, snapMuestras] = await Promise.all([
          getDocs(collection(db, "outputs")),
          getDocs(collection(db, "salidas")),
          getDocs(collection(db, "muestras"))
        ]);

        let rawOutputs: any[] = [
          ...snapOutputs.docs.map(d => ({ id: d.id, ...d.data(), _sourceCollection: "outputs" })),
          ...snapSalidas.docs.map(d => ({ id: d.id, ...d.data(), _sourceCollection: "salidas" })),
          ...snapMuestras.docs.map(d => ({ id: d.id, ...d.data(), _sourceCollection: "muestras", isSample: true }))
        ];

        // De-duplicación limpia
        const seenOutputIds = new Set<string>();
        const uniqueOutputs = rawOutputs.filter(d => {
          const key = d.id || d.numeroSalida || d.numeroGuia;
          if (!key || seenOutputIds.has(key)) return false;
          seenOutputIds.add(key);
          return true;
        });

        // Exclusión estricta de documentos anulados
        const validOutputs = uniqueOutputs.filter(d => {
          const status = String(d.status || d.estado || "").toUpperCase();
          return status !== "ANULADO" && status !== "VOID";
        });

        // Filtrado por socio industrial si aplica
        let clientFilteredOutputs = validOutputs;
        if (hasClientFilter && filters.clientId !== "all") {
          clientFilteredOutputs = validOutputs.filter(d => matchesClientFilter(d));
        }

        data.allOutputs = clientFilteredOutputs;

        // Filtrado por rango de fechas
        const periodOutputs = clientFilteredOutputs.filter((d: any) => {
          const parsedDate = toDate(d.date || d.fechaSalida || d.fecha || d.createdAt || d.timestamp);
          return parsedDate && parsedDate >= fromDate && parsedDate <= toDateObj;
        });

        // Clasificación Producción vs Muestras
        const isSampleOutput = (d: any) => {
          if (d._sourceCollection === "muestras" || d.isSample === true) return true;
          const tipo = String(d.tipo || d.type || d.tipoSalida || "").toUpperCase();
          if (tipo.includes("MUESTRA") || tipo.includes("SAMPLE")) return true;
          const guia = String(d.numeroSalida || d.numeroGuia || d.numero || "").toUpperCase();
          if (guia.startsWith("MUE")) return true;
          return false;
        };

        data.outputs = periodOutputs.filter(d => !isSampleOutput(d));
        data.sampleOutputs = periodOutputs.filter(d => isSampleOutput(d));
      }

      if (isFacturacion) {
        const snap = await getDocs(collection(db, "facturas"));
        let raw = snap.docs.map(d => ({ id: d.id, ...d.data() }));

        if (hasClientFilter && filters.clientId !== "all") {
          raw = raw.filter((d: any) => {
            const cid = normalizeStr(d.clientId || d.clienteId);
            if (familyGroupIds.length > 0 && familyGroupIds.includes(cid)) return true;
            if (cid && cid === targetClientId) return true;
            const cnames = [d.clienteNombre, d.clientName, d.cliente, d.client].filter(Boolean).map(normalizeStr);
            if (familyGroupNames.some(fn => fn && cnames.some(cn => cn.includes(fn) || fn.includes(cn)))) return true;
            if (targetClientNames.some(tn => tn && cnames.some(cn => cn.includes(tn) || tn.includes(cn)))) return true;
            return false;
          });
        }

        data.allInvoices = raw;
        data.invoices = raw.filter((d: any) => {
          const parsedDate = toDate(d.fechaFactura || d.invoiceDate || d.date || d.createdAt || d.timestamp);
          return parsedDate && parsedDate >= fromDate && parsedDate <= toDateObj;
        });
        // Fetch payments dynamically from facturas and payments collection
        const allFacturaPayments = raw.flatMap((inv: any) => {
           const pagos = Array.isArray(inv.pagosYajustes) ? inv.pagosYajustes : (Array.isArray(inv.pagosAjustes) ? inv.pagosAjustes : []);
           return pagos.map((p: any) => ({
               ...p,
               clienteId: inv.clientId || inv.clienteId || "",
               clienteNombre: inv.clienteNombre || inv.clientName || "",
               facturaId: inv.id,
               numeroFactura: inv.numeroFactura || ""
           }));
        });

        let paymentsDocs: any[] = [];
        try {
          const pSnap = await getDocs(collection(db, "payments"));
          paymentsDocs = pSnap.docs.map(d => ({ id: d.id, ...d.data() }));
          if (hasClientFilter && filters.clientId !== "all") {
            paymentsDocs = paymentsDocs.filter((p: any) => {
              const cid = normalizeStr(p.clientId || p.clienteId);
              if (familyGroupIds.length > 0 && familyGroupIds.includes(cid)) return true;
              if (cid && cid === targetClientId) return true;
              const cnames = [p.clienteNombre, p.clientName, p.cliente, p.client].filter(Boolean).map(normalizeStr);
              if (familyGroupNames.some(fn => fn && cnames.some(cn => cn.includes(fn) || fn.includes(cn)))) return true;
              if (targetClientNames.some(tn => tn && cnames.some(cn => cn.includes(tn) || tn.includes(cn)))) return true;
              return false;
            });
          }
        } catch (e) {
          console.warn("Could not fetch payments collection:", e);
        }

        const uniquePaymentsMap = new Map<string, any>();
        allFacturaPayments.forEach((p: any) => {
          const isAnulado = Boolean(p.anulado) || p.estado === "anulado" || p.estado === "Anulado" || p.status === "anulado";
          if (isAnulado) return;
          const pDate = toDate(p.fechaTransaccion || p.fecha || p.createdAt);
          const key = p.id || `${pDate?.getTime() || 0}_${p.monto}_${p.tipoTransaccion || p.tipo}_${p.facturaId || ''}`;
          uniquePaymentsMap.set(key, p);
        });
        paymentsDocs.forEach((p: any) => {
          const isAnulado = Boolean(p.anulado) || p.estado === "anulado" || p.estado === "Anulado" || p.status === "anulado";
          if (isAnulado) return;
          // Excluir pagos de saldo inicial porque su única fuente autoritativa es client.pagosSaldoInicial
          const isSI = p.origen === "saldoInicial" || 
                       p.facturaId === "INITIAL_BALANCE_2026" || 
                       p.numeroFactura === "SALDO INICIAL 2026" || 
                       p.tipoTransaccion === "PAGO_INICIAL";
          if (isSI) return;

          const pDate = toDate(p.fechaTransaccion || p.fecha || p.createdAt);
          const key = p.id || `${pDate?.getTime() || 0}_${p.monto}_${p.tipoTransaccion || p.tipo}_${p.numeroFactura || p.facturaId || ''}`;
          if (!uniquePaymentsMap.has(key)) {
            uniquePaymentsMap.set(key, p);
          }
        });

        const allPayments = Array.from(uniquePaymentsMap.values());
        data.payments = filterPaymentsByDate(allPayments, new Date("2026-01-01T00:00:00"), toDateObj);

      }

      if (isManualidades) {
        const isOperatorPayout = filters.type === "Liquidación de Pagos a Operarios";
        // 1. Consulta limpia a Firestore: Liquidación de Operarios solo incluye Aprobado Final (verificado en cuaderno)
        const q = isOperatorPayout
          ? query(collection(db, "manualidades"), where("estado", "==", "aprobado_final"))
          : query(collection(db, "manualidades"), where("estado", "in", ["aprobado", "aprobado_final"]));
        const snap = await getDocs(q);
        let allManualidades = snap.docs.map(d => ({ id: d.id, ...d.data() }));

        if (hasClientFilter && filters.clientId !== "all") {
          allManualidades = allManualidades.filter((d: any) => d.clienteId === filters.clientId || d.clientId === filters.clientId);
        }

        // 2. Filtrado local por fechas en el cliente (JavaScript)
        data.manualidades = allManualidades.filter((work: any) => {
          const fechaStr = work.fecha || work.fechaStr || "";

          // Si el campo fecha viene en formato texto "DD/MM/YYYY", lo separamos y convertimos
          if (typeof fechaStr === "string" && /^\d{2}\/\d{2}\/\d{4}$/.test(fechaStr)) {
            const [day, month, year] = fechaStr.split("/");
            // Crear objeto Date nativo de JS (mediodía para evitar desfases de zona horaria)
            const workDate = new Date(parseInt(year), parseInt(month) - 1, parseInt(day), 12, 0, 0);
            return workDate >= fromDate && workDate <= toDateObj;
          }

          // Fallback para Timestamps u otros formatos
          const d = toDate(work.fecha || work.fechaStr || work.workDate || work.createdAt);
          return d && d >= fromDate && d <= toDateObj;
        });
      }

      if (filters.type === "Informe de Movimientos Bancarios") {
        const accSnap = await getDocs(collection(db, "cuentas_bancarias"));
        data.cuentas = accSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        const allTxs: any[] = [];
        for (const acc of data.cuentas) {
          const tSnap = await getDocs(query(collection(db, "cuentas_bancarias", acc.id, "transacciones"), where("fecha", ">=", from), where("fecha", "<=", to)));
          tSnap.docs.forEach(d => allTxs.push({ id: d.id, accountId: acc.id, ...d.data() }));
        }
        data.bankTransactions = allTxs;
      }

      if (filters.type === "Informe Detallado de Movimientos Químicos") {
        const qKardex = query(collection(db, "quimicos_kardex"), where("fecha", ">=", from), where("fecha", "<=", to));
        const [snapKardex, stockSnap] = await Promise.all([
          getDocs(qKardex),
          getDocs(collection(db, "quimicos_stock"))
        ]);
        data.chemicalMovements = snapKardex.docs.map(d => ({ id: d.id, ...d.data() }));
        data.chemicalsStock = stockSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      }

      setReportData(data);
      setReportGenerated(true);
      toast({ title: "Informe Generado con éxito" });
    } catch (e) {
      console.error(e);
      toast({ variant: "destructive", title: "Error al generar reporte" });
    } finally {
      setLoading(false);
    }
  };

  const inventoryMetrics = useMemo(() => {
    if (!reportGenerated || filters.type !== "Resumen Operativo Mes a Mes") return null;
    return calculateInventorySummary(reportData.allEntries || [], reportData.allOutputs || [], reportData.allInvoices || [], filters.dateFrom, filters.dateTo);
  }, [reportData, filters, reportGenerated]);

  const dateFromObj = filters.dateFrom ? parseISO(filters.dateFrom) : undefined;
  const dateToObj = filters.dateTo ? parseISO(filters.dateTo) : undefined;

  return (
    <div className="space-y-10">
      <div className="bg-card p-4 sm:p-6 md:p-10 rounded-2xl sm:rounded-[2.5rem] border border-border shadow-premium space-y-6 sm:space-y-8 print:hidden">
        <h2 className="text-2xl font-black uppercase tracking-tight">Filtros de Reporte</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          <div className="space-y-2">
            <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">1. Tipo de Informe</Label>
            <Select value={filters.type} onValueChange={(v) => { setFilters({ ...filters, type: v }); setReportGenerated(false); }}>
              <SelectTrigger className="erp-input h-12 font-bold"><SelectValue placeholder="Seleccione un informe" /></SelectTrigger>
              <SelectContent className="rounded-2xl shadow-2xl">
                {reportTypes.map(t => <SelectItem key={t} value={t} className="text-xs uppercase font-bold">{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">2. Rango de Fechas</Label>
            <div className="grid grid-cols-1 sm:flex gap-2">
              <Popover open={isFromOpen} onOpenChange={setIsFromOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="erp-input h-12 text-xs font-bold flex-1 justify-start px-3">
                    <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
                    {dateFromObj && isValid(dateFromObj) ? format(dateFromObj, "dd/MM/yyyy") : "Desde"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0 rounded-2xl overflow-hidden border-none shadow-2xl z-[100]" align="start">
                  <Calendar mode="single" selected={dateFromObj} onSelect={(d) => { setFilters({ ...filters, dateFrom: d ? format(d, "yyyy-MM-dd") : "" }); setIsFromOpen(false); }} locale={es} initialFocus />
                </PopoverContent>
              </Popover>
              <Popover open={isToOpen} onOpenChange={setIsToOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="erp-input h-12 text-xs font-bold flex-1 justify-start px-3">
                    <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
                    {dateToObj && isValid(dateToObj) ? format(dateToObj, "dd/MM/yyyy") : "Hasta"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0 rounded-2xl overflow-hidden border-none shadow-2xl z-[100]" align="end">
                  <Calendar mode="single" selected={dateToObj} onSelect={(d) => { setFilters({ ...filters, dateTo: d ? format(d, "yyyy-MM-dd") : "" }); setIsToOpen(false); }} locale={es} initialFocus />
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">
              {filters.type === "Liquidación de Pagos a Operarios" ? "3. Operario" : (filters.type.includes("Químicos") ? "3. Sustancia" : "3. Socio Industrial")}
            </Label>
            {filters.type === "Liquidación de Pagos a Operarios" ? (
              <Select value={filters.operatorName} onValueChange={(v) => setFilters({ ...filters, operatorName: v })}>
                <SelectTrigger className="erp-input h-12 font-bold"><SelectValue placeholder="Todos" /></SelectTrigger>
                <SelectContent className="rounded-2xl max-h-[300px]">
                  <SelectItem value="all">TODOS LOS OPERARIOS</SelectItem>
                  {operators.map(op => <SelectItem key={op} value={op}>{op}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : filters.type.includes("Químicos") ? (
              <Select value={filters.chemicalId} onValueChange={(v) => setFilters({ ...filters, chemicalId: v })}>
                <SelectTrigger className="erp-input h-12 font-bold"><SelectValue placeholder="Todas" /></SelectTrigger>
                <SelectContent className="rounded-2xl max-h-[300px]">
                  <SelectItem value="all">TODOS LOS INSUMOS</SelectItem>
                  {chemicalList.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : (
              <Select value={filters.clientId} onValueChange={(v) => setFilters({ ...filters, clientId: v })}>
                <SelectTrigger className="erp-input h-12 font-bold"><SelectValue placeholder="Todos" /></SelectTrigger>
                <SelectContent className="rounded-2xl max-h-[300px]">
                  <SelectItem value="all">TODOS LOS CLIENTES</SelectItem>
                  {clients.map(c => <SelectItem key={c.id} value={c.id}>{(c.name || c.nombre || "").toUpperCase()}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
        <div className="flex justify-end pt-4 border-t border-border/50">
          <Button onClick={handleGenerate} disabled={loading} className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-white font-black uppercase tracking-[0.15em] sm:tracking-[0.2em] px-6 sm:px-14 min-h-[44px] h-12 sm:h-14 rounded-2xl shadow-xl shadow-primary/20 transition-all active:scale-95 group">
            {loading ? <Loader2 className="h-5 w-5 animate-spin mr-3" /> : <TrendingUp className="h-5 w-5 mr-3 group-hover:scale-110 transition-transform" />}
            Consultar y Generar
          </Button>
        </div>
      </div>

      {reportGenerated && (
        <div className="animate-in slide-in-from-bottom-4 duration-500">
          {filters.type === "Resumen Operativo Mes a Mes" && inventoryMetrics && (
            <InventorySummaryReport 
              metrics={inventoryMetrics} 
              dateFrom={filters.dateFrom} 
              dateTo={filters.dateTo} 
              allEntries={reportData.allEntries || []}
              allOutputs={reportData.allOutputs || []}
              allInvoices={reportData.allInvoices || []}
            />
          )}
          {filters.type === "Informe de Ingresos Detallado" && <EntriesDetailedReport entries={reportData.entries} dateFrom={filters.dateFrom} dateTo={filters.dateTo} />}
          {filters.type === "Informe de Salidas Detallado" && (
            <OutputsDetailedReport 
              prodOutputs={reportData.outputs || []} 
              sampleOutputs={reportData.sampleOutputs || []} 
              totals={{ prodPrendas: 0, samplePrendas: 0, totalGeneral: 0 }} 
              dateFrom={filters.dateFrom} 
              dateTo={filters.dateTo} 
            />
          )}
          {filters.type === "Informe Detallado de Ventas (Libro de Ventas)" && <SalesDetailedReport invoices={reportData.invoices} dateFrom={filters.dateFrom} dateTo={filters.dateTo} />}
          {filters.type === "Informe de Ingresos vs. Facturación" && <EntriesVsBillingReport entries={reportData.entries} invoices={reportData.allInvoices || reportData.invoices} dateFrom={filters.dateFrom} dateTo={filters.dateTo} clientId={filters.clientId} />}
          {filters.type === "Informe de Facturación vs. Cobranzas" && <BillingVsCollectionsReport entries={reportData.allEntries || reportData.entries} invoices={reportData.allInvoices || reportData.invoices} payments={reportData.payments} dateFrom={filters.dateFrom} dateTo={filters.dateTo} />}
          {filters.type === "Informe Detallado de Manualidades" && <ManualWorksDetailedReport manualWorks={reportData.manualidades} dateFrom={filters.dateFrom} dateTo={filters.dateTo} />}
          {filters.type === "Liquidación de Pagos a Operarios" && <OperatorPayoutReport manualWorks={reportData.manualidades} dateFrom={filters.dateFrom} dateTo={filters.dateTo} selectedOperator={filters.operatorName} />}
          {filters.type === "Informe Detallado de Movimientos Químicos" && <ChemicalMovementsDetailedReport movements={reportData.chemicalMovements} chemicals={reportData.chemicalsStock} dateFrom={filters.dateFrom} dateTo={filters.dateTo} selectedSubstance={filters.chemicalId} />}
          {filters.type === "Informe de Movimientos Bancarios" && <BankMovementsReport accounts={reportData.cuentas} transactions={reportData.bankTransactions} dateFrom={filters.dateFrom} dateTo={filters.dateTo} />}
          {filters.type === "Estado de Cuentas por Cliente a Fecha de Corte" && (() => {
            const activeClients = (reportData.clients && reportData.clients.length > 0) ? reportData.clients : clients;
            return (
              <StatementOfAccountsReport 
                clients={filters.clientId === "all" ? activeClients : activeClients.filter((c: any) => {
                  if (c.id === filters.clientId) return true;
                  const target = activeClients.find((cl: any) => cl.id === filters.clientId);
                  if (!target) return false;
                  const rootId = target.parentClientId || target.id;
                  return c.id === rootId || c.parentClientId === rootId || (target.parentClientId && c.id === target.parentClientId);
                })} 
                invoices={reportData.allInvoices || reportData.invoices} 
                payments={reportData.payments} 
                dateFrom={filters.dateFrom} 
                dateTo={filters.dateTo} 
              />
            );
          })()}
          {(filters.type === "Estado de Cuenta Semanal por Cliente" || filters.type === "Estado de Cuenta Detallado (Formato Contable)") && (() => {
            const activeClients = (reportData.clients && reportData.clients.length > 0) ? reportData.clients : clients;
            return (
              <StatementOfAccountsDetailed 
                client={activeClients.find((c: any) => c.id === filters.clientId) || {}} 
                clients={activeClients}
                invoices={reportData.allInvoices || reportData.invoices} 
                payments={reportData.payments}
                dateFrom={filters.dateFrom} 
                dateTo={filters.dateTo} 
                onSelectClient={(cId) => setFilters(prev => ({ ...prev, clientId: cId }))}
              />
            );
          })()}
          {filters.type === "Informe Detallado de Cobranzas" && (() => {
            const activeClients = (reportData.clients && reportData.clients.length > 0) ? reportData.clients : clients;
            const target = filters.clientId === "all" ? null : activeClients.find((c: any) => c.id === filters.clientId);
            const rootId = target ? (target.parentClientId || target.id) : "";
            const famIds = target
              ? activeClients
                  .filter((c: any) => c.id === rootId || c.parentClientId === rootId || (target.parentClientId && c.id === target.parentClientId))
                  .map((c: any) => c.id)
              : [];
            const siMovs = activeClients.flatMap((c: any) => {
              const arr = Array.isArray(c.pagosSaldoInicial) ? c.pagosSaldoInicial : [];
              return arr.map((p: any) => ({
                ...p,
                clientId: c.id,
                clienteId: c.id,
                clienteNombre: c.name || c.nombre || "Socio",
                numeroFactura: "SALDO INICIAL 2026"
              }));
            });
            return (
              <CollectionsDetailedReport
                collections={[...(reportData.payments || []), ...siMovs, ...(reportData.allInvoices || reportData.invoices || [])]}
                dateFrom={filters.dateFrom}
                dateTo={filters.dateTo}
                client={target}
                familyClientIds={famIds}
              />
            );
          })()}
        </div>
      )}
    </div>
  );
}
