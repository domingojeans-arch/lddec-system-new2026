"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import { Search, List, Loader2, Edit3, X, Eye, Printer, Trash2, Calendar as CalendarIcon, DollarSign, RotateCcw, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Invoice } from "@/types/invoice";
import { InvoiceTable } from "@/components/facturacion/invoice-table";
import { InvoiceForm } from "@/components/facturacion/invoice-form";
import { GroupedSamplesForm } from "@/components/facturacion/grouped-samples-form";
import { FileMinus } from "lucide-react";
import { CrearNotaCreditoModal } from "@/components/cobranzas/CrearNotaCreditoModal";
import { ReopenClosedEntryDialog } from "@/components/facturacion/reopen-closed-entry-dialog";
import { IncompleteDispatchesTab } from "@/components/facturacion/incomplete-dispatches-tab";
import { useAuth } from "@/hooks/use-auth";
import { db } from "@/lib/firebase";
import { 
  collection, 
  query, 
  orderBy, 
  addDoc, 
  updateDoc, 
  serverTimestamp,
  doc,
  deleteDoc,
  limit,
  where,
  getDocs,
  Timestamp
} from "firebase/firestore";
import { getTabCache, setTabCache, invalidateTabCachePrefix, fetchTabOnce } from "@/lib/tab-session-cache";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { 
  Sheet, 
  SheetContent, 
  SheetHeader, 
  SheetTitle,
  SheetDescription 
} from "@/components/ui/sheet";
import { InvoiceDetail } from "@/components/facturacion/invoice-detail";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";

