"use client";

import React, { useMemo, useState, useEffect } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Printer, CheckCircle2, Zap, History, ArrowUp, ArrowDown, ChevronsUpDown, Download, Loader2 } from "lucide-react";
import { exportReportToPdf } from "@/lib/pdfExport";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/firebase";
import { writeBatch, doc } from "firebase/firestore";
import { toDate } from "@/lib/toDate";

interface OperatorPayoutReportProps {
  manualWorks: any[];
  dateFrom: string;
  dateTo: string;
  selectedOperator: string;
}

export function OperatorPayoutReport({ manualWorks, dateFrom, dateTo, selectedOperator }: OperatorPayoutReportProps) {
  const [fechaGenerada, setFechaGenerada] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const handleExportPdf = async () => {
    setIsExporting(true);
    try {
      await exportReportToPdf("operator-payout-report", {
        filename: `liquidacion-operarios-${selectedOperator ? selectedOperator.replace(/\s+/g, '-') + '-' : ''}${dateFrom || 'inicio'}-al-${dateTo || 'fin'}.pdf`,
        landscape: false,
      });
    } catch (err) {
      console.error("Error al exportar PDF liquidación:", err);
    } finally {
      setIsExporting(false);
    }
  };
  const [sortKey, setSortKey] = useState<"aprobadoFinalAt" | "loteNumero" | "fecha">("aprobadoFinalAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  useEffect(() => {
    setFechaGenerada(new Date().toLocaleString('es-EC'));
  }, []);

  const handleSort = (key: "aprobadoFinalAt" | "loteNumero" | "fecha") => {
    if (sortKey === key) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setSortDir(key === "fecha" ? "desc" : "asc");
    }
  };

  const getApprovalTimestampMs = (work: any): number => {
    const raw = work.aprobadoFinalAt || work.updatedAt || work.reviewedAt || work.createdAt;
    if (!raw) return 0;
    if (typeof raw?.toMillis === "function") return raw.toMillis();
    if (typeof raw === "object" && "seconds" in raw) {
      return Number(raw.seconds) * 1000 + Math.floor(Number(raw.nanoseconds || 0) / 1e6);
    }
    return toDate(raw)?.getTime() || 0;
  };

  const SortIcon = ({ colKey }: { colKey: string }) => {
    if (sortKey !== colKey) return <ChevronsUpDown data-pdf-ignore="true" className="h-3 w-3 ml-1 opacity-30 print:hidden" />;
    return sortDir === "asc" ? <ArrowUp data-pdf-ignore="true" className="h-3 w-3 ml-1 text-primary print:hidden" /> : <ArrowDown data-pdf-ignore="true" className="h-3 w-3 ml-1 text-primary print:hidden" />;
  };

  const filteredData = useMemo(() => {
    const startStr = dateFrom;
    const endStr = dateTo;

    const filtered = manualWorks.filter(work => {
      // Uso de toDate para una comparación cronológica robusta
      const d = toDate(work.fecha || work.fechaStr || work.workDate || work.createdAt);
      if (!d) return false;
      
      const workDateStr = d.toISOString().split('T')[0];
      const matchesDate = workDateStr >= startStr && workDateStr <= endStr;
      
      // Solo reflejar registros con Aprobado Final (verificados en el cuaderno)
      const isApprovedFinal = String(work.estado || "").toLowerCase() === 'aprobado_final';
      const matchesOperator = selectedOperator === "all" || 
        String(work.operarioNombre || "").toUpperCase() === String(selectedOperator).toUpperCase();
      
      return matchesDate && isApprovedFinal && matchesOperator;
    });

    // MOTOR DE ORDENAMIENTO LDDEC 1.3 - ORDEN DE APROBACIÓN (CUADERNO), LOTE Y FECHA
    return [...filtered].sort((a, b) => {
      if (sortKey === "aprobadoFinalAt") {
        const timeA = getApprovalTimestampMs(a);
        const timeB = getApprovalTimestampMs(b);
        if (timeA !== timeB) {
          return sortDir === "asc" ? timeA - timeB : timeB - timeA;
        }
        return String(a.id || "").localeCompare(String(b.id || ""));
      }

      if (sortKey === "fecha") {
        const timeA = toDate(a.fecha || a.fechaStr || a.workDate || a.createdAt)?.getTime() || 0;
        const timeB = toDate(b.fecha || b.fechaStr || b.workDate || b.createdAt)?.getTime() || 0;
        return sortDir === "asc" ? timeA - timeB : timeB - timeA;
      } 
      
      if (sortKey === "loteNumero") {
        const valA = String(a.loteNumero || "");
        const valB = String(b.loteNumero || "");
        return sortDir === "asc" 
          ? valA.localeCompare(valB, 'en', { numeric: true }) 
          : valB.localeCompare(valA, 'en', { numeric: true });
      }
      
      return 0;
    });
  }, [manualWorks, dateFrom, dateTo, selectedOperator, sortKey, sortDir]);

  const totalAmount = useMemo(() => filteredData.reduce((acc, curr) => acc + Number(curr.total || 0), 0), [filteredData]);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  return (
    <div className="space-y-10 animate-in fade-in duration-500 print:m-0 print:p-0">
      <style jsx global>{`
        @media print {
          @page { size: A4 portrait; margin: 6mm 8mm 6mm 8mm; }
          body { margin: 0; padding: 0; background: white !important; }
          #operator-payout-report {
            width: 100% !important;
            max-width: 100% !important;
            min-height: auto !important;
            padding: 0 !important;
            margin: 0 !important;
            position: relative;
            font-family: 'Inter', sans-serif;
            background: white !important;
            color: black !important;
            visibility: visible !important;
          }
          .print-hidden { display: none !important; }
          .header-logo { position: absolute; top: 0; right: 0; width: 2.2cm; height: 2.2cm; object-fit: contain; }
          .header-title { font-size: 16pt; font-weight: 900; text-transform: uppercase; margin-bottom: 2px; }
          .header-subtitle { font-size: 13pt; font-weight: 700; color: #3b82f6 !important; text-transform: uppercase; margin-bottom: 10px; }
          .meta-info { font-size: 9pt; font-weight: 600; color: #64748b !important; text-transform: uppercase; margin-bottom: 15px; }
          table { width: 100% !important; max-width: 100% !important; table-layout: fixed !important; border: 1pt solid black !important; border-collapse: collapse !important; }
          thead { display: table-header-group !important; }
          tfoot { display: table-footer-group !important; }
          tr { page-break-inside: avoid !important; break-inside: avoid !important; }
          th { background: #f1f5f9 !important; border: 1pt solid black !important; color: black !important; font-weight: 900 !important; font-size: 8pt !important; padding: 4px 8px !important; }
          td { border: 1pt solid black !important; color: black !important; font-size: 8pt !important; padding: 3px 8px !important; line-height: 1.1; }
        }
      `}</style>

      <div className="flex flex-col gap-3 border-b border-border pb-4 print-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight">Liquidación de Operarios</h2>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5 mt-0.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Solo registros con Aprobado Final (Verificado Cuaderno)
            </p>
          </div>
          <div className="flex flex-wrap gap-2 sm:gap-3">
            <Button 
              variant="outline" 
              onClick={() => window.print()} 
              className="hidden md:flex border-border text-muted-foreground hover:bg-muted font-bold h-11 px-6 rounded-xl gap-2"
            >
              <Printer className="h-4 w-4" /> Imprimir
            </Button>
            <Button 
              onClick={handleExportPdf} 
              disabled={isExporting} 
              className="bg-primary hover:bg-primary/90 text-white font-bold h-11 px-6 rounded-xl gap-2 shadow-lg"
            >
              {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {isExporting ? "Generando PDF..." : "Guardar PDF"}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mr-1">Ordenar por:</span>
          <Button
            type="button"
            size="sm"
            variant={sortKey === "aprobadoFinalAt" ? "default" : "outline"}
            onClick={() => handleSort("aprobadoFinalAt")}
            className="min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-3.5 rounded-xl text-[11px] font-black uppercase tracking-wider gap-1.5"
          >
            <History className="h-3.5 w-3.5 shrink-0" />
            <span>Orden Cuaderno (Aprobación)</span>
            {sortKey === "aprobadoFinalAt" && (sortDir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />)}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={sortKey === "loteNumero" ? "default" : "outline"}
            onClick={() => handleSort("loteNumero")}
            className="min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-3.5 rounded-xl text-[11px] font-black uppercase tracking-wider gap-1.5"
          >
            <span>Lote</span>
            {sortKey === "loteNumero" && (sortDir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />)}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={sortKey === "fecha" ? "default" : "outline"}
            onClick={() => handleSort("fecha")}
            className="min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-3.5 rounded-xl text-[11px] font-black uppercase tracking-wider gap-1.5"
          >
            <span>Fecha</span>
            {sortKey === "fecha" && (sortDir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />)}
          </Button>
        </div>
      </div>

      <div id="operator-payout-report">
        <img src="/logo-lddec.png" alt="Logo" className="hidden print:block header-logo" />
        
        <div className="hidden print:block">
          <div className="header-title">LABORATORIO DEL DENIM ECUADOR</div>
          <div className="header-subtitle">Liquidación de Pagos a Operarios</div>
          <div className="meta-info">
            <p>Periodo: {dateFrom} al {dateTo}</p>
            <p>Operario: {selectedOperator === 'all' ? 'TODOS' : selectedOperator.toUpperCase()}</p>
            <p>Generado el: {fechaGenerada}</p>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card overflow-hidden shadow-2xl print:border-none print:shadow-none print:rounded-none">
          <Table className="w-full min-w-[980px] print:min-w-0 table-fixed border-collapse tabular-nums [&_th]:border [&_th]:border-border [&_td]:border [&_td]:border-border [&_th]:px-3 [&_th]:py-3 [&_td]:px-3 [&_td]:py-2.5 [&_th]:align-middle [&_td]:align-middle print:[&_th]:border-black print:[&_td]:border-black">
            <TableHeader className="bg-muted/50 print:bg-gray-100">
              <TableRow>
                <TableHead
                  onClick={() => handleSort("aprobadoFinalAt")}
                  title="Ordenar por orden de aprobación en cuaderno"
                  className="w-[5%] text-[10px] font-black uppercase text-center cursor-pointer group hover:bg-muted/80 transition-colors"
                >
                  <div className="flex items-center justify-center">
                    # <SortIcon colKey="aprobadoFinalAt" />
                  </div>
                </TableHead>
                <TableHead 
                  onClick={() => handleSort("fecha")}
                  className="w-[11%] text-[10px] font-black uppercase text-center cursor-pointer group hover:bg-muted/80 transition-colors"
                >
                  <div className="flex items-center justify-center">
                    Fecha <SortIcon colKey="fecha" />
                  </div>
                </TableHead>
                <TableHead className="w-[22%] text-[10px] font-black uppercase text-left">Cliente</TableHead>
                <TableHead 
                  onClick={() => handleSort("loteNumero")}
                  className="w-[11%] text-[10px] font-black uppercase text-center cursor-pointer group hover:bg-muted/80 transition-colors"
                >
                  <div className="flex items-center justify-center">
                    Lote <SortIcon colKey="loteNumero" />
                  </div>
                </TableHead>
                <TableHead className="w-[21%] text-[10px] font-black uppercase text-left">Manualidad</TableHead>
                <TableHead className="w-[10%] text-[10px] font-black uppercase text-right">Costo</TableHead>
                <TableHead className="w-[8%] text-[10px] font-black uppercase text-center">Cant.</TableHead>
                <TableHead className="w-[12%] text-[10px] font-black uppercase text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredData.map((w, idx) => {
                const date = toDate(w.fecha || w.fechaStr || w.workDate || w.createdAt);
                return (
                  <TableRow key={idx}>
                    <TableCell className="text-center text-[10px] font-black text-muted-foreground whitespace-nowrap">{idx + 1}</TableCell>
                    <TableCell className="text-center text-xs font-medium whitespace-nowrap">{date ? date.toLocaleDateString('es-EC') : "---"}</TableCell>
                    <TableCell className="text-left text-xs font-bold uppercase"><div className="whitespace-normal break-words leading-snug">{w.clienteNombre || "Socio"}</div></TableCell>
                    <TableCell className="text-center font-black text-blue-600 text-xs whitespace-nowrap">{w.loteNumero}</TableCell>
                    <TableCell className="text-left text-xs font-medium uppercase"><div className="whitespace-normal break-words leading-snug">{w.proceso}</div></TableCell>
                    <TableCell className="text-right font-bold text-xs text-muted-foreground whitespace-nowrap">
                      {formatCurrency(w.precioUnitario || 0)}
                    </TableCell>
                    <TableCell className="text-center font-black text-foreground whitespace-nowrap">{w.cantidad}</TableCell>
                    <TableCell className="text-right font-black text-emerald-600 whitespace-nowrap">{formatCurrency(w.total)}</TableCell>
                  </TableRow>
                );
              })}
              {filteredData.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="h-32 text-center text-muted-foreground italic uppercase text-[10px] font-bold">
                    No se encontraron registros
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
            <TableFooter className="bg-muted/20 print:bg-white">
              <TableRow>
                <TableCell colSpan={7} className="text-left text-[10px] font-black uppercase py-3.5">TOTAL A LIQUIDAR</TableCell>
                <TableCell className="text-right font-black text-foreground text-base whitespace-nowrap">{formatCurrency(totalAmount)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </div>
    </div>
  );
}
