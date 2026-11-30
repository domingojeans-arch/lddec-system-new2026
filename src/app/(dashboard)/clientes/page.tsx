
"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import { Search, Building2, UserPlus, Filter, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { Client, ClientInput } from "@/types/client";
import { ClientTable } from "@/components/clientes/client-table";
import { ClientForm } from "@/components/clientes/client-form";
import { useAuth } from "@/hooks/use-auth";
import { db } from "@/lib/firebase";
import { 
  collection, 
  getDocs, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  query
} from "firebase/firestore";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  CLIENTES_TTL_MS,
  getClientesCache,
  setClientesCache,
  invalidateClientesCache,
  fetchClientesOnce,
} from "@/lib/clientes-session-cache";

function mapClientsSnapshot(docs: any[]): Client[] {
  const clientsData = docs.map(docSnap => {
    const data = docSnap.data();
    
    const rawClass = (data.classification || data.clasificacion || "nacional").toString().toLowerCase().trim();
    let normalizedClass: "nacional" | "socio" | "especial" | "moroso" | "temporal" = "nacional";

    if (rawClass.includes("temporal")) normalizedClass = "temporal";
    else if (rawClass.includes("moroso")) normalizedClass = "moroso";
    else if (rawClass.includes("socio")) normalizedClass = "socio";
    else if (rawClass.includes("especial")) normalizedClass = "especial";
    else if (rawClass.includes("nacional")) normalizedClass = "nacional";

    const fName = (data.firstName || data.nombre || "").toString().trim();
    const lName = (data.lastName || data.apellido || "").toString().trim();

    return {
      id: docSnap.id,
      ...data,
      firstName: fName,
      lastName: lName,
      idNumber: data.idNumber || data.identificacion || data.ruc || data.cedula || "",
      baseDebt: Number(data.baseDebt !== undefined ? data.baseDebt : (data.saldoInicial !== undefined ? data.saldoInicial : 0)),
      classification: normalizedClass,
      parentClientId: data.parentClientId || "",
      parentClientName: data.parentClientName || ""
    } as Client;
  });

  return clientsData.sort((a, b) => {
    const nameA = (a.name || a.nombre || `${a.lastName} ${a.firstName}`).trim().toUpperCase();
    const nameB = (b.name || b.nombre || `${b.lastName} ${b.firstName}`).trim().toUpperCase();
    return nameA.localeCompare(nameB, 'es', { sensitivity: 'base' });
  });
}