export default function FacturacionPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const isReadOnly = user?.role === "socio";
  const userRole = (user?.role || "").toLowerCase();
  const isAdmin = userRole === "admin" || userRole === "administrador" || userRole === "superadmin";
  const canViewIncomplete = isAdmin || userRole === "facturacion";

  const _initInvoices = getTabCache<Invoice[]>(user?.uid, user?.role, "facturacion:invoices");
  const _initClients = getTabCache<any[]>(user?.uid, user?.role, "facturacion:clients");

  const [invoices, setInvoices] = useState<Invoice[]>(() => _initInvoices?.data ?? []);
  const [clients, setClients] = useState<any[]>(() => _initClients?.data ?? []);
  const [loading, setLoading] = useState(!_initInvoices);
  
  const [inputSearch, setInputSearch] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [viewingInvoice, setViewingInvoice] = useState<Invoice | null>(null);
  
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [activeMode, setActiveMode] = useState("individual");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);
  const [isNotaCreditoModalOpen, setIsNotaCreditoModalOpen] = useState(false);

  useEffect(() => {
    console.log("[Facturacion] Inicializando MutationObserver para control de overlays del body.");
    
    const handleBodyUnlock = () => {
      [0, 100, 300, 500].forEach((delay) => {
        setTimeout(() => {
          const hasOverlay = document.querySelector('[role="dialog"]') || 
                             document.querySelector('[data-radix-portal]') || 
                             document.querySelector('[data-state="open"]') ||
                             document.querySelector('.fixed.inset-0');
          
          if (!hasOverlay) {
            const bodyStyle = document.body.style;
            if (bodyStyle.pointerEvents === 'none') {
              console.log(`[Facturacion] Body bloqueado (pointerEvents) detectado sin overlays activos a los ${delay}ms. Desbloqueando.`);
              bodyStyle.pointerEvents = '';
              bodyStyle.removeProperty('pointer-events');
            }
            if (bodyStyle.overflow === 'hidden' || bodyStyle.overflow === 'clip') {
              console.log(`[Facturacion] Body bloqueado (overflow) detectado sin overlays activos a los ${delay}ms. Desbloqueando.`);
              bodyStyle.overflow = '';
              bodyStyle.removeProperty('overflow');
            }
            // También remover posibles atributos de scroll-lock si Radix los dejó colgados
            if (document.body.hasAttribute('data-scroll-locked')) {
              console.log(`[Facturacion] Atributo data-scroll-locked detectado a los ${delay}ms. Removiendo.`);
              document.body.removeAttribute('data-scroll-locked');
            }
          }
        }, delay);
      });
    };

    const observer = new MutationObserver((mutations) => {
      let checkNeeded = false;
      for (const m of mutations) {
        if (m.removedNodes.length > 0 || m.type === 'attributes') {
          checkNeeded = true;
          break;
        }
      }
      if (checkNeeded) {
        handleBodyUnlock();
      }
    });

    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });

    return () => {
      observer.disconnect();
      console.log("[Facturacion] MutationObserver desconectado.");
    };
  }, []);

  useEffect(() => {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    setDateFrom(`${firstDay.getFullYear()}-${pad(firstDay.getMonth() + 1)}-${pad(firstDay.getDate())}`);
    setDateTo(`${lastDay.getFullYear()}-${pad(lastDay.getMonth() + 1)}-${pad(lastDay.getDate())}`);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(inputSearch), 300);
    return () => clearTimeout(timer);
  }, [inputSearch]);

  const FACTURAS_TTL = 45 * 1000;
  const CLIENTS_TTL = 2 * 60 * 1000;

  // Carga controlada de facturas (caché aislada por usuario/rol; las validaciones previas a facturar consultan Firestore directo)
  const loadInvoices = useCallback(async (force: boolean = false) => {
    if (!db || !user) return;
    if (!force) {
      const cached = getTabCache<Invoice[]>(user.uid, user.role, "facturacion:invoices");
      if (cached) {
        setInvoices(cached.data);
        setLoading(false);
        if (Date.now() - cached.fetchedAt <= FACTURAS_TTL) return;
      }
    }
    try {
      const data = await fetchTabOnce(user.uid, user.role, "facturacion:invoices", async () => {
        // Quitamos orderBy y limit para que Firestore no excluya documentos sin "fechaFactura"
        const snapshot = await getDocs(query(collection(db, "facturas")));
        const list = snapshot.docs.map(docSnap => {
          const d = docSnap.data();
          let parsedDate: Date | null = null;
          if (d.fechaFactura?.toDate) parsedDate = d.fechaFactura.toDate();
          else if (d.createdAt?.toDate) parsedDate = d.createdAt.toDate();
          else if (d.invoiceDate) parsedDate = new Date(d.invoiceDate);
          else if (d.date) parsedDate = new Date(d.date);
          else if (d.timestamp) parsedDate = new Date(d.timestamp);

          return {
            id: docSnap.id,
            ...d,
            rawDate: parsedDate,
            displayDate: parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate.toLocaleDateString('es-EC') : 'S/F'
          } as any;
        });

        list.sort((a, b) => {
          const timeA = a.rawDate && !isNaN(a.rawDate.getTime()) ? a.rawDate.getTime() : 0;
          const timeB = b.rawDate && !isNaN(b.rawDate.getTime()) ? b.rawDate.getTime() : 0;
          return timeB - timeA;
        });

        return list as Invoice[];
      });

      setInvoices(data);
      setTabCache(user.uid, user.role, "facturacion:invoices", data);
    } catch (err) {
      console.warn("[Facturacion] Error cargando facturas:", err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  const loadClients = useCallback(async (force: boolean = false) => {
    if (!db || !user) return;
    if (!force) {
      const cached = getTabCache<any[]>(user.uid, user.role, "facturacion:clients");
      if (cached) {
        setClients(cached.data);
        if (Date.now() - cached.fetchedAt <= CLIENTS_TTL) return;
      }
    }
    try {
      const sorted = await fetchTabOnce(user.uid, user.role, "facturacion:clients", async () => {
        const snap = await getDocs(collection(db, "clients"));
        const mapped = snap.docs.map(d => {
          const data = d.data();
          const firstName = data.firstName || data.nombre || "";
          const lastName = data.lastName || data.apellido || "";
          const name = (data.name || `${lastName} ${firstName}`).trim().toUpperCase();
          return {
            id: d.id,
            ...data,
            firstName,
            lastName,
            name: name || "SIN NOMBRE"
          };
        });
        return mapped.sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
      });
      setClients(sorted);
      setTabCache(user.uid, user.role, "facturacion:clients", sorted);
    } catch (err) {
      console.warn("[Facturacion] Error cargando clientes:", err);
    }
  }, [user]);

  const refreshInvoices = useCallback(() => {
    invalidateTabCachePrefix(user?.uid, user?.role, "facturacion:invoices");
    loadInvoices(true);
  }, [user?.uid, user?.role, loadInvoices]);

  useEffect(() => {
    if (!user) return;
    loadInvoices(false);
    loadClients(false);
  }, [user, loadInvoices, loadClients]);

  // Revalidar facturas al recuperar foco si expiró el TTL (sincroniza facturación desde otros dispositivos)
  useEffect(() => {
    if (!user) return;
    const onFocus = () => {
      const cached = getTabCache(user.uid, user.role, "facturacion:invoices");
      if (!cached || Date.now() - cached.fetchedAt > FACTURAS_TTL) {
        loadInvoices(false);
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user, loadInvoices]);

  const filteredInvoices = useMemo(() => {
    const s = searchTerm.trim().toLowerCase();
    let fromDate: Date | null = null;
    let toDateObj: Date | null = null;
    
    if (dateFrom) fromDate = new Date(dateFrom + "T00:00:00");
    if (dateTo) toDateObj = new Date(dateTo + "T23:59:59");

    return invoices.filter(inv => {
      if (s) {
        const clientName = (inv as any).clienteNombre || inv.clientName || (inv as any).cliente || "";
        const matchesSearch = inv.numeroFactura?.toLowerCase().includes(s) || 
                              clientName.toLowerCase().includes(s) ||
                              inv.ingresoMaestroId?.toLowerCase().includes(s);
        if (!matchesSearch) return false;
      }
                            
      let matchesDate = true;
      if (fromDate || toDateObj) {
        const invDate = (inv as any).rawDate;
        if (!invDate) {
          matchesDate = false;
        } else {
          if (fromDate && invDate < fromDate) matchesDate = false;
          if (toDateObj && invDate > toDateObj) matchesDate = false;
        }
      }
      
      return matchesDate;
    });
  }, [invoices, searchTerm, dateFrom, dateTo]);

  const totalFacturadoRango = useMemo(() => {
    return filteredInvoices.reduce((acc, inv) => acc + (Number(inv.totalFactura) || 0), 0);
  }, [filteredInvoices]);

  const handleFormSubmit = async (data: any) => {
    console.log("[Facturacion] handleFormSubmit invocado. Datos recibidos:", data);
    if (isReadOnly || isSubmitting) {
      console.log("[Facturacion] Cancelando submit (ReadOnly o ya Submitting)");
      return;
    }

    // VALIDACIÓN DE UNICIDAD EN FIRESTORE
    console.log("[Facturacion] Validando unicidad de factura:", data.numeroFactura);
    setIsSubmitting(true);
    try {
      const qFacturas = query(
        collection(db, "facturas"),
        where("numeroFactura", "==", data.numeroFactura.trim().toUpperCase())
      );
      const querySnapshot = await getDocs(qFacturas);
      const isDuplicate = querySnapshot.docs.some(docSnap => {
        if (editingInvoice) {
          return docSnap.id !== editingInvoice.id;
        }
        return true;
      });

      if (isDuplicate) {
        console.warn("[Facturacion] Duplicado detectado para factura:", data.numeroFactura);
        toast({
          variant: "destructive",
          title: "Alerta de Duplicado",
          description: "El número de factura ya se encuentra registrado"
        });
        setIsSubmitting(false);
        return false;
      }
    } catch (error) {
      console.error("[Facturacion] Error al validar unicidad:", error);
      toast({
        variant: "destructive",
        title: "Error en validación",
        description: "No se pudo comprobar la unicidad del número de factura."
      });
      setIsSubmitting(false);
      return false;
    }

    try {
      const totalF = Number(data.subtotal || 0) + Number(data.iva || 0);
      const parsedDate = data.fechaFactura ? new Date(data.fechaFactura + "T12:00:00") : new Date();
      const fbTimestamp = Timestamp.fromDate(parsedDate);
      
      if (editingInvoice) {
        console.log("[Facturacion] Editando factura existente. ID:", editingInvoice.id);
        const invoiceRef = doc(db, "facturas", editingInvoice.id);
        const oldTotal = Number(editingInvoice.totalFactura) || (Number(editingInvoice.subtotal || 0) + Number(editingInvoice.iva || 0));
        const oldSaldo = Number(editingInvoice.saldoPendiente) || oldTotal;
        await updateDoc(invoiceRef, {
          ...data,
          fechaFactura: fbTimestamp,
          totalFactura: totalF,
          updatedAt: serverTimestamp(),
          saldoPendiente: totalF - (oldTotal - oldSaldo)
        });
        console.log("[Facturacion] Factura guardada en Firestore. Procediendo a actualizar entries.");
        // ACTUALIZAR NUMERO DE FACTURA EN ENTRIES SI SE EDITÓ
        try {
          const entryIdsToUpdate = data.ingresoMaestroIds || (data.ingresoMaestroId ? [data.ingresoMaestroId] : []);
          for (const eid of entryIdsToUpdate) {
            const rawEid = String(eid).trim();
            if (rawEid) {
              const entriesRef = collection(db, "entries");
              let entryDocs = await getDocs(query(entriesRef, where("entryNumber", "==", rawEid)));
              
              if (!entryDocs.empty) {
                entryDocs.forEach(async (dSnap) => {
                  await updateDoc(doc(db, "entries", dSnap.id), {
                    numeroFactura: data.numeroFactura || "FACTURADO",
                    updatedAt: serverTimestamp()
                  });
                });
              } else {
                try {
                  const docRef = doc(db, "entries", rawEid);
                  await updateDoc(docRef, {
                    numeroFactura: data.numeroFactura || "FACTURADO",
                    updatedAt: serverTimestamp()
                  });
                } catch(e) {}
              }
            }
          }
        } catch (updateErr) {
          console.error("Error updating entries state on edit:", updateErr);
        }

        refreshInvoices();
        toast({ title: "Documento Actualizado" });
        setIsSheetOpen(false);
        return true;
      } else {
        const payload = {
          ...data,
          totalFactura: totalF,
          fechaFactura: fbTimestamp,
          diasCredito: Number(data.diasCredito ?? 30),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          estadoCobranza: data.estadoCobranza || "Por Cobrar",
          saldoPendiente: data.saldoPendiente !== undefined ? data.saldoPendiente : totalF,
          pagosYajustes: []
        };
        const newInvoice = await addDoc(collection(db, "facturas"), payload);
        toast({ title: "Documento Emitido" });

        // UPDATE ENTRIES STATUS TO "FACTURADO"
        try {
          const entryIdsToUpdate = data.ingresoMaestroIds || (data.ingresoMaestroId ? [data.ingresoMaestroId] : []);
          for (const eid of entryIdsToUpdate) {
            const rawEid = String(eid).trim();
            if (rawEid) {
              const entriesRef = collection(db, "entries");
              let entryDocs = await getDocs(query(entriesRef, where("entryNumber", "==", rawEid)));
              
              if (!entryDocs.empty) {
                entryDocs.forEach(async (dSnap) => {
                  await updateDoc(doc(db, "entries", dSnap.id), {
                    estadoFacturacion: "FACTURADO",
                    numeroFactura: data.numeroFactura || "FACTURADO",
                    facturaId: newInvoice.id,
                    updatedAt: serverTimestamp()
                  });
                });
              } else {
                try {
                  const docRef = doc(db, "entries", rawEid);
                  await updateDoc(docRef, {
                    estadoFacturacion: "FACTURADO",
                    numeroFactura: data.numeroFactura || "FACTURADO",
                    facturaId: newInvoice.id,
                    updatedAt: serverTimestamp()
                  });
                } catch(e) {}
              }
            }
          }
        } catch (updateErr) {
          console.error("Error updating entries state:", updateErr);
        }
        
        refreshInvoices();
        return true;
      }
    } catch (error) {
      console.error("[Facturacion] Error al guardar factura:", error);
      toast({ variant: "destructive", title: "Error al guardar" });
      return false;
    } finally {
      console.log("[Facturacion] handleFormSubmit finalizado. Restableciendo isSubmitting = false.");
      setIsSubmitting(false);
    }
  };

  const handleViewInvoice = useCallback((inv: Invoice) => {
    setViewingInvoice(inv);
    setIsDetailOpen(true);
  }, []);

  const handleEdit = useCallback((invoice: Invoice) => {
    if (isReadOnly) return;
    setEditingInvoice(invoice);
    setIsSheetOpen(true);
  }, [isReadOnly]);

  const handleDelete = useCallback(async (id: string) => {
    const userRole = (user?.role || "").toLowerCase();
    const canAnular = userRole === "admin" || userRole === "administrador" || userRole === "facturacion";

    if (isReadOnly || !canAnular) {
      toast({ variant: "destructive", title: "Acceso Denegado" });
      return;
    }
    try {
      const invoiceRef = doc(db, "facturas", id);
      await updateDoc(invoiceRef, {
        estadoCobranza: "ANULADA",
        estado: "ANULADA",
        estadoCobro: "ANULADA",
        saldoPendiente: 0,
        updatedAt: serverTimestamp()
      });
      refreshInvoices();
      toast({ title: "Factura Anulada" });
    } catch (error) {
      console.error("[Facturacion] Error al anular factura:", error);
      toast({ variant: "destructive", title: "Error" });
    }
  }, [user?.role, isReadOnly, toast, refreshInvoices]);

  const handleDeleteFully = useCallback(async (invoice: Invoice) => {
    const userRole = (user?.role || "").toLowerCase();
    const canAnular = userRole === "admin" || userRole === "administrador" || userRole === "facturacion";

    if (isReadOnly || !canAnular) {
      toast({ variant: "destructive", title: "Acceso Denegado" });
      return;
    }
    try {
      await deleteDoc(doc(db, "facturas", invoice.id));
      
      const entryIdsToUpdate = invoice.ingresoMaestroIds || (invoice.ingresoMaestroId ? [invoice.ingresoMaestroId] : []);
      for (const eid of entryIdsToUpdate) {
        const rawEid = String(eid).trim();
        if (rawEid) {
          const entriesRef = collection(db, "entries");
          let entryDocs = await getDocs(query(entriesRef, where("entryNumber", "==", rawEid)));
          
          if (!entryDocs.empty) {
            entryDocs.forEach(async (dSnap) => {
              await updateDoc(doc(db, "entries", dSnap.id), {
                estadoFacturacion: "PENDIENTE",
                numeroFactura: "-",
                facturaId: null,
                updatedAt: serverTimestamp()
              });
            });
          } else {
            try {
              const docRef = doc(db, "entries", rawEid);
              await updateDoc(docRef, {
                estadoFacturacion: "PENDIENTE",
                numeroFactura: "-",
                facturaId: null,
                updatedAt: serverTimestamp()
              });
            } catch(e) {}
          }
        }
      }
      
      refreshInvoices();
      toast({ title: "Factura Eliminada", description: "El registro y sus ingresos vinculados han sido revertidos." });
    } catch (error) {
      console.error("[Facturacion] Error al eliminar factura:", error);
      toast({ variant: "destructive", title: "Error" });
    }
  }, [user?.role, isReadOnly, toast, refreshInvoices]);

  return (
    <div className="min-h-screen bg-background pb-20 space-y-10 animate-in fade-in duration-700">
      <div className="max-w-[1600px] mx-auto space-y-1">
        <h1 className="text-5xl font-black text-foreground tracking-tighter uppercase">Facturación Industrial</h1>
        <p className="text-primary text-xs font-black uppercase tracking-[0.3em]">Módulo de Emisión y Control Fiscal</p>
        {isReadOnly && <Badge className="bg-amber-500 text-white border-none font-bold uppercase text-[10px] px-3 mt-2">Modo Solo Lectura</Badge>}
      </div>

      {!isReadOnly && (
        <div className="max-w-[1600px] mx-auto">
          <Tabs value={activeMode} onValueChange={setActiveMode} className="w-full">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 sm:gap-4 mb-6 sm:mb-10">
              <TabsList className="bg-muted/30 border border-border p-1.5 h-auto lg:h-14 w-full lg:w-fit rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:inline-flex gap-1.5 sm:gap-2">
                <TabsTrigger value="individual" className="w-full lg:w-auto min-h-[44px] px-4 lg:px-10 py-2.5 lg:py-0 lg:h-full rounded-xl data-[state=active]:bg-primary data-[state=active]:text-white font-black text-[11px] lg:text-[10px] uppercase tracking-wider lg:tracking-widest transition-all whitespace-normal text-center">Facturar Individual</TabsTrigger>
                <TabsTrigger value="muestras" className="w-full lg:w-auto min-h-[44px] px-4 lg:px-10 py-2.5 lg:py-0 lg:h-full rounded-xl data-[state=active]:bg-primary data-[state=active]:text-white font-black text-[11px] lg:text-[10px] uppercase tracking-wider lg:tracking-widest transition-all whitespace-normal text-center">Facturar Muestras</TabsTrigger>
                {canViewIncomplete && (
                  <TabsTrigger 
                    value="incompletos" 
                    className="w-full sm:col-span-2 lg:col-span-1 lg:w-auto min-h-[44px] px-4 lg:px-8 py-2.5 lg:py-0 lg:h-full rounded-xl data-[state=active]:bg-primary data-[state=active]:text-white font-black text-[11px] lg:text-[10px] uppercase tracking-wider lg:tracking-widest transition-all gap-2 whitespace-normal text-center leading-tight"
                  >
                    <Truck className="h-4 w-4 shrink-0" />
                    <span>Despachos Incompletos / Por Facturar</span>
                  </TabsTrigger>
                )}
              </TabsList>

              {isAdmin && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsReopenModalOpen(true)}
                  className="w-full lg:w-auto min-h-[44px] h-12 lg:h-14 px-4 lg:px-6 rounded-2xl border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 font-black text-[10px] uppercase tracking-wider lg:tracking-widest gap-2 shadow-sm"
                >
                  <RotateCcw className="h-4 w-4 shrink-0" />
                  Reabrir Ingreso Cerrado
                </Button>
              )}
            </div>
            <TabsContent value="individual" className="mt-0 outline-none"><InvoiceForm clients={clients} onSubmit={handleFormSubmit} onCancel={() => {}} isSubmitting={isSubmitting} /></TabsContent>
            <TabsContent value="muestras" className="mt-0 outline-none"><GroupedSamplesForm clients={clients} onSubmit={handleFormSubmit} onCancel={() => {}} isSubmitting={isSubmitting} /></TabsContent>
            {canViewIncomplete && (
              <TabsContent value="incompletos" className="mt-0 outline-none">
                <IncompleteDispatchesTab invoices={invoices} />
              </TabsContent>
            )}
          </Tabs>
        </div>
      )}

      {activeMode !== "incompletos" && (
        <div className="max-w-[1600px] mx-auto pt-10 sm:pt-16 border-t border-border">
          <Card className="rounded-2xl sm:rounded-[2.5rem] border border-border shadow-premium overflow-hidden bg-card">
            <div className="p-4 sm:p-6 md:p-10 space-y-6 sm:space-y-10">
              <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-6">
                <div className="flex items-center gap-3 sm:gap-4">
                  <div className="h-12 w-12 sm:h-14 sm:w-14 bg-primary/10 rounded-2xl flex items-center justify-center text-primary shrink-0"><List className="h-6 w-6 sm:h-7 sm:w-7" /></div>
                  <div><h3 className="text-xl sm:text-3xl font-black text-foreground tracking-tight uppercase">Historial de Facturas</h3></div>
                </div>
                
                <div className="flex flex-col md:flex-row items-stretch md:items-end gap-3 sm:gap-4">
                  <div className="space-y-2">
                    <span className="text-[10px] font-black uppercase text-muted-foreground ml-1">Desde</span>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="outline" className="w-full md:w-[150px] h-14 erp-input bg-background justify-start text-left font-bold text-xs">
                          <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
                          {dateFrom ? format(parseISO(dateFrom), "dd/MM/yyyy") : "Todas..."}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0 rounded-2xl border-none shadow-2xl" align="start">
                        <Calendar mode="single" selected={dateFrom ? parseISO(dateFrom) : undefined} onSelect={(d) => setDateFrom(d ? format(d, "yyyy-MM-dd") : "")} locale={es} />
                      </PopoverContent>
                    </Popover>
                  </div>
                  
                  <div className="space-y-2">
                    <span className="text-[10px] font-black uppercase text-muted-foreground ml-1">Hasta</span>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="outline" className="w-full md:w-[150px] h-14 erp-input bg-background justify-start text-left font-bold text-xs">
                          <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
                          {dateTo ? format(parseISO(dateTo), "dd/MM/yyyy") : "Todas..."}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0 rounded-2xl border-none shadow-2xl" align="start">
                        <Calendar mode="single" selected={dateTo ? parseISO(dateTo) : undefined} onSelect={(d) => setDateTo(d ? format(d, "yyyy-MM-dd") : "")} locale={es} />
                      </PopoverContent>
                    </Popover>
                  </div>

                  <div className="relative w-full md:w-[280px] space-y-2">
                    <span className="text-[10px] font-black uppercase text-muted-foreground ml-1">Búsqueda Rápida</span>
                    <div className="relative">
                      <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                      <Input placeholder="Cliente, factura..." className="pl-12 erp-input h-14 rounded-2xl" value={inputSearch} onChange={e => setInputSearch(e.target.value)} />
                    </div>
                  </div>
                </div>
              </div>
              
              <div className="bg-primary/5 p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-primary/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 bg-primary/20 rounded-xl flex items-center justify-center shrink-0"><DollarSign className="h-5 w-5 text-primary" /></div>
                  <p className="text-xs font-black text-primary uppercase tracking-widest">Total Facturado (Rango)</p>
                </div>
                <p className="text-2xl sm:text-3xl font-black text-primary">${totalFacturadoRango.toFixed(2)}</p>
              </div>
              <InvoiceTable 
                invoices={filteredInvoices} 
                onView={handleViewInvoice} 
                onEdit={handleEdit} 
                onDelete={handleDelete} 
                onDeleteFully={handleDeleteFully}
                onPrint={handleViewInvoice} 
                userRole={user?.role}
              />
            </div>
          </Card>
        </div>
      )}

      <Dialog open={isDetailOpen} onOpenChange={(open) => {
        console.log(`[Facturacion] Detail Dialog onOpenChange: ${open}`);
        setIsDetailOpen(open);
        if (!open) {
          console.log("[Facturacion] Limpiando viewingInvoice");
          setViewingInvoice(null);
        }
      }}>
        <DialogContent className="sm:max-w-[1000px] bg-card border-border text-foreground p-0 overflow-hidden rounded-2xl sm:rounded-[2.5rem] shadow-premium-lg">
          <div className="max-h-[85dvh] overflow-y-auto p-4 sm:p-8 md:p-12">
            <DialogHeader className="mb-6 sm:mb-10 border-b border-border pb-4 sm:pb-6 pr-10"><DialogTitle className="text-2xl sm:text-4xl font-black uppercase tracking-tight">Detalle de Factura</DialogTitle></DialogHeader>
            {viewingInvoice && <InvoiceDetail invoice={viewingInvoice} />}
          </div>
        </DialogContent>
      </Dialog>

      <Sheet open={isSheetOpen} onOpenChange={(open) => {
        console.log(`[Facturacion] Edit Sheet onOpenChange: ${open}`);
        setIsSheetOpen(open);
        if (!open) {
          console.log("[Facturacion] Limpiando editingInvoice");
          setEditingInvoice(null);
        }
      }}>
        <SheetContent side="right" className="w-full sm:max-w-[800px] overflow-y-auto bg-card border-l border-border p-4 sm:p-8 md:p-10">
          <SheetHeader className="mb-10">
            <SheetTitle className="text-3xl font-black uppercase tracking-tight">Editar Factura</SheetTitle>
            <SheetDescription className="text-xs font-bold uppercase tracking-widest">
              Modifique los datos fiscales del documento.
            </SheetDescription>
          </SheetHeader>
          {editingInvoice && (
            <InvoiceForm
              clients={clients}
              onSubmit={handleFormSubmit}
              onCancel={() => {
                setIsSheetOpen(false);
              }}
              initialData={editingInvoice}
              isSubmitting={isSubmitting}
            />
          )}
        </SheetContent>
      </Sheet>

      {/* Modal Dialog para Reabrir Ingreso Cerrado Sin Factura */}
      <ReopenClosedEntryDialog
        isOpen={isReopenModalOpen}
        onClose={() => setIsReopenModalOpen(false)}
        user={user}
      />
    </div>
  );
}
