"use client";

import React, { useMemo, useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Printer, TrendingUp, Zap, Layers, Download, Loader2 } from "lucide-react";
import { exportReportToPdf } from "@/lib/pdfExport";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { toDate } from "@/lib/toDate";

interface ManualWorksDetailedReportProps {
  manualWorks: any[];
  dateFrom: string;
  dateTo: string;
}

export function ManualWorksDetailedReport({ manualWorks, dateFrom, dateTo }: ManualWorksDetailedReportProps) {
  const [fechaGenerada, setFechaGenerada] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const handleExportPdf = async () => {
    setIsExporting(true);
    try {
      await exportReportToPdf("manual-works-report", {
        filename: `trazabilidad-manualidades-${dateFrom || 'inicio'}-al-${dateTo || 'fin'}.pdf`,
        landscape: true,
      });
    } catch (err) {
      console.error("Error al exportar PDF manualidades:", err);
    } finally {
      setIsExporting(false);
    }
  };

  useEffect(() => {
    setFechaGenerada(new Date().toLocaleString('es-EC'));
  }, []);

  const sortedWorks = useMemo(() => {
    const startStr = dateFrom;
    const endStr = dateTo;

    return [...manualWorks]
      .filter(work => {
        const d = toDate(work.fecha || work.fechaStr || work.workDate || work.createdAt);
        if (!d) return true; // Si no hay fecha, lo dejamos pasar por seguridad en este informe detallado
        const workDateStr = d.toISOString().split('T')[0];
        return workDateStr >= startStr && workDateStr <= endStr;
      })
      .sort((a, b) => {
        const dateA = toDate(a.fecha || a.fechaStr || a.createdAt);
        const dateB = toDate(b.fecha || b.fechaStr || b.createdAt);
        return (dateB?.getTime() || 0) - (dateA?.getTime() || 0);
      });
  }, [manualWorks, dateFrom, dateTo]);

  const totals = useMemo(() => {
    const totalPrendas = sortedWorks.reduce((acc, curr) => acc + Number(curr.cantidad || 0), 0);
    const totalInversion = sortedWorks.reduce((acc, curr) => acc + Number(curr.total || 0), 0);
    return { totalPrendas, totalInversion, totalRegistros: sortedWorks.length };
  }, [sortedWorks]);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  return (
    <div className="space-y-10 animate-in fade-in duration-500 print:m-0 print:p-0">
      <style jsx global>{`
        @media print {
          @page { size: A4 landscape; margin: 6mm 8mm 6mm 8mm; }
          body { margin: 0; padding: 0; background: white !important; }
          #manual-works-report {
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

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-4 print-hidden">
        <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight">Trazabilidad de Manualidades</h2>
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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 print-hidden">
        <Card className="bg-card border-border shadow-sm rounded-[1.5rem]">
          <CardContent className="p-8">
            <p className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.3em] mb-4">Prendas Procesadas</p>
            <div className="flex items-end justify-between">
              <span className="text-6xl font-black tracking-tighter">{totals.totalPrendas.toLocaleString('es-ES')}</span>
              <Layers className="h-10 w-10 text-primary/20" />
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border shadow-sm rounded-[1.5rem]">
          <CardContent className="p-8">
            <p className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.3em] mb-4">Inversión Producción</p>
            <div className="flex items-end justify-between">
              <span className="text-6xl font-black tracking-tighter text-emerald-600">{formatCurrency(totals.totalInversion)}</span>
              <TrendingUp className="h-10 w-10 text-emerald-500/20" />
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border shadow-sm rounded-[1.5rem]">
          <CardContent className="p-8">
            <p className="text-[10px] font-black text-primary uppercase tracking-[0.3em] mb-4">Registros</p>
            <div className="flex items-end justify-between">
              <span className="text-6xl font-black tracking-tighter text-primary">{totals.totalRegistros}</span>
              <Zap className="h-10 w-10 text-primary/20" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div id="manual-works-report">
        <img src="/logo-lddec.png" alt="Logo" className="hidden print:block header-logo" />
        
        <div className="hidden print:block">
          <div className="header-title">LABORATORIO DEL DENIM ECUADOR</div>
          <div className="header-subtitle">Informe Detallado de Manualidades</div>
          <div className="meta-info">
            <p>Periodo: {dateFrom} al {dateTo}</p>
            <p>Generado el: {fechaGenerada}</p>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card overflow-hidden shadow-2xl print:border-none print:shadow-none print:rounded-none">
          <Table className="w-full min-w-[820px] print:min-w-0 table-fixed border-collapse tabular-nums [&_th]:border [&_th]:border-border [&_td]:border [&_td]:border-border [&_th]:px-3 [&_th]:py-3 [&_td]:px-3 [&_td]:py-2.5 [&_th]:align-middle [&_td]:align-middle print:[&_th]:border-black print:[&_td]:border-black">
            <TableHeader className="bg-muted/50 print:bg-gray-100">
              <TableRow>
                <TableHead className="w-[11%] text-[10px] font-black uppercase text-center">Fecha</TableHead>
                <TableHead className="w-[24%] text-[10px] font-black uppercase text-left">Operario</TableHead>
                <TableHead className="w-[12%] text-[10px] font-black uppercase text-center">Lote</TableHead>
                <TableHead className="w-[29%] text-[10px] font-black uppercase text-left">Proceso / Prenda</TableHead>
                <TableHead className="w-[10%] text-[10px] font-black uppercase text-right">Cant.</TableHead>
                <TableHead className="w-[14%] text-[10px] font-black uppercase text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedWorks.map((work, idx) => {
                const date = toDate(work.fecha || work.fechaStr || work.workDate || work.createdAt);
                const dateStr = date ? date.toLocaleDateString('es-EC') : "S/F";
                return (
                  <TableRow key={idx}>
                    <TableCell className="text-center text-xs font-medium whitespace-nowrap">{dateStr}</TableCell>
                    <TableCell className="text-left text-xs font-bold uppercase"><div className="whitespace-normal break-words leading-snug">{work.operarioNombre}</div></TableCell>
                    <TableCell className="text-center font-black text-blue-600 text-xs whitespace-nowrap">{work.loteNumero}</TableCell>
                    <TableCell className="text-left">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-black uppercase truncate">{work.proceso}</span>
                        <span className="text-[9px] font-medium text-muted-foreground">{work.tipoPrenda}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-sm font-black whitespace-nowrap">{work.cantidad}</TableCell>
                    <TableCell className="text-right font-black text-emerald-600 whitespace-nowrap">{formatCurrency(work.total)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter className="bg-muted/20 print:bg-white">
              <TableRow>
                <TableCell colSpan={4} className="text-left text-[10px] font-black uppercase py-3.5">TOTALES DEL REPORTE</TableCell>
                <TableCell className="text-right font-black text-foreground text-base whitespace-nowrap">{totals.totalPrendas}</TableCell>
                <TableCell className="text-right font-black text-emerald-600 text-base whitespace-nowrap">{formatCurrency(totals.totalInversion)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </div>
    </div>
  );
}