export default function ClientesPage() {
  const { toast } = useToast();
  const { user, loading: authLoading } = useAuth();

  const _initCache = getClientesCache(user?.uid, user?.role);
  const [clients, setClients] = useState<Client[]>(() => _initCache?.clients ?? []);
  const [loading, setLoading] = useState(!_initCache);
  const [inputSearch, setInputSearch] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "regular" | "temporal">("all");
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | undefined>(undefined);

  const isReadOnly = user?.role === "socio";

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(inputSearch), 200);
    return () => clearTimeout(timer);
  }, [inputSearch]);

  const loadClients = useCallback(async (force: boolean = false) => {
    if (!db || !user) return;

    if (!force) {
      const cached = getClientesCache(user.uid, user.role);
      if (cached) {
        setClients(cached.clients);
        setLoading(false);
        if (Date.now() - cached.fetchedAt <= CLIENTES_TTL_MS) {
          return;
        }
      } else {
        setLoading(true);
      }
    }

    try {
      const sorted = await fetchClientesOnce(user.uid, user.role, async () => {
        const snapshot = await getDocs(query(collection(db, "clients")));
        return mapClientsSnapshot(snapshot.docs);
      });
      setClients(sorted);
      setClientesCache(user.uid, user.role, sorted);
    } catch (error) {
      console.error("Error fetching clients:", error);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    loadClients(false);
  }, [authLoading, user, loadClients]);

  // Revalidar en segundo plano al volver a enfocar la ventana si la caché expiró (cambios desde otros dispositivos)
  useEffect(() => {
    if (!user) return;
    const onFocus = () => {
      const cached = getClientesCache(user.uid, user.role);
      if (!cached || Date.now() - cached.fetchedAt > CLIENTES_TTL_MS) {
        loadClients(false);
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user, loadClients]);

  const isBodeguero = user?.role === "bodega";

  const canEdit = useMemo(() => {
    if (!user || isReadOnly) return false;
    const allowed = ["admin", "administrador", "facturacion", "cobranzas", "contador", "socio", "bodega"];
    return allowed.includes(user.role || "");
  }, [user, isReadOnly]);

  const canDelete = useMemo(() => {
    if (!user || isReadOnly) return false;
    return (user.role as any) === "admin" || (user.role as any) === "administrador";
  }, [user, isReadOnly]);

  const hideFinancials = isBodeguero;

  const counts = useMemo(() => {
    const temporal = clients.filter(c => c.classification === "temporal").length;
    const regular = clients.length - temporal;
    return { all: clients.length, regular, temporal };
  }, [clients]);

  const filteredClients = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const rawTerm = searchTerm.trim();
    if (!term && typeFilter === "all") return clients;
    return clients.filter(c => {
      if (typeFilter === "regular" && c.classification === "temporal") return false;
      if (typeFilter === "temporal" && c.classification !== "temporal") return false;
      if (!term) return true;
      return (c.name || "").toLowerCase().includes(term) || (c.idNumber || "").includes(rawTerm);
    });
  }, [clients, searchTerm, typeFilter]);

  const handleOpenNew = useCallback(() => {
    if (!canEdit) {
      toast({ variant: "destructive", title: "Acceso Denegado" });
      return;
    }
    setEditingClient(undefined);
    setIsSheetOpen(true);
  }, [canEdit, toast]);

  const handleEdit = useCallback((client: Client) => {
    if (!canEdit) {
      toast({ variant: "destructive", title: "Acceso Denegado" });
      return;
    }
    setEditingClient(client);
    setIsSheetOpen(true);
  }, [canEdit, toast]);

  const handleView = useCallback((client: Client) => {
    setEditingClient(client);
    setIsSheetOpen(true);
  }, []);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const handleDelete = useCallback(async (id: string) => {
    if (!canDelete) {
      toast({ variant: "destructive", title: "Acceso Denegado", description: "No tiene permisos para eliminar registros." });
      return;
    }
    
    try {
      await deleteDoc(doc(db, "clients", id));
      invalidateClientesCache();
      await loadClients(true);
      toast({ title: "Socio eliminado", description: "El registro ha sido retirado de la base de datos." });
    } catch (error) {
      console.error("Error deleting client:", error);
      toast({ variant: "destructive", title: "Error", description: "No se pudo eliminar el registro." });
    }
  }, [canDelete, toast, loadClients]);

  const handleFormSubmit = async (data: ClientInput) => {
    if (!canEdit) {
      toast({ variant: "destructive", title: "Modo Solo Lectura", description: "No tienes permisos para guardar cambios." });
      setIsSheetOpen(false);
      return;
    }

    try {
      const payload: any = {
        ...data,
        name: `${data.lastName || ""} ${data.firstName || ""}`.trim() || (data as any).name || "",
        updatedAt: new Date().toISOString()
      };

      const cleanPayload = Object.keys(payload).reduce((acc: any, key) => {
        if (payload[key] !== undefined) {
          acc[key] = payload[key];
        }
        return acc;
      }, {});

      if (editingClient) {
        await updateDoc(doc(db, "clients", editingClient.id), cleanPayload);
        toast({ title: "Cliente Actualizado" });
      } else {
        await addDoc(collection(db, "clients"), {
          ...cleanPayload,
          createdAt: new Date().toISOString(),
          createdBy: user?.displayName || "system"
        });
        toast({ title: "Cliente Registrado" });
      }
      invalidateClientesCache();
      setIsSheetOpen(false);
      await loadClients(true);
    } catch (error) {
      console.error("Error saving client:", error);
      toast({ 
        variant: "destructive", 
        title: "Error al guardar", 
        description: "Verifique su conexión o permisos de escritura." 
      });
    }
  };

  return (
    <div className="space-y-8 max-w-[1600px] auto mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-4xl font-black text-foreground tracking-tighter uppercase">Clientes</h1>
          {isReadOnly && <Badge className="bg-amber-500 text-white border-none font-bold uppercase text-[10px] px-3 mt-2">Modo Solo Lectura</Badge>}
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" className="bg-card border-border text-muted-foreground font-bold h-10 gap-2">
            <Download className="h-4 w-4" /> Exportar
          </Button>
          {canEdit && (
            <Button onClick={handleOpenNew} className="bg-primary hover:bg-primary/90 text-white font-bold h-10 px-6 gap-2 rounded-lg shadow-premium">
              <UserPlus className="h-4 w-4" /> Nuevo Cliente
            </Button>
          )}
        </div>
      </div>

      <div className="bg-card p-4 rounded-xl border border-border flex flex-col lg:flex-row items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-center gap-3 w-full lg:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por cédula o RUC..." className="pl-10 erp-input" value={inputSearch} onChange={e => setInputSearch(e.target.value)} />
          </div>

          <div className="flex items-center gap-1 p-1 bg-muted/40 rounded-xl border border-border w-full sm:w-auto justify-center">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setTypeFilter("all")}
              className={cn(
                "h-8 px-3 text-xs font-bold rounded-lg transition-all",
                typeFilter === "all" ? "bg-primary text-white shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              Todos ({counts.all})
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setTypeFilter("regular")}
              className={cn(
                "h-8 px-3 text-xs font-bold rounded-lg transition-all",
                typeFilter === "regular" ? "bg-primary text-white shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              Habituales / Socios ({counts.regular})
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setTypeFilter("temporal")}
              className={cn(
                "h-8 px-3 text-xs font-bold rounded-lg transition-all",
                typeFilter === "temporal" ? "bg-amber-600 text-white shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              Temporales / Muestras ({counts.temporal})
            </Button>
          </div>
        </div>

        <div className="h-11 flex items-center px-4 bg-muted/30 border border-border rounded-lg text-[10px] font-black uppercase tracking-widest text-muted-foreground self-end lg:self-auto">
          {loading ? (
            <Loader2 className="h-3 w-3 animate-spin mr-2" />
          ) : (
            <span className="text-primary mr-1.5">{filteredClients.length}</span>
          )}
          Registros
        </div>
      </div>

      <div className="min-h-[400px]">
        {loading ? (
          <div className="h-64 flex flex-col items-center justify-center space-y-4">
            <Loader2 className="h-12 w-12 animate-spin text-primary/20" />
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Sincronizando con Firestore...</p>
          </div>
        ) : filteredClients.length > 0 ? (
          <ClientTable 
            clients={filteredClients} 
            allClients={clients}
            onEdit={handleEdit} 
            onView={handleView} 
            onPrint={handlePrint} 
            onDelete={handleDelete} 
            hideFinancials={hideFinancials}
            canDelete={canDelete}
          />
        ) : (
          <div className="h-64 rounded-xl border border-dashed border-border flex flex-col items-center justify-center text-muted-foreground bg-muted/10">
            <Building2 className="h-12 w-12 mb-4 opacity-20" />
            <p className="font-bold text-sm">No se encontraron clientes en la base de datos.</p>
          </div>
        )}
      </div>

      <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
        <SheetContent className="w-full sm:max-w-[420px] bg-card border-l-border p-0 overflow-hidden shadow-2xl">
          <div className="h-full flex flex-col">
            <div className="p-6 border-b border-border bg-muted/20">
              <SheetHeader>
                <SheetTitle className="text-2xl font-black text-foreground">
                  {canEdit ? (editingClient ? "Editar Cliente" : "Nuevo Cliente") : "Información de Cliente"}
                </SheetTitle>
                <SheetDescription className="text-muted-foreground text-xs font-medium">Información para el directorio de socios industriales.</SheetDescription>
              </SheetHeader>
            </div>
            <div className="flex-1 overflow-y-auto p-6 scrollbar-thin scrollbar-thumb-muted-foreground/20 scrollbar-track-transparent">
              <ClientForm 
                key={editingClient?.id || 'new'} 
                initialData={editingClient} 
                clients={clients}
                onSubmit={handleFormSubmit} 
                onCancel={() => setIsSheetOpen(false)} 
                hideFinancials={hideFinancials}
              />
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
