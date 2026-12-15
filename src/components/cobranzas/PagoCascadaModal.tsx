"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import {
  Sparkles,
  Layers,
  ArrowDownRight,
  CheckCircle2,
  Calendar as CalendarIcon,
  DollarSign,
  Wallet,
  FileMinus,
  FilePlus2,
  Users,
  Loader2,
  AlertTriangle,
  Info
} from "lucide-react";
import { db } from "@/lib/firebase";
import {
  collection,
  doc,
  writeBatch,
  serverTimestamp,
  Timestamp,
  getDoc
} from "firebase/firestore";
import { toDate } from "@/lib/toDate";
import { formatClientName } from "@/lib/format-name";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { format, endOfMonth, isValid } from "date-fns";
import { es } from "date-fns/locale";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";

const FECHA_BASE_2026 = new Date("2026-01-01T00:00:00");

interface PagoCascadaModalProps {
  isOpen: boolean;
  onClose: () => void;
  client: any;
  allClients?: any[];
  invoices: any[];
  familyGroup?: any[];
  isConsolidatedDefault?: boolean;
  onSuccess?: () => void;
}

const MONTHS = [
  { id: "01", name: "Enero" },
  { id: "02", name: "Febrero" },
  { id: "03", name: "Marzo" },
  { id: "04", name: "Abril" },
  { id: "05", name: "Mayo" },
  { id: "06", name: "Junio" },
  { id: "07", name: "Julio" },
  { id: "08", name: "Agosto" },
  { id: "09", name: "Septiembre" },
  { id: "10", name: "Octubre" },
  { id: "11", name: "Noviembre" },
  { id: "12", name: "Diciembre" }
];

const TIPOS_TRANSACCION = [
  { value: "Pago", label: "Pago Ordinario", icon: Wallet },
  { value: "Nota de Crédito", label: "Nota de Crédito", icon: FileMinus },
  { value: "Nota de Débito", label: "Nota de Débito", icon: FilePlus2 },
  { value: "Retención", label: "Retención de Impuestos", icon: Layers },
  { value: "Descuento Pronto Pago", label: "Descuento Pronto Pago", icon: Sparkles },
  { value: "Otro Ajuste", label: "Otro Ajuste a Favor", icon: Layers }
];

const METODOS_PAGO = [
  "Efectivo",
  "Transferencia",
  "Cheque",
  "Tarjeta"
];

