
"use client";

import React, { useState, useEffect } from "react";
import { 
  FileText, 
  Loader2, 
  BarChart3, 
  ClipboardCheck, 
  Database,
  Search
} from "lucide-react";
import { db } from "@/lib/firebase";
import { collection, getDocs, query } from "firebase/firestore";
import { ReportGeneratorPanel } from "@/components/informes/report-generator-panel";
import { AuditLotPanel } from "@/components/informes/audit-lot-panel";
import { AuditMaestroPanel } from "@/components/informes/audit-maestro-panel";
import { AuditOutputPanel } from "@/components/informes/audit-output-panel";
import { AuditInvoicePanel } from "@/components/informes/audit-invoice-panel";
import { useAuth } from "@/hooks/use-auth";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { getTabCache, setTabCache, fetchTabOnce } from "@/lib/tab-session-cache";

export default function InformesPage() {
  const { user } = useAuth();
  const isReadOnly = user?.role === "socio";
  const _initClients = getTabCache<any[]>(user?.uid, user?.role, "informes:clients");

  const [mounted, setMounted] = useState(false);
  const [loadingClients, setLoadingClients] = useState(!_initClients);
  const [clients, setClients] = useState<any[]>(() => _initClients?.data ?? []);

  useEffect(() => {
    setMounted(true);
    if (!db || !user) return;

    let cancelled = false;
    const loadClientsList = (force = false) => {
      if (!force) {
        const cached = getTabCache<any[]>(user.uid, user.role, "informes:clients");
        if (cached) {
          setClients(cached.data);
          setLoadingClients(false);
          if (Date.now() - cached.fetchedAt <= 2 * 60 * 1000) return;
        }
      }

      fetchTabOnce(user.uid, user.role, force ? `informes:clients:${Date.now()}` : "informes:clients", async () => {
        const snap = await getDocs(collection(db, "clients"));
        const data = snap.docs.map(d => ({ id: d.id, ...d.data() } as any));
        return data.sort((a, b) => {
          const nameA = (a.name || a.nombre || "").trim().toUpperCase();
          const nameB = (b.name || b.nombre || "").trim().toUpperCase();
          return nameA.localeCompare(nameB, 'es', { sensitivity: 'base' });
        });
      }).then((sorted) => {
        if (cancelled) return;
        setClients(sorted);
        setTabCache(user.uid, user.role, "informes:clients", sorted);
      }).catch((e) => {
        console.error("Error loading clients for reports:", e);
      }).finally(() => {
        if (!cancelled) setLoadingClients(false);
      });
    };

    loadClientsList(false);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        loadClientsList(true);
      }
    };
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [user]);

  if (!mounted) return null;

  return (
    <div className="min-h-screen bg-background pb-20 text-foreground">
      <div className="max-w-[1600px] mx-auto space-y-10 animate-in fade-in duration-700">
        
        <div className="space-y-1 print:hidden">
          <h1 className="text-5xl font-black tracking-tighter uppercase">Inteligencia Industrial</h1>
          <p className="text-primary text-xs font-black uppercase tracking-[0.3em]">Auditoría y Análisis LDDEC v2.0</p>
          {isReadOnly && <Badge className="bg-amber-500 text-white border-none font-bold uppercase text-[10px] px-3 mt-2">Modo Solo Lectura</Badge>}
        </div>

        {loadingClients ? (
          <div className="h-64 flex flex-col items-center justify-center gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary/30" />
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Iniciando Motor de Datos...</p>
          </div>
        ) : (
          <Tabs defaultValue="reportes" className="w-full space-y-6 sm:space-y-10">
            <TabsList className="bg-muted/30 p-1.5 h-auto sm:h-14 rounded-2xl w-full sm:w-fit grid grid-cols-1 sm:inline-flex gap-1.5 sm:gap-2 border border-border print:hidden">
              <TabsTrigger value="reportes" className="w-full sm:w-auto min-h-[44px] px-4 sm:px-8 sm:h-full rounded-xl data-[state=active]:bg-card data-[state=active]:shadow-md font-bold text-xs uppercase tracking-wider sm:tracking-widest flex items-center justify-center gap-2">
                <FileText className="h-4 w-4 shrink-0" /> Generador de Informes
              </TabsTrigger>
              <TabsTrigger value="auditorias" className="w-full sm:w-auto min-h-[44px] px-4 sm:px-8 sm:h-full rounded-xl data-[state=active]:bg-card data-[state=active]:shadow-md font-bold text-xs uppercase tracking-wider sm:tracking-widest flex items-center justify-center gap-2">
                <Database className="h-4 w-4 shrink-0" /> Centro de Auditoría
              </TabsTrigger>
            </TabsList>

            <TabsContent value="reportes" className="mt-0 outline-none">
              <ReportGeneratorPanel clients={clients} onClientsUpdated={setClients} />
            </TabsContent>

            <TabsContent value="auditorias" className="mt-0 space-y-10 outline-none">
              <div className="grid grid-cols-1 gap-10">
                <AuditLotPanel />
                <AuditMaestroPanel />
                <AuditOutputPanel />
                {user?.role === "admin" && <AuditInvoicePanel />}
              </div>
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}