export function PagoCascadaModal({
  isOpen,
  onClose,
  client,
  allClients = [],
  invoices = [],
  familyGroup = [],
  isConsolidatedDefault = true,
  onSuccess
}: PagoCascadaModalProps) {
  const { user } = useAuth();
  const { toast } = useToast();

  const _nowInit = new Date();
  const _initYear = _nowInit >= FECHA_BASE_2026 ? String(Math.min(2027, _nowInit.getFullYear())) : "2026";
  const _initMonth = _nowInit >= FECHA_BASE_2026 ? String(_nowInit.getMonth() + 1).padStart(2, "0") : "01";

  const [selectedYear, setSelectedYear] = useState<string>(_initYear);
  const [selectedMonth, setSelectedMonth] = useState<string>(_initMonth);
  const [fechaPago, setFechaPago] = useState<Date>(() => {
    const dt = endOfMonth(new Date(parseInt(_initYear, 10), parseInt(_initMonth, 10) - 1, 1));
    dt.setHours(12, 0, 0, 0);
    return dt;
  });
  const [isFechaPickerOpen, setIsFechaPickerOpen] = useState(false);

  const [tipoTransaccion, setTipoTransaccion] = useState<string>("Pago");
  const [montoTotalInput, setMontoTotalInput] = useState<string>("");
  const [metodoPago, setMetodoPago] = useState<string>("Efectivo");
  const [numeroDocumento, setNumeroDocumento] = useState<string>("");
  const [descripcion, setDescripcion] = useState<string>("");

  // Datos para cheques si aplica
  const [numeroCheque, setNumeroCheque] = useState("");
  const [banco, setBanco] = useState("");
  const [nombreGirador, setNombreGirador] = useState("");

  const [includeFamily, setIncludeFamily] = useState<boolean>(isConsolidatedDefault);
  const [limitToSelectedMonth, setLimitToSelectedMonth] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Al cambiar mes o año, actualizar la fecha tentativa al fin de ese mes (mediodía para evitar bordes 23:59:59.999)
  useEffect(() => {
    const y = parseInt(selectedYear, 10);
    const m = parseInt(selectedMonth, 10) - 1;
    if (!isNaN(y) && !isNaN(m)) {
      const dt = endOfMonth(new Date(y, m, 1));
      dt.setHours(12, 0, 0, 0);
      setFechaPago(dt);
    }
  }, [selectedYear, selectedMonth]);

  const targetClients = useMemo(() => {
    if (!client) return [];
    if (includeFamily && familyGroup.length > 1) {
      return familyGroup;
    }
    return [client];
  }, [client, includeFamily, familyGroup]);

  const targetClientIds = useMemo(() => targetClients.map(c => c.id), [targetClients]);

  // Recopilar documentos pendientes y ordenar FIFO (el más antiguo primero)
  const pendingDocumentsFIFO = useMemo(() => {
    if (!client) return [];

    const result: any[] = [];
    const FECHA_BASE_2026 = new Date("2026-01-01T00:00:00");

    // 1. Saldo Inicial 2026 si aplica
    const baseDebt = targetClients.reduce((acc, c) => acc + Number(c.baseDebt || c.saldoInicial || 0), 0);
    const pagosSI = targetClients.flatMap(c => Array.isArray(c.pagosSaldoInicial) ? c.pagosSaldoInicial : []);
    const totalAbonadoSI = pagosSI.reduce((acc: number, p: any) => {
      if (p.anulado) return acc;
      return p.tipoTransaccion === "Reverso" ? acc - Number(p.monto || 0) : acc + Number(p.monto || 0);
    }, 0);
    const saldoSI = Math.max(0, baseDebt - totalAbonadoSI);

    if (saldoSI > 0.01) {
      result.push({
        id: "INITIAL_BALANCE_2026",
        isInitialBalance: true,
        numeroDocumento: "SALDO INICIAL 2026",
        fecha: FECHA_BASE_2026,
        total: baseDebt,
        saldo: saldoSI,
        clienteNombre: targetClients.length > 1 ? "FAMILIAR CONSOLIDADO" : (client.displayName || client.name),
        clientId: client.id
      });
    }

    // 2. Facturas de clientes seleccionados
    const maxDateOfSelectedMonth = endOfMonth(new Date(parseInt(selectedYear, 10), parseInt(selectedMonth, 10) - 1, 1));

    invoices.forEach(inv => {
      const cid = inv.clientId || inv.clienteId;
      if (!targetClientIds.includes(cid)) return;

      const invDate = toDate(inv.fechaFactura || inv.fechaEmision || inv.fecha || inv.createdAt);
      // REQUISITO ESTRICTO: Solo cobrar documentos a partir del 01 de enero de 2026
      if (!invDate || invDate < FECHA_BASE_2026) {
        return;
      }
      
      // Si se activa el límite hasta el mes seleccionado, descartar facturas posteriores a ese mes
      if (limitToSelectedMonth && invDate > maxDateOfSelectedMonth) {
        return;
      }

      const pagos = Array.isArray(inv.pagosYajustes) ? inv.pagosYajustes : (Array.isArray(inv.pagosAjustes) ? inv.pagosAjustes : []);
      const totalAbonado = pagos.reduce((acc: number, p: any) => {
        if (p.anulado) return acc;
        return p.tipoTransaccion === "Reverso" ? acc - Number(p.monto || 0) : acc + Number(p.monto || 0);
      }, 0);

      const originalTotal = Number(inv.totalFactura || inv.total || 0);
      const saldo = inv.saldoPendiente !== undefined ? Number(inv.saldoPendiente) : Math.max(0, originalTotal - totalAbonado);

      if (saldo > 0.01) {
        const owner = targetClients.find(c => c.id === cid);
        result.push({
          id: inv.id,
          isInitialBalance: false,
          numeroDocumento: inv.numeroFactura || inv.id,
          fecha: invDate,
          total: originalTotal,
          saldo: saldo,
          clienteNombre: owner ? (owner.displayName || owner.name) : (inv.clienteNombre || "Socio"),
          clientId: cid,
          rawInvoice: inv
        });
      }
    });

    // Ordenar de la más antigua a la más reciente (FIFO), priorizando el Saldo Inicial 2026
    return result.sort((a, b) => {
      if (a.isInitialBalance) return -1;
      if (b.isInitialBalance) return 1;
      return a.fecha.getTime() - b.fecha.getTime();
    });
  }, [client, targetClients, targetClientIds, invoices, selectedYear, selectedMonth, limitToSelectedMonth]);

  // Cálculo de distribución en cascada
  const montoTotalNumber = Math.max(0, parseFloat(montoTotalInput) || 0);

  const cascadeDistribution = useMemo(() => {
    let remanente = montoTotalNumber;

    const rows = pendingDocumentsFIFO.map((doc, index) => {
      const saldoActual = doc.saldo;
      let montoAplicado = 0;

      if (remanente > 0.009) {
        montoAplicado = Math.min(remanente, saldoActual);
        remanente = Math.max(0, remanente - montoAplicado);
      }

      const nuevoSaldo = Math.max(0, saldoActual - montoAplicado);
      const nuevoEstado = nuevoSaldo <= 0.01 
        ? "Pagada" 
        : (montoAplicado > 0 ? "Parcialmente Cobrada" : "Por Cobrar");

      return {
        ...doc,
        fifoIndex: index + 1,
        montoAplicado,
        nuevoSaldo,
        nuevoEstado,
        willBeFullyPaid: nuevoSaldo <= 0.01 && montoAplicado > 0,
        willBePartiallyPaid: nuevoSaldo > 0.01 && montoAplicado > 0
      };
    });

    const totalDeudaPendiente = pendingDocumentsFIFO.reduce((sum, d) => sum + d.saldo, 0);
    const totalAplicado = rows.reduce((sum, r) => sum + r.montoAplicado, 0);
    const facturasImpactadas = rows.filter(r => r.montoAplicado > 0).length;
    const facturasLiquidadas = rows.filter(r => r.willBeFullyPaid).length;

    return {
      rows,
      totalDeudaPendiente,
      totalAplicado,
      sobranteSinAplicar: remanente,
      facturasImpactadas,
      facturasLiquidadas
    };
  }, [pendingDocumentsFIFO, montoTotalNumber]);

  const isNotaDebito = tipoTransaccion === "Nota de Débito";

  const handleConfirmCascade = async () => {
    if (montoTotalNumber <= 0) {
      toast({
        variant: "destructive",
        title: "Monto inválido",
        description: isNotaDebito
          ? "Ingresa un monto mayor a 0 para registrar la Nota de Débito."
          : "Ingresa un monto mayor a 0 para realizar la cobranza."
      });
      return;
    }

    if (!isNotaDebito && cascadeDistribution.totalAplicado <= 0) {
      toast({
        variant: "destructive",
        title: "Sin deudas pendientes",
        description: "No hay facturas pendientes elegibles para amortizar con este criterio."
      });
      return;
    }

    if (!fechaPago || fechaPago < FECHA_BASE_2026) {
      toast({
        variant: "destructive",
        title: "Fecha no permitida",
        description: "Los movimientos deben registrarse a partir del 01 de enero de 2026."
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const batch = writeBatch(db);
      const nowServer = serverTimestamp();
      const nowLocal = Timestamp.now();
      const currentUser = user?.displayName || user?.email || "Administrador";
      const fechaTx = Timestamp.fromDate(fechaPago || new Date());

      if (isNotaDebito) {
        const globalPaymentRef = doc(collection(db, "payments"));
        const paymentId = globalPaymentRef.id;
        const montoCargo = Number(montoTotalNumber.toFixed(2));
        const numDocClean = numeroDocumento.trim();

        const debitNoteData: any = {
          id: paymentId,
          tipoTransaccion: "Nota de Débito",
          metodoPago: "",
          monto: montoCargo,
          fechaTransaccion: fechaTx,
          descripcion: descripcion.trim()
            ? descripcion.trim()
            : `Nota de Débito Directa (Periodo ${selectedMonth}/${selectedYear})`,
          ...(numDocClean ? { numeroDocumento: numDocClean } : {}),
          fechaRegistro: nowLocal,
          registradoPor: currentUser,
          clienteId: client.id,
          clientId: client.id,
          clienteNombre: client.displayName || client.name || "Socio",
          origen: "nota_debito_directa",
          facturaId: "NOTA_DEBITO_DIRECTA",
          numeroFactura: numDocClean || "NOTA DE DÉBITO",
          migrado: false,
          createdAt: nowServer
        };

        batch.set(globalPaymentRef, debitNoteData);
        await batch.commit();

        toast({
          title: "¡Nota de Débito Registrada!",
          description: `Se cargó una Nota de Débito por $${montoCargo.toFixed(2)} a la cuenta de ${client?.displayName || client?.name || "socio"}.`
        });

        setMontoTotalInput("");
        setNumeroDocumento("");
        setDescripcion("");
        onClose();
        if (onSuccess) onSuccess();
        return;
      }

      const affectedRows = cascadeDistribution.rows.filter(r => r.montoAplicado > 0.009);

      for (const row of affectedRows) {
        const globalPaymentRef = doc(collection(db, "payments"));
        const paymentId = globalPaymentRef.id;
        const montoAplicado = Number(row.montoAplicado.toFixed(2));

        const paymentItem: any = {
          id: paymentId,
          tipoTransaccion,
          metodoPago: (tipoTransaccion === "Nota de Crédito" || tipoTransaccion === "Retención") ? "" : metodoPago,
          monto: montoAplicado,
          fechaTransaccion: fechaTx,
          descripcion: descripcion.trim() 
            ? `${descripcion.trim()} (FIFO Auto ${selectedMonth}/${selectedYear})` 
            : `${tipoTransaccion} Aplicado en Cascada (Periodo ${selectedMonth}/${selectedYear})`,
          numeroDocumento: numeroDocumento.trim() || undefined,
          fechaRegistro: nowLocal,
          registradoPor: currentUser
        };

        if (metodoPago === "Cheque" && tipoTransaccion === "Pago") {
          paymentItem.numeroCheque = numeroCheque.trim();
          paymentItem.banco = banco.trim();
          paymentItem.nombreGirador = nombreGirador.trim();
        }

        const globalPaymentData: any = {
          ...paymentItem,
          clienteId: row.clientId,
          clientId: row.clientId,
          clienteNombre: row.clienteNombre,
          origen: row.isInitialBalance ? "saldoInicial" : "factura",
          facturaId: row.isInitialBalance ? "INITIAL_BALANCE_2026" : row.id,
          numeroFactura: row.numeroDocumento,
          migrado: false,
          createdAt: nowServer
        };

        batch.set(globalPaymentRef, globalPaymentData);

        if (row.isInitialBalance) {
          // Actualizar saldo inicial en el cliente de la deuda
          const targetClientSI = targetClients.find(c => Number(c.baseDebt || c.saldoInicial || 0) > 0) || client;
          const clientRef = doc(db, "clients", targetClientSI.id);
          const snapClient = await getDoc(clientRef);
          const currentSI = snapClient.exists() ? (snapClient.data().pagosSaldoInicial || []) : [];
          batch.update(clientRef, {
            pagosSaldoInicial: [...currentSI, paymentItem],
            updatedAt: nowServer
          });
        } else {
          // Actualizar pagos en la factura
          const invRef = doc(db, "facturas", row.id);
          const invSnap = await getDoc(invRef);
          if (invSnap.exists()) {
            const invData = invSnap.data();
            const currentPagos = Array.isArray(invData.pagosYajustes) 
              ? invData.pagosYajustes 
              : (Array.isArray(invData.pagosAjustes) ? invData.pagosAjustes : []);
            
            const updatedPagos = [...currentPagos, paymentItem];
            const totalAbonado = updatedPagos.reduce((acc: number, p: any) => {
              if (p.anulado) return acc;
              return p.tipoTransaccion === "Reverso" ? acc - Number(p.monto || 0) : acc + Number(p.monto || 0);
            }, 0);

            const origTotal = Number(invData.totalFactura || invData.total || 0);
            const nuevoSaldo = Math.max(0, origTotal - totalAbonado);
            let nuevoEstado = "Por Cobrar";
            if (nuevoSaldo <= 0.01) nuevoEstado = "Pagada";
            else if (totalAbonado > 0) nuevoEstado = "Parcialmente Cobrada";

            batch.update(invRef, {
              pagosYajustes: updatedPagos,
              saldoPendiente: nuevoSaldo,
              estadoCobranza: nuevoEstado,
              updatedAt: nowServer
            });
          }
        }
      }

      await batch.commit();

      toast({
        title: "¡Cobranza Cascada Exitosa!",
        description: `Se distribuyeron $${cascadeDistribution.totalAplicado.toFixed(2)} liquidando ${cascadeDistribution.facturasLiquidadas} factura(s) y abonando a ${cascadeDistribution.facturasImpactadas} documento(s).`
      });

      onClose();
      if (onSuccess) onSuccess();
    } catch (error: any) {
      console.error("Error al ejecutar cobranza en cascada:", error);
      toast({
        variant: "destructive",
        title: "Error al aplicar cobros",
        description: error?.message || "Ocurrió un error en la base de datos."
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isNotaOrRet = tipoTransaccion === "Nota de Crédito" || tipoTransaccion === "Nota de Débito" || tipoTransaccion === "Retención";

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl rounded-2xl sm:rounded-[2.5rem] p-0 max-h-[92dvh] flex flex-col overflow-hidden border-border bg-card shadow-2xl">
        <DialogHeader className="p-4 sm:p-8 pr-14 sm:pr-14 border-b border-border bg-gradient-to-r from-emerald-600/10 via-primary/5 to-transparent shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="h-12 w-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-600/20">
                <Sparkles className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <DialogTitle className="text-xl font-black uppercase tracking-tight text-foreground">
                    Cobro Automático en Cascada (FIFO)
                  </DialogTitle>
                  <Badge className="bg-emerald-600 text-white font-black text-[9px] uppercase px-2 py-0.5">
                    Modo Admin
                  </Badge>
                </div>
                <DialogDescription className="text-xs font-bold text-muted-foreground uppercase tracking-widest mt-0.5">
                  Socio: {client?.displayName || client?.name || "Seleccionado"}
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-4 bg-background/80 px-4 py-2 rounded-2xl border border-border shadow-sm">
              <div className="text-right">
                <span className="text-[9px] font-black uppercase text-muted-foreground block">
                  Deuda Pendiente Elegible
                </span>
                <span className="text-xl font-black text-rose-600 dark:text-rose-400">
                  ${cascadeDistribution.totalDeudaPendiente.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="p-4 sm:p-8 space-y-6 sm:space-y-8 flex-1 min-h-0 overflow-y-auto">
          {/* Grupo Familiar si aplica */}
          {familyGroup.length > 1 && (
            <div className="p-4 bg-primary/5 border border-primary/20 rounded-2xl flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-xs font-black uppercase text-foreground">
                    Cuenta Familiar Vinculada ({familyGroup.length} Miembros)
                  </span>
                  <p className="text-[10px] text-muted-foreground font-bold uppercase">
                    {familyGroup.map(m => formatClientName(m.name, m.firstName, m.lastName)).join("  •  ")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 bg-card px-3 py-1.5 rounded-xl border border-border">
                <Checkbox
                  id="include-family-fifo"
                  checked={includeFamily}
                  onCheckedChange={(c) => setIncludeFamily(Boolean(c))}
                />
                <Label htmlFor="include-family-fifo" className="text-xs font-bold uppercase cursor-pointer">
                  Amortizar Toda la Familia
                </Label>
              </div>
            </div>
          )}

          {/* Panel de Parámetros del Cobro */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 p-6 bg-muted/20 border border-border rounded-3xl">
            {/* 1. Selector de Mes y Año */}
            <div className="md:col-span-4 space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider ml-1">
                Mes del Cobro
              </Label>
              <div className="grid grid-cols-2 gap-2">
                <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                  <SelectTrigger className="h-11 bg-background font-bold text-xs rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {MONTHS.map(m => (
                      <SelectItem key={m.id} value={m.id} className="text-xs font-bold">
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={selectedYear} onValueChange={setSelectedYear}>
                  <SelectTrigger className="h-11 bg-background font-bold text-xs rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="2026" className="text-xs font-bold">2026</SelectItem>
                    <SelectItem value="2027" className="text-xs font-bold">2027</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* 2. Fecha Exacta de la Transacción */}
            <div className="md:col-span-3 space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider ml-1">
                Fecha Transacción
              </Label>
              <Popover open={isFechaPickerOpen} onOpenChange={setIsFechaPickerOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-full h-11 bg-background justify-start text-left font-bold text-xs rounded-xl">
                    <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
                    {fechaPago && isValid(fechaPago) ? format(fechaPago, "dd/MM/yyyy") : "Elegir..."}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0 rounded-2xl overflow-hidden shadow-2xl border-none z-[120]" align="start">
                  <Calendar
                    mode="single"
                    selected={fechaPago}
                    onSelect={(d) => { if (d) setFechaPago(d); setIsFechaPickerOpen(false); }}
                    locale={es}
                    fromDate={FECHA_BASE_2026}
                    disabled={(d) => d < FECHA_BASE_2026}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>

            {/* 3. Tipo de Transacción */}
            <div className="md:col-span-5 space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider ml-1">
                Tipo de Transacción
              </Label>
              <Select value={tipoTransaccion} onValueChange={setTipoTransaccion}>
                <SelectTrigger className="h-11 bg-background font-bold text-xs rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {TIPOS_TRANSACCION.map(t => (
                    <SelectItem key={t.value} value={t.value} className="text-xs font-bold">
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* 4. Monto Total a Aplicar */}
            <div className="md:col-span-4 space-y-1.5">
              <Label className={`text-[10px] font-black uppercase tracking-wider ml-1 flex items-center justify-between ${isNotaDebito ? "text-purple-700 dark:text-purple-400" : "text-emerald-800 dark:text-emerald-400"}`}>
                <span>{isNotaDebito ? "Monto Nota de Débito ($)" : "Monto Total a Cobrar ($)"}</span>
                {!isNotaDebito && cascadeDistribution.totalDeudaPendiente > 0 && (
                  <button
                    type="button"
                    onClick={() => setMontoTotalInput(cascadeDistribution.totalDeudaPendiente.toFixed(2))}
                    className="text-[9px] font-bold text-primary hover:underline"
                  >
                    Llenar Todo (${cascadeDistribution.totalDeudaPendiente.toFixed(2)})
                  </button>
                )}
              </Label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground font-black text-sm">$</span>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={montoTotalInput}
                  onChange={(e) => setMontoTotalInput(e.target.value)}
                  className={`pl-8 h-12 bg-background font-black text-xl rounded-xl ${isNotaDebito ? "text-purple-600 dark:text-purple-400" : "text-emerald-600 dark:text-emerald-400"}`}
                  autoFocus
                />
              </div>
            </div>

            {/* 5. Método de Pago (si aplica) */}
            {!isNotaOrRet ? (
              <div className="md:col-span-4 space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider ml-1">
                  Método de Pago
                </Label>
                <Select value={metodoPago} onValueChange={setMetodoPago}>
                  <SelectTrigger className="h-12 bg-background font-bold text-xs rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {METODOS_PAGO.map(m => (
                      <SelectItem key={m} value={m} className="text-xs font-bold uppercase">
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="md:col-span-4 space-y-1.5 flex flex-col justify-center">
                <span className="text-[10px] font-black uppercase text-purple-700 dark:text-purple-400 tracking-wider">
                  {isNotaDebito ? "Cargo Contable (N/D)" : "Ajuste Contable"}
                </span>
                <p className="text-xs text-muted-foreground">
                  {isNotaDebito
                    ? "Se registrará como Nota de Débito sumando al saldo del socio (columna N/D)."
                    : "Se distribuirá como crédito contable sin generar egreso de caja."}
                </p>
              </div>
            )}

            {/* 6. Documento / Comprobante */}
            <div className="md:col-span-4 space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider ml-1">
                N° Documento / Referencia
              </Label>
              <Input
                placeholder={isNotaDebito ? "Ej. ND-001 / Ajuste saldo" : "Ej. NC-001 / Depósito 9876"}
                value={numeroDocumento}
                onChange={(e) => setNumeroDocumento(e.target.value)}
                className="h-12 bg-background font-bold text-xs rounded-xl"
              />
            </div>

            {/* Descripción / Motivo para Nota de Débito */}
            {isNotaDebito && (
              <div className="md:col-span-12 space-y-1.5 pt-2 border-t border-border/60 animate-in fade-in">
                <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider ml-1">
                  Descripción / Motivo de la Nota de Débito (Opcional)
                </Label>
                <Input
                  placeholder="Ej. Ajuste de centavos, recargo, diferencia de facturación..."
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  className="h-11 bg-background font-bold text-xs rounded-xl"
                />
              </div>
            )}

            {/* Campos especiales si es Cheque */}
            {metodoPago === "Cheque" && !isNotaOrRet && (
              <div className="md:col-span-12 grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-border/60 animate-in fade-in">
                <div>
                  <Label className="text-[9px] font-black uppercase">N° Cheque</Label>
                  <Input 
                    value={numeroCheque} 
                    onChange={e => setNumeroCheque(e.target.value)} 
                    placeholder="000123" 
                    className="h-9 bg-background text-xs font-bold" 
                  />
                </div>
                <div>
                  <Label className="text-[9px] font-black uppercase">Banco</Label>
                  <Input 
                    value={banco} 
                    onChange={e => setBanco(e.target.value)} 
                    placeholder="Banco Pichincha..." 
                    className="h-9 bg-background text-xs font-bold" 
                  />
                </div>
                <div>
                  <Label className="text-[9px] font-black uppercase">Nombre Girador</Label>
                  <Input 
                    value={nombreGirador} 
                    onChange={e => setNombreGirador(e.target.value)} 
                    placeholder="Nombre del emisor" 
                    className="h-9 bg-background text-xs font-bold" 
                  />
                </div>
              </div>
            )}
          </div>

          {isNotaDebito ? (
            <div className="p-5 bg-purple-500/10 border border-purple-500/30 rounded-2xl space-y-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0">
                  <FilePlus2 className="h-5 w-5" />
                </div>
                <div>
                  <h5 className="text-xs font-black uppercase tracking-wider text-purple-800 dark:text-purple-300">
                    Registro Directo de Nota de Débito (N/D)
                  </h5>
                  <p className="text-xs text-muted-foreground">
                    Este movimiento se suma como cargo al estado de cuenta de <strong>{client?.displayName || client?.name}</strong> y se reflejará en la columna <strong>N/D</strong>. No requiere facturas pendientes.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 bg-card rounded-xl border border-border">
                  <span className="text-[9px] font-black uppercase text-muted-foreground block">Deuda Pendiente Actual</span>
                  <span className="text-xl font-black text-foreground">
                    ${cascadeDistribution.totalDeudaPendiente.toFixed(2)}
                  </span>
                </div>
                <div className="p-3.5 bg-purple-600/10 rounded-xl border border-purple-500/30">
                  <span className="text-[9px] font-black uppercase text-purple-800 dark:text-purple-300 block">Cargo Nota de Débito (+)</span>
                  <span className="text-xl font-black text-purple-700 dark:text-purple-300">
                    +${montoTotalNumber.toFixed(2)}
                  </span>
                </div>
                <div className="p-3.5 bg-card rounded-xl border border-border">
                  <span className="text-[9px] font-black uppercase text-muted-foreground block">Nuevo Saldo Estimado</span>
                  <span className="text-xl font-black text-rose-600 dark:text-rose-400">
                    ${(cascadeDistribution.totalDeudaPendiente + montoTotalNumber).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
          <>
          {/* Opciones de alcance FIFO */}
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-muted/10 border border-border rounded-2xl">
            <div className="flex items-center gap-2">
              <Checkbox
                id="limit-to-month"
                checked={limitToSelectedMonth}
                onCheckedChange={(c) => setLimitToSelectedMonth(Boolean(c))}
              />
              <Label htmlFor="limit-to-month" className="text-xs font-bold uppercase cursor-pointer text-muted-foreground">
                Amortizar solo facturas hasta {MONTHS.find(m => m.id === selectedMonth)?.name} {selectedYear}
              </Label>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <Info className="h-4 w-4 text-primary" />
              <span>
                Criterio: <strong>Más antigua primero (FIFO)</strong>. Deuda total encontrada: <strong>{pendingDocumentsFIFO.length} documentos</strong>.
              </span>
            </div>
          </div>

          {/* Tarjetas Resumen de Aplicación */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-4 bg-card rounded-2xl border border-border shadow-sm">
              <span className="text-[9px] font-black uppercase text-muted-foreground block">Monto a Distribuir</span>
              <span className="text-2xl font-black text-foreground">
                ${montoTotalNumber.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="p-4 bg-emerald-500/10 rounded-2xl border border-emerald-500/20 shadow-sm">
              <span className="text-[9px] font-black uppercase text-emerald-800 dark:text-emerald-300 block">Monto Aplicado</span>
              <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                ${cascadeDistribution.totalAplicado.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="p-4 bg-card rounded-2xl border border-border shadow-sm">
              <span className="text-[9px] font-black uppercase text-muted-foreground block">Facturas Liquidadas (100%)</span>
              <span className="text-2xl font-black text-primary">
                {cascadeDistribution.facturasLiquidadas} de {pendingDocumentsFIFO.length}
              </span>
            </div>
            <div className="p-4 bg-card rounded-2xl border border-border shadow-sm">
              <span className="text-[9px] font-black uppercase text-muted-foreground block">
                {cascadeDistribution.sobranteSinAplicar > 0.01 ? "Sobrante sin Deuda" : "Estado Cobertura"}
              </span>
              <span className={`text-xl font-black ${cascadeDistribution.sobranteSinAplicar > 0.01 ? "text-amber-600" : "text-muted-foreground"}`}>
                {cascadeDistribution.sobranteSinAplicar > 0.01 
                  ? `$${cascadeDistribution.sobranteSinAplicar.toFixed(2)}` 
                  : (montoTotalNumber > 0 ? "100% Asignado" : "$0.00")}
              </span>
            </div>
          </div>

          {/* Tabla de Vista Previa FIFO */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-black uppercase tracking-wider flex items-center gap-2">
                <ArrowDownRight className="h-4 w-4 text-emerald-600" />
                Vista Previa de Amortización en Cascada
              </h5>
              <span className="text-[10px] font-bold text-muted-foreground uppercase">
                {cascadeDistribution.facturasImpactadas} factura(s) recibirán abono
              </span>
            </div>

            <div className="rounded-2xl border border-border overflow-hidden">
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead className="w-12 pl-4 text-center font-black">#</TableHead>
                    <TableHead>Documento / Factura</TableHead>
                    <TableHead>Fecha Emisión</TableHead>
                    <TableHead>Titular</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Saldo Actual</TableHead>
                    <TableHead className="text-right font-black text-emerald-700 dark:text-emerald-400 bg-emerald-500/5">
                      Abono a Aplicar
                    </TableHead>
                    <TableHead className="text-right">Nuevo Saldo</TableHead>
                    <TableHead className="text-center pr-4">Nuevo Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cascadeDistribution.rows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="h-32 text-center text-muted-foreground font-bold text-xs uppercase tracking-widest">
                        No hay facturas pendientes para este cliente en el criterio seleccionado.
                      </TableCell>
                    </TableRow>
                  ) : (
                    cascadeDistribution.rows.map((row) => {
                      const fechaStr = row.fecha instanceof Date ? format(row.fecha, "dd/MM/yyyy") : "S/F";
                      const hasPayment = row.montoAplicado > 0.009;

                      return (
                        <TableRow 
                          key={row.id} 
                          className={`border-b border-border/60 transition-colors ${
                            hasPayment 
                              ? (row.willBeFullyPaid ? "bg-emerald-500/10 hover:bg-emerald-500/15" : "bg-amber-500/10 hover:bg-amber-500/15") 
                              : "opacity-40 hover:opacity-70"
                          }`}
                        >
                          <TableCell className="pl-4 text-center font-black text-xs text-muted-foreground">
                            {row.fifoIndex}
                          </TableCell>
                          <TableCell className="font-black text-xs uppercase text-foreground">
                            {row.numeroDocumento}
                          </TableCell>
                          <TableCell className="text-xs font-medium text-muted-foreground">
                            {fechaStr}
                          </TableCell>
                          <TableCell className="text-xs font-bold text-muted-foreground truncate max-w-[140px]">
                            {row.clienteNombre}
                          </TableCell>
                          <TableCell className="text-right text-xs font-medium">
                            ${row.total.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right text-xs font-bold text-rose-600 dark:text-rose-400">
                            ${row.saldo.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-black text-sm text-emerald-600 dark:text-emerald-400 bg-emerald-500/5">
                            {hasPayment ? `+$${row.montoAplicado.toFixed(2)}` : "-"}
                          </TableCell>
                          <TableCell className="text-right font-bold text-xs">
                            ${row.nuevoSaldo.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-center pr-4">
                            {row.willBeFullyPaid ? (
                              <Badge className="bg-emerald-600 text-white font-black text-[9px] uppercase px-2 py-0.5">
                                Cancelada
                              </Badge>
                            ) : row.willBePartiallyPaid ? (
                              <Badge className="bg-amber-500 text-white font-black text-[9px] uppercase px-2 py-0.5">
                                Parcial
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[9px] font-bold uppercase text-muted-foreground">
                                Sin Cambios
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
          </>
          )}
        </div>

        <DialogFooter className="p-6 border-t border-border bg-muted/20 flex flex-col sm:flex-row items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <span>Al confirmar, se actualizarán los saldos y se registrará la trazabilidad completa.</span>
          </div>
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={onClose}
              className="h-12 px-6 rounded-xl font-bold uppercase text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isSubmitting || (isNotaDebito ? montoTotalNumber <= 0 : cascadeDistribution.totalAplicado <= 0)}
              onClick={handleConfirmCascade}
              className={`h-12 px-8 text-white rounded-xl font-black uppercase text-xs shadow-lg gap-2 ${
                isNotaDebito
                  ? "bg-purple-600 hover:bg-purple-700 shadow-purple-600/20"
                  : "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20"
              }`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {isNotaDebito ? "Registrando N/D..." : "Procesando Cascada..."}
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  {isNotaDebito
                    ? `Confirmar Nota de Débito ($${montoTotalNumber.toFixed(2)})`
                    : `Confirmar Cobro FIFO ($${cascadeDistribution.totalAplicado.toFixed(2)})`}
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
