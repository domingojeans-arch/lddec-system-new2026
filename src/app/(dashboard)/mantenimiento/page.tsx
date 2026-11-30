
"use client";

import React, { useState, useEffect, useMemo } from "react";
import { 
  Users, 
  Settings, 
  Calendar, 
  Plus, 
  Database, 
  Beaker, 
  Edit3, 
  Trash2, 
  Save, 
  UserPlus, 
  ShieldCheck, 
  Loader2,
  X,
  AlertTriangle,
  Zap,
  Info,
  Search,
  Download,
  Terminal,
  RefreshCcw,
  Layers,
  Wrench,
  FileJson,
  CheckCircle2,
  AlertCircle,
  Shirt,
  ShieldAlert,
  DollarSign,
  ArrowRight,
  Shield,
  Scissors,
  Calculator
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/firebase";
import { 
  doc, onSnapshot, updateDoc, 
  collection, getDocs, getDoc, serverTimestamp,
  query, where, setDoc, addDoc, deleteDoc, orderBy, limit, arrayUnion, arrayRemove, writeBatch, Timestamp
} from "firebase/firestore";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { getTabCache, setTabCache, invalidateTabCachePrefix, fetchTabOnce } from "@/lib/tab-session-cache";
import { SystemRole } from "@/types/lddec";
import JSZip from "jszip";
import { saveAs } from "file-saver";
import { toDate } from "@/lib/toDate";

import { useRouter } from "next/navigation";

const SYSTEM_ROLES: SystemRole[] = [
  "admin", 
  "bodega", 
  "bodega_quimicos",
  "produccion", 
  "chofer", 
  "contador", 
  "banco", 
  "facturacion", 
  "cobranzas", 
  "financiero",
  "operario_manualidades", 
  "socio",
  "colaboradora"
];

const MASTER_USER_SYNC_LIST = [
  { email: "ugeofly@hotmail.com", uid: "7ff7JqAWEcQRhxHBMz03klibS4f2", role: "admin" },
  { email: "diegoazogue1999@gmail.com", uid: "TTmVPv5q6RS7Mqhm9Jdu5eJep4F2", role: "socio" },
  { email: "premiumdenimecuaador@gmail.com", uid: "qpGvSzUVBxWsozOaRW6TaW6pSzH2", role: "socio" },
  { email: "laboratorioec@gmail.com", uid: "5aVvv1k050fVg1vLMXcv0zikY4O2", role: "socio" },
  { email: "jrsanchez1712@hotmail.com", uid: "O5EBLxUcYxarPhGy3yPYa07KBMt1", role: "socio" },
  { email: "milton.miranda1977@hotmail.com", uid: "VXKHGUjHKdfTlU0K3XuUJp856F92", role: "socio" },
  { email: "llogorro@yahoo.es", uid: "xodFFiO4ONgLEpXXN73d0BwEA1J2", role: "socio" },
  { email: "mariorolandomp@gmail.com", uid: "S1nAdd6NpROHj7tyEkormo4EN0X2", role: "socio" },
  { email: "marisolfreire93@gmail.com", uid: "hlxFqbM5AMS4RAOza1RUCgXIpM63", role: "socio" },
  { email: "livintong.cz@gmail.com", uid: "h9kjgNoPgUZK5HSOxCq120O02MY2", role: "socio" },
  { email: "domingojeans@gmail.com", uid: "ZcANxd5tJZhYOl0LlkCOGYHxvQ22", role: "socio" }
];

export default function MantenimientoPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const router = useRouter();
  const isAdmin = user?.role === "admin" || (user?.role as any) === "administrador" || (user as any)?.displayName === "EDGAR ADMIN";
  
  useEffect(() => {
    if (user && !isAdmin) {
      router.replace("/dashboard");
    }
  }, [user, isAdmin, router]);

  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [syncingMaestro, setSyncingMaestro] = useState(false);
  
  // Data States
  const [users, setUsers] = useState<any[]>([]);
  const [workers, setWorkers] = useState<any[]>([]);
  const [chemMaestro, setChemMaestro] = useState<any[]>([]);
  
  // TARIFARIO DE MANUALIDADES (LDDEC 1.6)
  const [manualTariffs, setManualTariffs] = useState<any[]>([]);
  const [loadingTariffs, setLoadingTariffs] = useState(false);
  const [isEditingTariff, setIsEditingTariff] = useState<string | null>(null);
  const [tariffForm, setTariffForm] = useState({
    manualidad: "",
    precioAdulto: "",
    precioNino: ""
  });
  
  // CATÁLOGOS MAESTROS (LDDEC 1.6)
  const [mantenimientoProcesos, setMantenimientoProcesos] = useState<any[]>([]);
  const [catalogoPrendas, setCatalogoPrendas] = useState<any[]>([]);
  const [catalogoManualidades, setCatalogoManualidades] = useState<any[]>([]);
  
  // Inputs y Búsquedas
  const [newMantenimientoProc, setNewMantenimientoProc] = useState("");
  const [searchMantenimientoProc, setSearchMantenimientoProc] = useState("");
  
  const [newPrenda, setNewPrenda] = useState("");
  const [searchPrenda, setSearchPrenda] = useState("");
  
  const [newManualidad, setNewManualidad] = useState("");
  const [searchManualidad, setSearchManualidad] = useState("");

  const [newWorker, setNewWorker] = useState("");
  const [searchWorker, setSearchWorker] = useState("");

  const [loadingProcs, setLoadingProcs] = useState(false);
  const [loadingPrendas, setLoadingPrendas] = useState(false);
  const [loadingManual, setLoadingManual] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // UI Control
  const [isEditUserOpen, setIsEditUserOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [isNewManualidadDialogOpen, setIsNewManualidadDialogOpen] = useState(false);

  // --- MÓDULO DE PURGA Y LIBERACIÓN DE ESPACIO (MANUALIDADES) ---
  const currentYear = new Date().getFullYear();
  const [purgeMode, setPurgeMode] = useState<"months" | "range">("months");
  const [purgeYear, setPurgeYear] = useState<number>(currentYear - 1);
  const [purgeSelectedMonths, setPurgeSelectedMonths] = useState<number[]>([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const [purgeDateFrom, setPurgeDateFrom] = useState<string>(`${currentYear - 1}-01-01`);
  const [purgeDateTo, setPurgeDateTo] = useState<string>(`${currentYear - 1}-12-31`);
  const [purgeStateFilter, setPurgeStateFilter] = useState<string>("all");

  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewQueried, setPreviewQueried] = useState(false);
  const [recordsToPurge, setRecordsToPurge] = useState<any[]>([]);
  const [isPurging, setIsPurging] = useState(false);
  const [purgeProgress, setPurgeProgress] = useState<string>("");
  const [isConfirmDialogOpen, setIsConfirmDialogOpen] = useState(false);
  const [confirmInput, setConfirmInput] = useState("");

  // --- MOTOR DE CARGA (getDocs con caché en memoria por usuario/rol, TTL 5 min, deduplicado) ---
  const MANT_TTL = 5 * 60 * 1000;

  const loadUsers = async (force: boolean | unknown = true) => {
    if (!db) return;
    const isForced = force !== false;
    if (!isForced) {
      const cached = getTabCache<any[]>(user?.uid, user?.role, "mant:users");
      if (cached) {
        setUsers(cached.data);
        setLoadingUsers(false);
        if (Date.now() - cached.fetchedAt <= MANT_TTL) return;
      }
    }
    setLoadingUsers(true);
    try {
      const sorted = await fetchTabOnce(user?.uid, user?.role, "mant:users", async () => {
        const snap = await getDocs(collection(db, "roles_usuarios"));
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        return (list as any[]).sort((a,b) => (a.nombre||"").localeCompare(b.nombre||""));
      });
      setUsers(sorted);
      setTabCache(user?.uid, user?.role, "mant:users", sorted);
    } catch (e) {
      console.error("Error loading users:", e);
    } finally {
      setLoadingUsers(false);
    }
  };

  const loadCatalogoProcesos = async (force: boolean | unknown = true) => {
    if (!db) return;
    const isForced = force !== false;
    if (!isForced) {
      const cached = getTabCache<any[]>(user?.uid, user?.role, "mant:procesos");
      if (cached) {
        setMantenimientoProcesos(cached.data);
        setLoadingProcs(false);
        if (Date.now() - cached.fetchedAt <= MANT_TTL) return;
      }
    }
    setLoadingProcs(true);
    try {
      const list = await fetchTabOnce(user?.uid, user?.role, "mant:procesos", async () => {
        const q = query(collection(db, "procesos_tecnicos"), where("active", "==", true), orderBy("name", "asc"));
        const snap = await getDocs(q);
        return snap.docs.map(d => ({ id: d.id, ...d.data() }));
      });
      setMantenimientoProcesos(list);
      setTabCache(user?.uid, user?.role, "mant:procesos", list);
    } catch (e) { console.error(e); } finally { setLoadingProcs(false); }
  };

  const loadCatalogoPrendas = async (force: boolean | unknown = true) => {
    if (!db) return;
    const isForced = force !== false;
    if (!isForced) {
      const cached = getTabCache<any[]>(user?.uid, user?.role, "mant:prendas");
      if (cached) {
        setCatalogoPrendas(cached.data);
        setLoadingPrendas(false);
        if (Date.now() - cached.fetchedAt <= MANT_TTL) return;
      }
    }
    setLoadingPrendas(true);
    try {
      const list = await fetchTabOnce(user?.uid, user?.role, "mant:prendas", async () => {
        const q = query(collection(db, "catalogo_prendas"), where("active", "==", true), orderBy("name", "asc"));
        const snap = await getDocs(q);
        return snap.docs.map(d => ({ id: d.id, ...d.data() }));
      });
      setCatalogoPrendas(list);
      setTabCache(user?.uid, user?.role, "mant:prendas", list);
    } catch (e) { console.error(e); } finally { setLoadingPrendas(false); }
  };

  const loadCatalogoManualidades = async (force: boolean | unknown = true) => {
    if (!db) return;
    const isForced = force !== false;
    if (!isForced) {
      const cached = getTabCache<any[]>(user?.uid, user?.role, "mant:manualidades");
      if (cached) {
        setCatalogoManualidades(cached.data);
        setLoadingManual(false);
        if (Date.now() - cached.fetchedAt <= MANT_TTL) return;
      }
    }
    setLoadingManual(true);
    try {
      const list = await fetchTabOnce(user?.uid, user?.role, "mant:manualidades", async () => {
        const q = query(collection(db, "catalogo_manualidades"), where("active", "==", true), orderBy("name", "asc"));
        const snap = await getDocs(q);
        return snap.docs.map(d => ({ id: d.id, ...d.data() }));
      });
      setCatalogoManualidades(list);
      setTabCache(user?.uid, user?.role, "mant:manualidades", list);
    } catch (e) { console.error(e); } finally { setLoadingManual(false); }
  };

  const loadManualTariffs = async (force: boolean | unknown = true) => {
    if (!db) return;
    const isForced = force !== false;
    if (!isForced) {
      const cached = getTabCache<any[]>(user?.uid, user?.role, "mant:tariffs");
      if (cached) {
        setManualTariffs(cached.data);
        setLoadingTariffs(false);
        if (Date.now() - cached.fetchedAt <= MANT_TTL) return;
      }
    }
    setLoadingTariffs(true);
    try {
      const list = await fetchTabOnce(user?.uid, user?.role, "mant:tariffs", async () => {
        const q = query(collection(db, "manualidad_tarifas"), orderBy("manualidad", "asc"));
        const snap = await getDocs(q);
        return snap.docs.map(d => ({ id: d.id, ...d.data() }));
      });
      setManualTariffs(list);
      setTabCache(user?.uid, user?.role, "mant:tariffs", list);
    } catch (e) {
      console.error("Error loading tariffs:", e);
    } finally {
      setLoadingTariffs(false);
    }
  };

  const loadWorkers = async (force: boolean | unknown = true) => {
    if (!db) return;
    const isForced = force !== false;
    if (!isForced) {
      const cached = getTabCache<any[]>(user?.uid, user?.role, "mant:workers");
      if (cached) {
        setWorkers(cached.data);
        if (Date.now() - cached.fetchedAt <= MANT_TTL) return;
      }
    }
    try {
      const list = await fetchTabOnce(user?.uid, user?.role, "mant:workers", async () => {
        const snap = await getDocs(collection(db, "trabajadores_manualidades"));
        return (snap.docs.map(d => ({ id: d.id, ...d.data() })) as any[]).sort((a,b) => (a.nombre||"").localeCompare(b.nombre||""));
      });
      setWorkers(list);
      setTabCache(user?.uid, user?.role, "mant:workers", list);
    } catch (e) { console.error(e); }
  };

  const loadChemMaestro = async (force: boolean | unknown = true) => {
    if (!db) return;
    const isForced = force !== false;
    if (!isForced) {
      const cached = getTabCache<any[]>(user?.uid, user?.role, "mant:chemMaestro");
      if (cached) {
        setChemMaestro(cached.data);
        if (Date.now() - cached.fetchedAt <= MANT_TTL) return;
      }
    }
    try {
      const list = await fetchTabOnce(user?.uid, user?.role, "mant:chemMaestro", async () => {
        const snap = await getDocs(collection(db, "quimicos_procesos_maestro"));
        return (snap.docs.map(d => ({ id: d.id, ...d.data() })) as any[]).sort((a,b) => (a.proceso||"").localeCompare(b.proceso||""));
      });
      setChemMaestro(list);
      setTabCache(user?.uid, user?.role, "mant:chemMaestro", list);
    } catch (e) { console.error(e); }
  };

  // --- HANDLERS DE USUARIOS ---
  const handleToggleUserActive = async (id: string, currentVal: boolean) => {
    try {
      await updateDoc(doc(db, "roles_usuarios", id), {
        activo: !currentVal,
        updatedAt: serverTimestamp()
      });
      toast({ title: `Usuario ${!currentVal ? 'Activado' : 'Desactivado'}` });
      loadUsers();
    } catch (e) {
      toast({ variant: "destructive", title: "Error al actualizar estado" });
    }
  };

  const handleDeactivateUser = async (id: string) => {
    if (!window.confirm("¿Seguro que deseas eliminar este usuario? El registro permanecerá pero el acceso será bloqueado definitivamente.")) return;
    try {
      await updateDoc(doc(db, "roles_usuarios", id), {
        activo: false,
        updatedAt: serverTimestamp()
      });
      toast({ title: "Acceso Bloqueado" });
      loadUsers();
    } catch (e) {
      toast({ variant: "destructive", title: "Error al desactivar" });
    }
  };

  const handleOpenEditDialog = (u: any) => {
    setSelectedUser({ ...u });
    setIsEditUserOpen(true);
  };

  const handleSaveUserEdit = async () => {
    if (!selectedUser || !db) return;
    try {
      await updateDoc(doc(db, "roles_usuarios", selectedUser.id), {
        nombre: selectedUser.nombre.toUpperCase(),
        role: selectedUser.role,
        activo: selectedUser.activo,
        updatedAt: serverTimestamp()
      });
      toast({ title: "Perfil Actualizado" });
      setIsEditUserOpen(false);
      loadUsers();
    } catch (e) {
      toast({ variant: "destructive", title: "Error al guardar cambios" });
    }
  };

  // --- HANDLERS DE ADICIÓN ---
  const handleAddProceso = async () => {
    if (!newMantenimientoProc.trim()) return;
    const name = newMantenimientoProc.toUpperCase().trim();
    const id = name.replace(/\//g, '-');
    try {
      await setDoc(doc(db, "procesos_tecnicos", id), { name, active: true, createdAt: serverTimestamp() });
      setNewMantenimientoProc("");
      loadCatalogoProcesos();
      toast({ title: "Proceso agregado" });
    } catch (e) { toast({ variant: "destructive", title: "Error al guardar" }); }
  };

  const handleAddPrenda = async () => {
    if (!newPrenda.trim()) return;
    const name = newPrenda.toUpperCase().trim();
    const id = name.replace(/\//g, '-');
    try {
      await setDoc(doc(db, "catalogo_prendas", id), { name, active: true, createdAt: serverTimestamp() });
      setNewPrenda("");
      loadCatalogoPrendas();
      toast({ title: "Prenda agregada al catálogo" });
    } catch (e) { toast({ variant: "destructive", title: "Error al guardar" }); }
  };

  const handleAddManualidad = async () => {
    if (!newManualidad.trim()) return;
    const name = newManualidad.toUpperCase().trim();
    const id = name.replace(/\//g, '-');
    try {
      await setDoc(doc(db, "catalogo_manualidades", id), { name, active: true, createdAt: serverTimestamp() });
      setNewManualidad("");
      loadCatalogoManualidades();
      toast({ title: "Manualidad agregada al catálogo" });
    } catch (e) { toast({ variant: "destructive", title: "Error al guardar" }); }
  };

  const handleAddManualidadFromDialog = async () => {
    if (!newManualidad.trim()) return;
    const name = newManualidad.toUpperCase().trim();
    const id = name.replace(/\//g, '-');
    try {
      await setDoc(doc(db, "catalogo_manualidades", id), { name, active: true, createdAt: serverTimestamp() });
      setNewManualidad("");
      setIsNewManualidadDialogOpen(false);
      await loadCatalogoManualidades();
      setTariffForm(prev => ({ ...prev, manualidad: name }));
      toast({ title: "Manualidad agregada y seleccionada" });
    } catch (e) { 
      toast({ variant: "destructive", title: "Error al guardar" }); 
    }
  };

  const handleAddWorker = async () => {
    if (!newWorker.trim()) return;
    const nombre = newWorker.toUpperCase().trim();
    try {
      await addDoc(collection(db, "trabajadores_manualidades"), { nombre, activo: true, createdAt: serverTimestamp() });
      setNewWorker("");
      invalidateTabCachePrefix(user?.uid, user?.role, "mant:workers");
      loadWorkers(true);
      toast({ title: "Trabajador agregado" });
    } catch (e) { toast({ variant: "destructive", title: "Error al agregar" }); }
  };

  const handleToggleWorkerStatus = async (id: string, current: boolean) => {
    try {
      await updateDoc(doc(db, "trabajadores_manualidades", id), { activo: !current });
      invalidateTabCachePrefix(user?.uid, user?.role, "mant:workers");
      loadWorkers(true);
      toast({ title: `Trabajador ${!current ? 'Activado' : 'Desactivado'}` });
    } catch (e) { toast({ variant: "destructive", title: "Error al actualizar" }); }
  };

  const handleDeleteWorker = async (id: string) => {
    if (!window.confirm("¿Seguro que deseas eliminar este trabajador? Solo hazlo si no tiene registros históricos.")) return;
    try {
      await deleteDoc(doc(db, "trabajadores_manualidades", id));
      invalidateTabCachePrefix(user?.uid, user?.role, "mant:workers");
      loadWorkers(true);
      toast({ title: "Trabajador eliminado" });
    } catch (e) { toast({ variant: "destructive", title: "Error al eliminar" }); }
  };

  // --- HANDLERS DE TARIFARIO ---
  const handleSaveTariff = async () => {
    const { manualidad, precioAdulto, precioNino } = tariffForm;
    const pAdulto = parseFloat(precioAdulto);
    const pNino = parseFloat(precioNino);

    if (!manualidad.trim() || isNaN(pAdulto) || isNaN(pNino) || pAdulto < 0 || pNino < 0) {
      toast({ variant: "destructive", title: "Datos inválidos", description: "Selecciona una manualidad e ingresa precios válidos." });
      return;
    }

    try {
      // Sanitizar ID: Firestore no permite '/', '.', '..', ni secuencias doble '//' en IDs
      const sanitizedId = manualidad
        .toUpperCase()
        .trim()
        .replace(/\//g, "-")
        .replace(/\.{1,2}$/g, "_")
        .replace(/[#\[\]\*\?]/g, "_");

      const manualidadNormalizada = manualidad.toUpperCase().trim();

      const payload = {
        manualidad: manualidadNormalizada,
        // Guardar en ambos formatos para máxima compatibilidad
        precioAdulto: pAdulto,
        precioNino: pNino,
        adultPrice: pAdulto,
        childPrice: pNino,
        // Requerido para compatibilidad con filtros del sistema
        activo: true,
        updatedAt: serverTimestamp()
      };

      if (isEditingTariff) {
        await updateDoc(doc(db, "manualidad_tarifas", isEditingTariff), payload);
        toast({ title: "✅ Tarifa Actualizada", description: manualidadNormalizada });
      } else {
        await setDoc(doc(db, "manualidad_tarifas", sanitizedId), {
          ...payload,
          createdAt: serverTimestamp()
        });
        toast({ title: "✅ Tarifa Registrada", description: manualidadNormalizada });
      }

      setTariffForm({ manualidad: "", precioAdulto: "", precioNino: "" });
      setIsEditingTariff(null);
      loadManualTariffs();
    } catch (e: any) {
      console.error("[handleSaveTariff] Error al guardar tarifa:", e?.code, e?.message, e);
      toast({
        variant: "destructive",
        title: "Error al guardar tarifa",
        description: e?.code === "permission-denied"
          ? "Sin permisos. Verifica tu rol en el sistema."
          : (e?.message || "Error desconocido. Revisa la consola.")
      });
    }
  };

  const handleEditTariff = (t: any) => {
    setIsEditingTariff(t.id);
    setTariffForm({
      manualidad: t.manualidad,
      precioAdulto: (t.precioAdulto || t.adultPrice || 0).toString(),
      precioNino: (t.precioNino || t.childPrice || 0).toString()
    });
    // Scroll suave al formulario
    const el = document.getElementById("tariff-form");
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const handleDeleteTariff = async (id: string) => {
    if (!window.confirm("¿Seguro que deseas eliminar esta tarifa?")) return;
    try {
      await deleteDoc(doc(db, "manualidad_tarifas", id));
      toast({ title: "Tarifa eliminada definitivamente" });
      loadManualTariffs();
    } catch (e) {
      toast({ variant: "destructive", title: "Error al eliminar" });
    }
  };

  // --- HANDLERS DE ELIMINACIÓN ---
  const handleDeleteItem = async (col: string, id: string, refreshFn: () => void) => {
    try {
      await deleteDoc(doc(db, col, id));
      refreshFn();
      toast({ title: "Registro eliminado" });
    } catch (e) { toast({ variant: "destructive", title: "Error al eliminar" }); }
  };

  useEffect(() => {
    if (!db || !user) return;
    loadCatalogoProcesos(false);
    loadCatalogoPrendas(false);
    loadCatalogoManualidades(false);
    loadManualTariffs(false);
    loadUsers(false);
    loadWorkers(false);
    loadChemMaestro(false);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, user?.role]);

  const handleMasterUserSync = async () => {
    if (syncingMaestro || !db) return;
    setSyncingMaestro(true);
    try {
      const batch = writeBatch(db);
      for (const item of MASTER_USER_SYNC_LIST) {
        batch.set(doc(db, "roles_usuarios", item.uid), { uid: item.uid, email: item.email.toLowerCase().trim(), role: item.role, activo: true, nombre: item.email.split('@')[0].toUpperCase(), updatedAt: serverTimestamp() }, { merge: true });
      }
      await batch.commit();
      loadUsers();
      toast({ title: "Sincronización Exitosa" });
    } catch (e) { toast({ variant: "destructive", title: "Error Sync" }); } finally { setSyncingMaestro(false); }
  };

  const handleExportBackup = async () => {
    setBackingUp(true);
    const zip = new JSZip();
    const cols = ["clients", "entries", "outputs", "facturas", "manualidades", "roles_usuarios", "quimicos_stock", "quimicos_kardex", "procesos_tecnicos", "trabajadores_manualidades", "manualidad_tarifas", "catalogo_prendas", "catalogo_manualidades", "tarifario_manualidades"];
    try {
      for (const col of cols) {
        const snap = await getDocs(collection(db, col));
        zip.file(`${col}.json`, JSON.stringify(snap.docs.map(d => ({ id: d.id, ...d.data() })), null, 2));
      }
      const content = await zip.generateAsync({ type: "blob" });
      saveAs(content, `LDDEC_BACKUP_${new Date().getTime()}.zip`);
    } catch (e) { toast({ variant: "destructive", title: "Error Backup" }); } finally { setBackingUp(false); }
  };

  const handleExportExcel = async () => {
    if (!isAdmin) return;
    setExportingExcel(true);
    try {
      const { utils, writeFile } = await import("xlsx");
      const workbook = utils.book_new();

      // 1. Obtener Datos Completos de Firestore
      const [
        snapInvoices,
        snapEntries,
        snapManualidades,
        snapSalidas,
        snapOutputs,
        snapClients,
        snapQuimicos,
        snapKardex
      ] = await Promise.all([
        getDocs(collection(db, "facturas")),
        getDocs(collection(db, "entries")),
        getDocs(collection(db, "manualidades")),
        getDocs(collection(db, "agenda_pagos")),
        getDocs(collection(db, "outputs")),
        getDocs(collection(db, "clients")),
        getDocs(collection(db, "quimicos_stock")),
        getDocs(collection(db, "quimicos_kardex"))
      ]);

      // 2. Mapear Datos para Hojas Existentes
      const dataIngresos = snapInvoices.docs.map(docSnap => {
        const inv = docSnap.data();
        const total = Number(inv.totalFactura || inv.total || 0);
        const subtotal = Number(inv.subtotal || (total / 1.15));
        const iva = Number(inv.iva || inv.valorIva || (total - subtotal));
        let fechaStr = "S/F";
        const f = toDate(inv.fechaFactura || inv.date || inv.createdAt);
        if (f) fechaStr = f.toLocaleDateString('es-EC');

        return {
          "Fecha": fechaStr,
          "Cliente": (inv.clienteNombre || inv.clientName || "Socio").toUpperCase(),
          "Concepto/Documento": inv.numeroFactura || inv.numero || docSnap.id,
          "Subtotal": Number(subtotal.toFixed(2)),
          "IVA": Number(iva.toFixed(2)),
          "Total": Number(total.toFixed(2)),
          "Estado": inv.estado || inv.estadoCobranza || "Pendiente"
        };
      });

      const dataManualidades = snapManualidades.docs.map(docSnap => {
        const m = docSnap.data();
        const cant = Number(m.cantidad || 0);
        const tarifa = Number(m.tarifa || m.valorUnitario || 0);
        const total = Number(m.total || m.totalPagar || (cant * tarifa));
        let fechaStr = "S/F";
        const f = toDate(m.fecha || m.createdAt);
        if (f) fechaStr = f.toLocaleDateString('es-EC');

        return {
          "Fecha": fechaStr,
          "Lote": m.loteNumero || m.loteId || "S/L",
          "Operario": (m.operarioNombre || "Varios").toUpperCase(),
          "Proceso/Manualidad": m.proceso || "S/P",
          "Cantidad": cant,
          "Tarifa Unit.": Number(tarifa.toFixed(4)),
          "Total a Pagar": Number(total.toFixed(2)),
          "Estado": m.estado || "Pendiente"
        };
      });

      const dataSalidas = snapSalidas.docs.map(docSnap => {
        const s = docSnap.data();
        const monto = Number(s.monto || s.total || 0);
        let fechaStr = "S/F";
        const f = toDate(s.fechaPago || s.createdAt);
        if (f) fechaStr = f.toLocaleDateString('es-EC');

        return {
          "Fecha": fechaStr,
          "Categoría de Gasto": s.tipo || "Otros",
          "Descripción": s.detalle || s.description || "Gasto general",
          "Proveedor": s.proveedor || s.supplier || s.bancoCheque || "-",
          "Total Monto": Number(monto.toFixed(2))
        };
      });

      const dataClientes = snapClients.docs.map(docSnap => {
        const c = docSnap.data();
        return {
          "Código": c.code || c.codigo || docSnap.id,
          "Nombre del Cliente": (c.name || c.clienteNombre || "").toUpperCase(),
          "Tipo": c.classification || c.tipo || "nacional",
          "Teléfono": c.phone || c.telefono || "-",
          "Saldo Inicial": Number((c.baseDebt || c.saldoInicial || 0).toFixed(2)),
          "Saldo Actual": Number((c.saldoActual || c.saldo || 0).toFixed(2))
        };
      });

      // 3. Generar Excel Empresarial Estilizado con Sub-detalles y Kárdex Real
      const { generateStyledConsolidadoExcel } = await import("@/lib/excel-export-service");
      await generateStyledConsolidadoExcel({
        invoices: dataIngresos,
        entriesRaw: snapEntries.docs,
        manualidades: dataManualidades,
        salidas: dataSalidas,
        outputsRaw: snapOutputs.docs,
        clientes: dataClientes,
        quimicosRaw: snapQuimicos.docs,
        kardexRaw: snapKardex.docs
      });

      toast({ title: "Excel consolidado exportado exitosamente" });
    } catch (e) {
      console.error(e);
      toast({ variant: "destructive", title: "Error al exportar Excel" });
    } finally {
      setExportingExcel(false);
    }
  };

  // --- MÉTODOS DE PURGA / LIMPIEZA DE MANUALIDADES ---
  const MONTHS_LIST = useMemo(() => [
    { num: 1, name: "Enero", short: "Ene" },
    { num: 2, name: "Febrero", short: "Feb" },
    { num: 3, name: "Marzo", short: "Mar" },
    { num: 4, name: "Abril", short: "Abr" },
    { num: 5, name: "Mayo", short: "May" },
    { num: 6, name: "Junio", short: "Jun" },
    { num: 7, name: "Julio", short: "Jul" },
    { num: 8, name: "Agosto", short: "Ago" },
    { num: 9, name: "Septiembre", short: "Sep" },
    { num: 10, name: "Octubre", short: "Oct" },
    { num: 11, name: "Noviembre", short: "Nov" },
    { num: 12, name: "Diciembre", short: "Dic" }
  ], []);

  const getManualidadDate = (work: any): Date | null => {
    const fechaVal = work.fecha || work.fechaStr || work.workDate;
    if (typeof fechaVal === "string") {
      const s = fechaVal.trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
        const parts = s.substring(0, 10).split("-");
        return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      }
      if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) {
        const parts = s.split("/");
        return new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
      }
    }
    const d = toDate(work.fecha || work.fechaStr || work.workDate);
    if (d && !isNaN(d.getTime())) return d;
    const cd = toDate(work.createdAt);
    if (cd && !isNaN(cd.getTime())) return cd;
    return null;
  };

  const togglePurgeMonth = (m: number) => {
    setPurgeSelectedMonths(prev => 
      prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m].sort((a, b) => a - b)
    );
    setPreviewQueried(false);
  };

  const handlePreviewPurge = async () => {
    if (!db) return;
    setPreviewLoading(true);
    setPreviewQueried(false);
    setRecordsToPurge([]);
    
    try {
      const docsMap = new Map<string, any>();
      
      if (purgeMode === "months") {
        if (purgeSelectedMonths.length === 0) {
          toast({ variant: "destructive", title: "Selecciona meses", description: "Debes seleccionar al menos un mes para consultar." });
          setPreviewLoading(false);
          return;
        }

        for (const m of purgeSelectedMonths) {
          const mStr = String(m).padStart(2, "0");
          const lastDay = new Date(purgeYear, m, 0).getDate();
          const startStr = `${purgeYear}-${mStr}-01`;
          const endStr = `${purgeYear}-${mStr}-${String(lastDay).padStart(2, "0")}`;

          const qPromises = [
            getDocs(query(collection(db, "manualidades"), where("fecha", ">=", startStr), where("fecha", "<=", endStr))).catch(() => ({ docs: [] })),
            getDocs(query(collection(db, "manualidades"), where("fechaStr", ">=", startStr), where("fechaStr", "<=", endStr))).catch(() => ({ docs: [] }))
          ];
          const res = await Promise.all(qPromises);
          res.forEach((snap: any) => {
            if (snap && snap.docs) {
              snap.docs.forEach((d: any) => {
                docsMap.set(d.id, { id: d.id, ...d.data() });
              });
            }
          });
        }
      } else {
        if (!purgeDateFrom || !purgeDateTo) {
          toast({ variant: "destructive", title: "Fechas requeridas", description: "Selecciona el rango de fechas inicial y final." });
          setPreviewLoading(false);
          return;
        }

        const qPromises = [
          getDocs(query(collection(db, "manualidades"), where("fecha", ">=", purgeDateFrom), where("fecha", "<=", purgeDateTo))).catch(() => ({ docs: [] })),
          getDocs(query(collection(db, "manualidades"), where("fechaStr", ">=", purgeDateFrom), where("fechaStr", "<=", purgeDateTo))).catch(() => ({ docs: [] }))
        ];
        const res = await Promise.all(qPromises);
        res.forEach((snap: any) => {
          if (snap && snap.docs) {
            snap.docs.forEach((d: any) => {
              docsMap.set(d.id, { id: d.id, ...d.data() });
            });
          }
        });
      }

      // Consulta general complementaria para asegurar integridad
      const generalSnap = await getDocs(query(collection(db, "manualidades"), limit(3000))).catch(() => ({ docs: [] }));
      if (generalSnap && generalSnap.docs) {
        generalSnap.docs.forEach((d: any) => {
          docsMap.set(d.id, { id: d.id, ...d.data() });
        });
      }

      const allDocs = Array.from(docsMap.values());
      const filtered = allDocs.filter((work: any) => {
        if (purgeStateFilter === "aprobado_rechazado") {
          if (work.estado !== "aprobado" && work.estado !== "aprobado_final" && work.estado !== "rechazado") return false;
        } else if (purgeStateFilter === "pendiente") {
          if (work.estado !== "pendiente") return false;
        }

        const d = getManualidadDate(work);
        if (!d) return false;

        if (purgeMode === "months") {
          const y = d.getFullYear();
          const m = d.getMonth() + 1;
          return y === purgeYear && purgeSelectedMonths.includes(m);
        } else {
          const y = d.getFullYear();
          const m = String(d.getMonth() + 1).padStart(2, "0");
          const day = String(d.getDate()).padStart(2, "0");
          const targetStr = `${y}-${m}-${day}`;
          return targetStr >= purgeDateFrom && targetStr <= purgeDateTo;
        }
      });

      filtered.sort((a, b) => {
        const da = getManualidadDate(a)?.getTime() || 0;
        const db = getManualidadDate(b)?.getTime() || 0;
        return da - db;
      });

      setRecordsToPurge(filtered);
      setPreviewQueried(true);

      if (filtered.length === 0) {
        toast({ title: "Sin registros encontrados", description: "No se encontraron registros de manualidades en el período seleccionado." });
      } else {
        toast({ title: "Consulta completada", description: `Se encontraron ${filtered.length} registros listos para revisión y purga.` });
      }
    } catch (e) {
      console.error("Error al consultar registros de manualidades:", e);
      toast({ variant: "destructive", title: "Error en la consulta" });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownloadPurgeBackup = () => {
    if (recordsToPurge.length === 0) return;
    const jsonStr = JSON.stringify(recordsToPurge, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json" });
    const periodLabel = purgeMode === "months" 
      ? `ano_${purgeYear}_meses_${purgeSelectedMonths.join("-")}` 
      : `${purgeDateFrom}_al_${purgeDateTo}`;
    const fileName = `respaldo_manualidades_${periodLabel}_${Date.now()}.json`;
    saveAs(blob, fileName);
    toast({ title: "Respaldo descargado", description: `Se descargó el archivo ${fileName} con ${recordsToPurge.length} registros.` });
  };

  const handleExecutePurge = async () => {
    if (confirmInput.trim().toUpperCase() !== "ELIMINAR") {
      toast({ variant: "destructive", title: "Confirmación requerida", description: "Escribe la palabra ELIMINAR para proceder." });
      return;
    }

    setIsPurging(true);
    try {
      const total = recordsToPurge.length;
      const BATCH_SIZE = 400;
      let count = 0;

      for (let i = 0; i < total; i += BATCH_SIZE) {
        const chunk = recordsToPurge.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);

        chunk.forEach(r => {
          batch.delete(doc(db, "manualidades", r.id));
        });

        setPurgeProgress(`Eliminando registros ${Math.min(i + chunk.length, total)} de ${total}...`);
        await batch.commit();
        count += chunk.length;
      }

      toast({
        title: "Purga completada exitosamente",
        description: `Se eliminaron ${count} registros de manualidades y se liberó espacio en la base de datos.`
      });

      setIsConfirmDialogOpen(false);
      setConfirmInput("");
      setRecordsToPurge([]);
      setPreviewQueried(false);
    } catch (e) {
      console.error("Error al ejecutar purga:", e);
      toast({ variant: "destructive", title: "Error al eliminar registros" });
    } finally {
      setIsPurging(false);
      setPurgeProgress("");
    }
  };

  const purgeTotals = useMemo(() => {
    const count = recordsToPurge.length;
    const prendas = recordsToPurge.reduce((acc, r) => acc + (Number(r.cantidad) || 0), 0);
    const monto = recordsToPurge.reduce((acc, r) => {
      const qty = Number(r.cantidad) || 0;
      const pu = Number(r.precioUnitario) || 0;
      const tot = Number(r.total) || (qty * pu);
      return acc + tot;
    }, 0);
    const aprobados = recordsToPurge.filter(r => r.estado === "aprobado").length;
    const rechazados = recordsToPurge.filter(r => r.estado === "rechazado").length;
    const pendientes = recordsToPurge.filter(r => r.estado === "pendiente").length;
    return { count, prendas, monto, aprobados, rechazados, pendientes };
  }, [recordsToPurge]);

  if (loading) return <div className="h-[60vh] flex flex-col items-center justify-center gap-4"><Loader2 className="h-10 w-10 animate-spin text-primary/30" /><p className="text-[10px] font-black uppercase tracking-[0.3em]">Cargando mantenimiento...</p></div>;

  return (
    <div className="max-w-[1600px] mx-auto space-y-10 animate-in fade-in duration-700 pb-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-1">
          <h1 className="text-5xl font-black tracking-tighter uppercase">Configuración Maestra</h1>
          <p className="text-primary text-xs font-black uppercase tracking-[0.3em]">Gestión de Catálogos e Integridad DenimLab 2.0</p>
        </div>
        <div className="flex gap-3">
           {isAdmin && (
             <Button onClick={handleExportExcel} disabled={exportingExcel} className="bg-emerald-600 border-border text-white hover:bg-emerald-700 font-black uppercase h-12 px-6 rounded-xl shadow-sm gap-2">
               {exportingExcel ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Exportar Excel Completo
             </Button>
           )}
           <Button onClick={handleExportBackup} disabled={backingUp} className="bg-card border-border text-foreground hover:bg-muted font-black uppercase h-12 px-6 rounded-xl shadow-sm gap-2">{backingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Respaldo Total</Button>
           <Button onClick={handleMasterUserSync} disabled={syncingMaestro} className="bg-primary hover:bg-primary/90 text-white font-black uppercase h-12 px-6 rounded-xl shadow-xl gap-2">{syncingMaestro ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} Sincronizar Usuarios</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* DIRECTORIO DE USUARIOS */}
        <div className="lg:col-span-12">
          <Card className="rounded-[2.5rem] border border-border shadow-premium overflow-hidden bg-card">
            <CardHeader className="bg-muted/30 border-b py-6 px-8 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-black uppercase flex items-center gap-3"><Users className="h-5 w-5 text-primary" /> Directorio de Usuarios</CardTitle>
              <Button onClick={loadUsers} disabled={loadingUsers} variant="ghost" className="h-10 text-[10px] font-black uppercase tracking-widest gap-2">
                {loadingUsers ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCcw className="h-4 w-4" />}
                Actualizar Lista
              </Button>
            </CardHeader>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead className="text-[10px] font-black uppercase py-4 pl-8">UID / ID</TableHead>
                    <TableHead className="text-[10px] font-black uppercase">Correo / Nombre</TableHead>
                    <TableHead className="text-[10px] font-black uppercase">Rol</TableHead>
                    <TableHead className="text-[10px] font-black uppercase text-center">Acceso</TableHead>
                    <TableHead className="text-[10px] font-black uppercase text-right pr-8">Acciones Administrativas</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map(u => (
                    <TableRow key={u.id} className={cn("hover:bg-muted/5", !u.activo && "opacity-50 grayscale")}>
                      <TableCell className="pl-8 py-4 font-mono text-[9px] font-bold">{u.id}</TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="text-xs font-black uppercase text-foreground">{u.nombre || "SIN NOMBRE"}</span>
                          <span className="text-[10px] font-bold text-muted-foreground">{u.email}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge className="bg-blue-500/10 text-blue-600 border-none text-[9px] font-black px-3 h-6 uppercase">{u.role}</Badge>
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="flex items-center justify-center gap-3">
                          <Switch 
                            checked={Boolean(u.activo ?? true)} 
                            onCheckedChange={() => handleToggleUserActive(u.id, Boolean(u.activo ?? true))}
                            className="data-[state=checked]:bg-emerald-500"
                          />
                          <Badge className={cn("text-[9px] font-black px-3 h-6 uppercase border-none", Boolean(u.activo ?? true) ? "bg-emerald-500/10 text-emerald-600" : "bg-red-500/10 text-red-600")}>
                            {Boolean(u.activo ?? true) ? "ACTIVO" : "BLOQUEADO"}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-right pr-8">
                        <div className="flex items-center justify-end gap-2">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            onClick={() => handleOpenEditDialog(u)} 
                            className="h-9 w-9 rounded-xl text-muted-foreground hover:text-primary hover:bg-primary/5"
                          >
                            <Edit3 className="h-4 w-4" />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            onClick={() => handleDeactivateUser(u.id)} 
                            className="h-9 w-9 rounded-xl text-muted-foreground hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        </div>

        {/* --- CATÁLOGO DE PROCESOS --- */}
        <div className="lg:col-span-12">
          <Card className="rounded-[2.5rem] border border-border shadow-premium overflow-hidden bg-card">
            <CardHeader className="bg-muted/30 border-b py-6 px-8 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-black uppercase flex items-center gap-3"><Wrench className="h-6 w-6 text-primary" /> CATÁLOGO MAESTRO: PROCESOS TÉCNICOS</CardTitle>
              <Button variant="ghost" size="sm" onClick={loadCatalogoProcesos} className="h-9 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-primary/10 gap-2">{loadingProcs ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />} Restaurar</Button>
            </CardHeader>
            <CardContent className="p-10 space-y-10">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-2"><Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Nuevo Proceso</Label><div className="flex gap-2"><Input placeholder="Ej. STONE WASH..." value={newMantenimientoProc} onChange={e => setNewMantenimientoProc(e.target.value.toUpperCase())} className="erp-input h-14 font-bold" /><Button onClick={handleAddProceso} className="bg-primary hover:bg-primary/90 text-white font-bold h-14 px-8 rounded-2xl"><Plus className="h-6 w-6" /></Button></div></div>
                <div className="space-y-2"><Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Buscar en Catálogo</Label><div className="relative"><Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" /><Input placeholder="Filtrar..." value={searchMantenimientoProc} onChange={e => setSearchMantenimientoProc(e.target.value)} className="pl-12 erp-input h-14" /></div></div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-2">
                {mantenimientoProcesos.filter(p => p.name?.toLowerCase().includes(searchMantenimientoProc.toLowerCase())).map(p => (
                  <div key={p.id} className="flex items-center justify-between p-2 rounded-xl bg-muted/20 border border-border group hover:bg-primary/5 transition-all min-h-[40px]">
                    <span className="text-[9px] font-black uppercase leading-tight mr-1 truncate">{p.name}</span>
                    <button onClick={() => handleDeleteItem("procesos_tecnicos", p.id, loadCatalogoProcesos)} className="h-5 w-5 shrink-0 rounded-md bg-red-50 text-red-500 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all hover:bg-red-500 hover:text-white"><X className="h-3 w-3" /></button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* --- CATÁLOGO DE PRENDAS --- */}
        <div className="lg:col-span-12">
          <Card className="rounded-[2.5rem] border border-border shadow-premium overflow-hidden bg-card">
            <CardHeader className="bg-muted/30 border-b py-6 px-8 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-black uppercase flex items-center gap-3"><Shirt className="h-6 w-6 text-primary" /> CATÁLOGO MAESTRO: PRENDAS</CardTitle>
              <Button variant="ghost" size="sm" onClick={loadCatalogoPrendas} className="h-9 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-primary/10 gap-2">{loadingPrendas ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />} Restaurar</Button>
            </CardHeader>
            <CardContent className="p-10 space-y-10">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-2"><Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Nueva Prenda</Label><div className="flex gap-2"><Input placeholder="Ej. PANTALÓN HOMBRE..." value={newPrenda} onChange={e => setNewPrenda(e.target.value.toUpperCase())} className="erp-input h-14 font-bold" /><Button onClick={handleAddPrenda} className="bg-primary hover:bg-primary/90 text-white font-bold h-14 px-8 rounded-2xl"><Plus className="h-6 w-6" /></Button></div></div>
                <div className="space-y-2"><Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Buscar Prenda</Label><div className="relative"><Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Filtrar..." value={searchPrenda} onChange={e => setSearchPrenda(e.target.value)} className="pl-12 erp-input h-14" /></div></div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-2">
                {catalogoPrendas.filter(p => p.name?.toLowerCase().includes(searchPrenda.toLowerCase())).map(p => (
                  <div key={p.id} className="flex items-center justify-between p-2 rounded-xl bg-muted/20 border border-border group hover:bg-primary/5 transition-all min-h-[40px]">
                    <span className="text-[9px] font-black uppercase leading-tight mr-1 truncate">{p.name}</span>
                    <button onClick={() => handleDeleteItem("catalogo_prendas", p.id, loadCatalogoPrendas)} className="h-5 w-5 shrink-0 rounded-md bg-red-50 text-red-500 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all hover:bg-red-500 hover:text-white"><X className="h-3 w-3" /></button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* --- TRABAJADORES Y TARIFARIO (PARALELO) --- */}
        <div className="lg:col-span-6">
          <Card className="rounded-[2.5rem] border border-border shadow-premium overflow-hidden bg-card h-full">
            <CardHeader className="bg-muted/30 border-b py-6 px-8 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-black uppercase flex items-center gap-3"><Users className="h-6 w-6 text-primary" /> TRABAJADORES</CardTitle>
            </CardHeader>
            <CardContent className="p-8 space-y-8">
              <div className="space-y-4">
                <div className="space-y-2"><Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Nuevo Trabajador</Label><div className="flex gap-2"><Input placeholder="JUAN PÉREZ..." value={newWorker} onChange={e => setNewWorker(e.target.value.toUpperCase())} className="erp-input h-12 font-bold" /><Button onClick={handleAddWorker} className="bg-primary hover:bg-primary/90 text-white font-bold h-12 px-6 rounded-xl"><Plus className="h-5 w-5" /></Button></div></div>
                <div className="space-y-2"><Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Buscar</Label><div className="relative"><Search className="absolute left-4 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" /><Input placeholder="Filtrar..." value={searchWorker} onChange={e => setSearchWorker(e.target.value)} className="pl-10 erp-input h-10 text-xs" /></div></div>
              </div>
              <div className="rounded-2xl border border-border overflow-hidden bg-background">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead className="text-[9px] font-black uppercase py-3 pl-6">Nombre</TableHead>
                      <TableHead className="text-[9px] font-black uppercase text-center">Estado</TableHead>
                      <TableHead className="text-[9px] font-black uppercase text-right pr-6">Acción</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {workers.filter(w => (w.nombre||"").toLowerCase().includes(searchWorker.toLowerCase())).map(w => (
                      <TableRow key={w.id} className={cn("hover:bg-muted/5", w.activo === false && "opacity-50")}>
                        <TableCell className="pl-6 py-3 font-bold text-[11px] uppercase">{w.nombre}</TableCell>
                        <TableCell className="text-center">
                          <Switch checked={w.activo !== false} onCheckedChange={() => handleToggleWorkerStatus(w.id, w.activo !== false)} className="data-[state=checked]:bg-emerald-500 scale-75" />
                        </TableCell>
                        <TableCell className="text-right pr-6">
                          <Button variant="ghost" size="icon" onClick={() => handleDeleteWorker(w.id)} className="h-7 w-7 rounded-lg text-muted-foreground hover:text-red-600 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /></Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-6" id="tariff-form">
          <Card className="rounded-[2.5rem] border border-border shadow-premium overflow-hidden bg-card h-full">
            <CardHeader className="bg-muted/30 border-b py-6 px-8 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-black uppercase flex items-center gap-3"><Calculator className="h-6 w-6 text-primary" /> TARIFARIO MANUALIDADES</CardTitle>
              <Button variant="ghost" size="sm" onClick={loadManualTariffs} className="h-8 px-3 rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-primary/10 gap-1.5">{loadingTariffs ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCcw className="h-3 w-3" />} Restaurar</Button>
            </CardHeader>
            <CardContent className="p-8 space-y-8">
              <div className="bg-muted/20 p-6 rounded-[2rem] border border-border space-y-4">
                <div className="grid grid-cols-1 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center mr-1">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">Manualidad</Label>
                      <Button 
                        type="button" 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => setIsNewManualidadDialogOpen(true)}
                        className="h-6 px-2 rounded-lg text-[9px] font-black uppercase tracking-wider text-primary hover:bg-primary/5 flex items-center gap-1"
                      >
                        <Plus className="h-3 w-3" /> Agregar Nueva
                      </Button>
                    </div>
                    <Select value={tariffForm.manualidad} onValueChange={v => setTariffForm({...tariffForm, manualidad: v})}>
                      <SelectTrigger className="erp-input h-10 font-bold text-xs"><SelectValue placeholder="Seleccione..." /></SelectTrigger>
                      <SelectContent className="rounded-xl">
                        {catalogoManualidades.map(m => (
                          <SelectItem key={m.id} value={m.name} className="uppercase font-bold text-[10px]">{m.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">P. Adulto ($)</Label>
                      <Input type="number" step="0.001" placeholder="0.000" value={tariffForm.precioAdulto} onChange={e => setTariffForm({...tariffForm, precioAdulto: e.target.value})} className="erp-input h-10 font-black text-xs text-primary" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground ml-1">P. Niño ($)</Label>
                      <Input type="number" step="0.001" placeholder="0.000" value={tariffForm.precioNino} onChange={e => setTariffForm({...tariffForm, precioNino: e.target.value})} className="erp-input h-10 font-bold text-xs text-emerald-600" />
                    </div>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  {isEditingTariff && (
                    <Button variant="ghost" onClick={() => { setIsEditingTariff(null); setTariffForm({ manualidad: "", precioAdulto: "", precioNino: "" }); }} className="h-10 px-4 font-bold uppercase text-[9px]">X</Button>
                  )}
                  <Button onClick={handleSaveTariff} className="bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase h-10 px-6 rounded-xl shadow-lg shadow-emerald-500/20 gap-2 text-[10px]">
                    <Save className="h-3.5 w-3.5" /> {isEditingTariff ? "Actualizar Tarifa" : "Guardar Tarifa"}
                  </Button>
                </div>
              </div>

              <div className="rounded-[2rem] border border-border overflow-hidden bg-background">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead className="py-4 pl-8 text-[9px] font-black uppercase">Manualidad</TableHead>
                      <TableHead className="text-[9px] font-black uppercase text-center">Prenda Adulto / Prenda Grande</TableHead>
                      <TableHead className="text-[9px] font-black uppercase text-center">Prenda Niño / Prenda Pequeña</TableHead>
                      <TableHead className="text-[9px] font-black uppercase text-right pr-8">Acc.</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {manualTariffs.map(t => (
                      <TableRow key={t.id} className="hover:bg-muted/5 border-b border-border/50">
                        <TableCell className="py-4 pl-8"><span className="font-black text-[10px] uppercase text-foreground">{t.manualidad}</span></TableCell>
                        <TableCell className="text-center"><span className="font-black text-sm text-primary">${(t.precioAdulto || t.adultPrice || 0).toFixed(3)}</span></TableCell>
                        <TableCell className="text-center"><span className="font-black text-sm text-emerald-600">${(t.precioNino || t.childPrice || 0).toFixed(3)}</span></TableCell>
                        <TableCell className="text-right pr-8">
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" onClick={() => handleEditTariff(t)} className="h-7 w-7 rounded-lg text-muted-foreground hover:text-primary"><Edit3 className="h-3.5 w-3.5" /></Button>
                            <Button variant="ghost" size="icon" onClick={() => handleDeleteTariff(t.id)} className="h-7 w-7 rounded-lg text-muted-foreground hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* --- CONCENTRACIONES TÉCNICAS (QUÍMICOS) --- */}
        <div className="lg:col-span-12"><Card className="rounded-[2.5rem] border border-border shadow-premium overflow-hidden bg-card"><CardHeader className="bg-muted/30 border-b py-6 px-8 flex flex-row items-center justify-between"><CardTitle className="text-sm font-black uppercase flex items-center gap-3"><Beaker className="h-5 w-5 text-primary" /> Concentraciones Técnicas (Químicos)</CardTitle></CardHeader><CardContent className="p-8 space-y-10"><div className="rounded-[2rem] border border-border overflow-hidden bg-background"><Table><TableHeader className="bg-muted/50"><TableRow><TableHead className="py-6 pl-10 text-[10px] font-black uppercase">Proceso Técnico</TableHead><TableHead className="text-[10px] font-black uppercase">Sustancia / Químico</TableHead><TableHead className="text-[10px] font-black uppercase text-center">Min (gr/L)</TableHead><TableHead className="text-[10px] font-black uppercase text-center">Max (gr/L)</TableHead><TableHead className="text-[10px] font-black uppercase text-right pr-10">Acción</TableHead></TableRow></TableHeader><TableBody>{chemMaestro.map(cm => (<TableRow key={cm.id} className="hover:bg-muted/5 border-b border-border/50"><TableCell className="py-6 pl-10"><span className="font-black text-xs uppercase text-primary">{cm.proceso}</span></TableCell><TableCell><span className="font-bold text-xs uppercase">{cm.sustancia}</span></TableCell><TableCell className="text-center"><Badge variant="outline" className="font-black text-emerald-600 border-emerald-200 bg-emerald-50 h-7 px-4 rounded-lg">{cm.min} gr/L</Badge></TableCell><TableCell className="text-center"><Badge variant="outline" className="font-black text-red-600 border-red-200 bg-red-50 h-7 px-4 rounded-lg">{cm.max} gr/L</Badge></TableCell><TableCell className="text-right pr-10"><div className="flex justify-end gap-2"><Button variant="ghost" size="icon" onClick={() => {}} className="h-9 w-9 rounded-xl text-muted-foreground hover:text-primary"><Edit3 className="h-4 w-4" /></Button><Button variant="ghost" size="icon" onClick={async () => { await deleteDoc(doc(db, "quimicos_procesos_maestro", cm.id)); invalidateTabCachePrefix(user?.uid, user?.role, "mant:chemMaestro"); loadChemMaestro(true); }} className="h-9 w-9 rounded-xl text-muted-foreground hover:text-red-600"><Trash2 className="h-4 w-4" /></Button></div></TableCell></TableRow>))}</TableBody></Table></div></CardContent></Card></div>

        {/* --- PURGA Y LIBERACIÓN DE ESPACIO: PRODUCCIÓN / MANUALIDADES --- */}
        <div className="lg:col-span-12">
          <Card className="rounded-[2.5rem] border-2 border-destructive/20 shadow-premium overflow-hidden bg-card transition-all">
            <CardHeader className="bg-destructive/5 border-b border-destructive/10 py-6 px-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-destructive/10 text-destructive">
                    <Trash2 className="h-5 w-5" />
                  </div>
                  <CardTitle className="text-base font-black uppercase text-foreground tracking-tight">
                    Depuración y Liberación de Espacio: Producción / Manualidades
                  </CardTitle>
                  <Badge variant="outline" className="border-destructive/30 text-destructive bg-destructive/5 font-black text-[9px] uppercase tracking-widest px-3 py-1">
                    Mantenimiento Anual
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground font-medium pl-11">
                  Elimina de forma permanente registros históricos de trabajos de manualidades para liberar almacenamiento en Firestore. Selecciona los meses o rango de fechas que ya no necesitas.
                </p>
              </div>

              {previewQueried && recordsToPurge.length > 0 && (
                <div className="flex items-center gap-2">
                  <Button 
                    variant="outline" 
                    onClick={handleDownloadPurgeBackup}
                    className="h-10 px-4 rounded-xl border-border font-bold text-xs gap-2"
                  >
                    <Download className="h-4 w-4" />
                    Respaldar JSON ({recordsToPurge.length})
                  </Button>
                  <Button 
                    onClick={() => {
                      setConfirmInput("");
                      setIsConfirmDialogOpen(true);
                    }}
                    className="h-10 px-5 rounded-xl bg-destructive hover:bg-destructive/90 text-white font-black text-xs uppercase tracking-wider gap-2 shadow-lg shadow-destructive/20"
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar Definitivamente
                  </Button>
                </div>
              )}
            </CardHeader>

            <CardContent className="p-8 space-y-8">
              {/* Selectores de Período */}
              <div className="bg-muted/20 p-6 rounded-[2rem] border border-border/80 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-4">
                  <div className="flex items-center gap-2">
                    <Label className="text-xs font-black uppercase tracking-wider text-muted-foreground mr-2">Modo de Selección:</Label>
                    <div className="inline-flex p-1 rounded-xl bg-muted/60 border border-border">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => { setPurgeMode("months"); setPreviewQueried(false); }}
                        className={cn("h-8 rounded-lg text-xs font-black uppercase tracking-wider px-4 transition-all", purgeMode === "months" ? "bg-background shadow text-primary" : "text-muted-foreground hover:text-foreground")}
                      >
                        Por Meses y Año
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => { setPurgeMode("range"); setPreviewQueried(false); }}
                        className={cn("h-8 rounded-lg text-xs font-black uppercase tracking-wider px-4 transition-all", purgeMode === "range" ? "bg-background shadow text-primary" : "text-muted-foreground hover:text-foreground")}
                      >
                        Por Rango de Fechas
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">Filtrar Estado:</Label>
                    <Select value={purgeStateFilter} onValueChange={(v) => { setPurgeStateFilter(v); setPreviewQueried(false); }}>
                      <SelectTrigger className="w-64 h-9 erp-input font-bold text-xs rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl">
                        <SelectItem value="all" className="font-bold text-xs">Todos los Estados (Recomendado)</SelectItem>
                        <SelectItem value="aprobado_rechazado" className="font-bold text-xs">Solo Aprobados y Rechazados</SelectItem>
                        <SelectItem value="pendiente" className="font-bold text-xs">Solo Pendientes</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {purgeMode === "months" ? (
                  <div className="space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <Label className="text-xs font-black uppercase tracking-wider text-primary">Año a Purgar:</Label>
                        <Select value={String(purgeYear)} onValueChange={(v) => { setPurgeYear(Number(v)); setPreviewQueried(false); }}>
                          <SelectTrigger className="w-36 h-10 erp-input font-black text-sm rounded-xl">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {[currentYear + 1, currentYear, currentYear - 1, currentYear - 2, currentYear - 3, currentYear - 4].map(y => (
                              <SelectItem key={y} value={String(y)} className="font-black text-xs">{y}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <span className="text-xs text-muted-foreground font-semibold">
                          ({purgeSelectedMonths.length} {purgeSelectedMonths.length === 1 ? "mes seleccionado" : "meses seleccionados"})
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button 
                          type="button" 
                          variant="outline" 
                          size="sm" 
                          onClick={() => { setPurgeSelectedMonths([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]); setPreviewQueried(false); }}
                          className="h-8 px-3 text-[10px] font-black uppercase rounded-lg border-border"
                        >
                          Seleccionar Todo el Año
                        </Button>
                        <Button 
                          type="button" 
                          variant="outline" 
                          size="sm" 
                          onClick={() => { setPurgeSelectedMonths([1, 2, 3, 4, 5, 6]); setPreviewQueried(false); }}
                          className="h-8 px-3 text-[10px] font-black uppercase rounded-lg border-border"
                        >
                          1er Semestre (Ene-Jun)
                        </Button>
                        <Button 
                          type="button" 
                          variant="outline" 
                          size="sm" 
                          onClick={() => { setPurgeSelectedMonths([7, 8, 9, 10, 11, 12]); setPreviewQueried(false); }}
                          className="h-8 px-3 text-[10px] font-black uppercase rounded-lg border-border"
                        >
                          2do Semestre (Jul-Dic)
                        </Button>
                        <Button 
                          type="button" 
                          variant="ghost" 
                          size="sm" 
                          onClick={() => { setPurgeSelectedMonths([]); setPreviewQueried(false); }}
                          className="h-8 px-2.5 text-[10px] font-bold uppercase text-muted-foreground hover:text-destructive"
                        >
                          Limpiar
                        </Button>
                      </div>
                    </div>

                    {/* Grilla interactiva de 12 meses */}
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12 gap-2">
                      {MONTHS_LIST.map((m) => {
                        const isSelected = purgeSelectedMonths.includes(m.num);
                        return (
                          <button
                            key={m.num}
                            type="button"
                            onClick={() => togglePurgeMonth(m.num)}
                            className={cn(
                              "p-3 rounded-2xl border text-center transition-all flex flex-col items-center justify-center gap-1 select-none",
                              isSelected 
                                ? "bg-primary text-white border-primary shadow-md shadow-primary/20 scale-[1.02]" 
                                : "bg-card hover:bg-muted/50 text-muted-foreground border-border/80"
                            )}
                          >
                            <span className="text-[10px] uppercase font-bold tracking-widest opacity-80">{m.short}</span>
                            <span className="text-xs font-black uppercase tracking-tight">{m.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 items-end">
                    <div className="space-y-1.5">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest ml-1">Fecha Inicial (Desde)</Label>
                      <Input 
                        type="date" 
                        value={purgeDateFrom} 
                        onChange={e => { setPurgeDateFrom(e.target.value); setPreviewQueried(false); }}
                        className="erp-input h-11 font-bold" 
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest ml-1">Fecha Final (Hasta)</Label>
                      <Input 
                        type="date" 
                        value={purgeDateTo} 
                        onChange={e => { setPurgeDateTo(e.target.value); setPreviewQueried(false); }}
                        className="erp-input h-11 font-bold" 
                      />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground pb-2">
                        Se abarcarán todos los registros creados entre ambas fechas inclusivas.
                      </p>
                    </div>
                  </div>
                )}

                <div className="pt-2 flex justify-start">
                  <Button 
                    onClick={handlePreviewPurge} 
                    disabled={previewLoading}
                    className="h-11 px-8 rounded-xl bg-primary hover:bg-primary/90 text-white font-black text-xs uppercase tracking-wider gap-2 shadow-lg shadow-primary/20"
                  >
                    {previewLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                    Consultar Registros a Purgar
                  </Button>
                </div>
              </div>

              {/* Panel de Resultados / Vista Previa */}
              {previewQueried && (
                recordsToPurge.length === 0 ? (
                  <div className="p-8 rounded-[2rem] border-2 border-dashed border-border text-center space-y-2 bg-muted/10">
                    <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto" />
                    <p className="text-sm font-black uppercase text-foreground">Sin registros en el período seleccionado</p>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto">
                      No se encontraron trabajos de manualidades para las fechas o meses indicados. La base de datos ya está limpia para este período.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-6 animate-in fade-in duration-300">
                    {/* Tarjetas de Resumen */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div className="bg-destructive/10 border border-destructive/20 rounded-2xl p-4 text-center">
                        <p className="text-[10px] font-black uppercase tracking-widest text-destructive">Registros a Eliminar</p>
                        <p className="text-3xl font-black text-destructive mt-1">{purgeTotals.count.toLocaleString()}</p>
                      </div>
                      <div className="bg-muted/30 border border-border rounded-2xl p-4 text-center">
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Prendas Afectadas</p>
                        <p className="text-3xl font-black text-foreground mt-1">{purgeTotals.prendas.toLocaleString()}</p>
                      </div>
                      <div className="bg-muted/30 border border-border rounded-2xl p-4 text-center">
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Monto Histórico Total</p>
                        <p className="text-3xl font-black text-emerald-600 mt-1">${purgeTotals.monto.toFixed(2)}</p>
                      </div>
                      <div className="bg-muted/30 border border-border rounded-2xl p-4 text-center flex flex-col justify-center">
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">Desglose por Estado</p>
                        <div className="flex items-center justify-center gap-2 text-xs font-black">
                          <span className="text-emerald-600">{purgeTotals.aprobados} Aprob.</span>
                          <span>•</span>
                          <span className="text-amber-600">{purgeTotals.pendientes} Pend.</span>
                          <span>•</span>
                          <span className="text-red-500">{purgeTotals.rechazados} Rech.</span>
                        </div>
                      </div>
                    </div>

                    {/* Alerta de Seguridad */}
                    <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
                      <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-1 text-xs text-amber-800 dark:text-amber-300">
                        <p className="font-black uppercase">¡Atención: Acción Destructiva Permanente!</p>
                        <p>
                          Al confirmar, se eliminarán de raíz los <strong>{purgeTotals.count} registros</strong> de la base de datos de producción (manualidades). Esta acción liberará espacio de forma inmediata. Te recomendamos hacer clic en <strong>"Respaldar JSON"</strong> antes de proceder para conservar un archivo de auditoría si fuera necesario en el futuro.
                        </p>
                      </div>
                    </div>

                    {/* Previa de los primeros registros */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground ml-1">
                          Muestra de registros a purgar (mostrando los primeros {Math.min(8, recordsToPurge.length)} de {recordsToPurge.length}):
                        </Label>
                        <span className="text-[10px] font-bold text-muted-foreground">
                          {purgeMode === "months" ? `Año ${purgeYear} (${purgeSelectedMonths.length} meses)` : `Desde ${purgeDateFrom} hasta ${purgeDateTo}`}
                        </span>
                      </div>
                      <div className="rounded-2xl border border-border overflow-hidden bg-background">
                        <Table>
                          <TableHeader className="bg-muted/50">
                            <TableRow>
                              <TableHead className="py-3 pl-6 text-[9px] font-black uppercase">Fecha</TableHead>
                              <TableHead className="text-[9px] font-black uppercase">Lote</TableHead>
                              <TableHead className="text-[9px] font-black uppercase">Cliente</TableHead>
                              <TableHead className="text-[9px] font-black uppercase">Operario</TableHead>
                              <TableHead className="text-[9px] font-black uppercase">Manualidad</TableHead>
                              <TableHead className="text-[9px] font-black uppercase text-center">Cant.</TableHead>
                              <TableHead className="text-[9px] font-black uppercase text-right pr-6">Estado</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {recordsToPurge.slice(0, 8).map((r, idx) => {
                              const d = getManualidadDate(r);
                              const fStr = d ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : (r.fecha || r.fechaStr || "-");
                              return (
                                <TableRow key={r.id || idx} className="hover:bg-muted/5 border-b border-border/40 text-xs">
                                  <TableCell className="py-2.5 pl-6 font-bold text-muted-foreground">{fStr}</TableCell>
                                  <TableCell className="font-black text-primary uppercase">{r.loteNumero || r.lote || "-"}</TableCell>
                                  <TableCell className="font-bold uppercase text-[11px] truncate max-w-[150px]">{r.clienteNombre || r.cliente || "-"}</TableCell>
                                  <TableCell className="font-medium uppercase text-[11px] truncate max-w-[150px]">{r.operarioNombre || r.operario || "-"}</TableCell>
                                  <TableCell className="font-bold uppercase text-xs">{r.proceso || r.manualidad || "-"}</TableCell>
                                  <TableCell className="text-center font-black text-foreground">{r.cantidad || 0}</TableCell>
                                  <TableCell className="text-right pr-6">
                                    <Badge variant="outline" className={cn(
                                      "text-[9px] font-black uppercase px-2 py-0.5 rounded-md border-none",
                                      r.estado === "aprobado" ? "bg-emerald-500/10 text-emerald-600" :
                                      r.estado === "rechazado" ? "bg-red-500/10 text-red-600" : "bg-amber-500/10 text-amber-600"
                                    )}>
                                      {r.estado || "pendiente"}
                                    </Badge>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    </div>

                    {/* Botones de Acción Final */}
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-border/80">
                      <Button 
                        type="button" 
                        variant="outline" 
                        onClick={handleDownloadPurgeBackup}
                        className="w-full sm:w-auto h-12 px-6 rounded-xl border-border font-bold text-xs gap-2"
                      >
                        <Download className="h-4 w-4" />
                        Descargar Copia de Seguridad JSON ({recordsToPurge.length} registros)
                      </Button>
                      <Button 
                        type="button" 
                        onClick={() => {
                          setConfirmInput("");
                          setIsConfirmDialogOpen(true);
                        }}
                        className="w-full sm:w-auto h-12 px-8 rounded-xl bg-destructive hover:bg-destructive/90 text-white font-black text-xs uppercase tracking-wider gap-2 shadow-lg shadow-destructive/20"
                      >
                        <Trash2 className="h-4 w-4" />
                        Eliminar Definitivamente ({recordsToPurge.length} registros)
                      </Button>
                    </div>
                  </div>
                )
              )}
            </CardContent>
          </Card>
        </div>

      </div>

      {/* MODAL DE EDICIÓN DE USUARIO */}
      <Dialog open={isEditUserOpen} onOpenChange={setIsEditUserOpen}>
        <DialogContent className="rounded-[2.5rem] p-0 overflow-hidden border-none shadow-2xl bg-card max-w-md">
          <div className="p-8 border-b border-border bg-primary/5">
            <DialogTitle className="text-2xl font-black uppercase tracking-tight flex items-center gap-3">
              <Edit3 className="h-6 w-6 text-primary" />
              Editar Perfil
            </DialogTitle>
          </div>
          
          <div className="p-8 space-y-6">
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest ml-1">Nombre Completo</Label>
              <Input 
                value={selectedUser?.nombre || ""} 
                onChange={e => setSelectedUser({...selectedUser, nombre: e.target.value.toUpperCase()})} 
                className="erp-input h-12 font-bold" 
              />
            </div>
            
            <div className="space-y-2">
              <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest ml-1">Rol de Acceso</Label>
              <Select value={selectedUser?.role} onValueChange={v => setSelectedUser({...selectedUser, role: v})}>
                <SelectTrigger className="erp-input h-12 font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-2xl shadow-2xl">
                  {SYSTEM_ROLES.map(r => (
                    <SelectItem key={r} value={r} className="uppercase text-[10px] font-bold">{r.replace('_', ' ')}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="bg-muted/20 p-5 rounded-2xl border border-border flex items-center justify-between">
              <div className="space-y-0.5">
                <Label className="text-sm font-bold uppercase cursor-pointer">Estado de Acceso</Label>
                <p className="text-[10px] text-muted-foreground font-medium">Habilitar/Bloquear entrada al sistema</p>
              </div>
              <Switch 
                checked={Boolean(selectedUser?.activo ?? true)} 
                onCheckedChange={v => setSelectedUser({...selectedUser, activo: v})} 
                className="data-[state=checked]:bg-emerald-500"
              />
            </div>

            <DialogFooter className="gap-3 pt-4 border-t border-border/50">
              <Button variant="ghost" onClick={() => setIsEditUserOpen(false)} className="flex-1 rounded-xl h-12 font-bold uppercase text-xs">
                CANCELAR
              </Button>
              <Button onClick={handleSaveUserEdit} className="flex-1 bg-primary text-white rounded-xl h-12 font-black uppercase text-xs shadow-lg shadow-primary/20">
                GUARDAR PERFIL
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog para Agregar Nueva Manualidad desde el Tarifario */}
      <Dialog open={isNewManualidadDialogOpen} onOpenChange={setIsNewManualidadDialogOpen}>
        <DialogContent className="sm:max-w-[400px] bg-card border-border rounded-[2rem] p-6 shadow-2xl z-[9999]">
          <DialogHeader>
            <DialogTitle className="text-lg font-black uppercase tracking-tight text-foreground flex items-center gap-2">
              <Plus className="h-5 w-5 text-primary" /> Nueva Manualidad
            </DialogTitle>
            <p className="text-xs text-muted-foreground">
              Registra el nombre de una nueva manualidad en el catálogo maestro para poder asignarle tarifas.
            </p>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-muted-foreground">Nombre de la Manualidad</Label>
              <Input 
                placeholder="Ej: COSTURA DE BOTÓN" 
                value={newManualidad} 
                onChange={e => setNewManualidad(e.target.value)} 
                className="erp-input h-10 font-bold uppercase text-xs" 
              />
            </div>
          </div>
          <DialogFooter className="flex gap-2">
            <Button variant="outline" className="h-10 text-xs font-bold rounded-xl" onClick={() => setIsNewManualidadDialogOpen(false)}>
              Cancelar
            </Button>
            <Button className="bg-primary hover:bg-primary/90 text-white h-10 text-xs font-black uppercase rounded-xl shadow-lg" onClick={handleAddManualidadFromDialog} disabled={!newManualidad.trim()}>
              Agregar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIÁLOGO DE CONFIRMACIÓN DE MÁXIMA SEGURIDAD PARA PURGA */}
      <AlertDialog open={isConfirmDialogOpen} onOpenChange={setIsConfirmDialogOpen}>
        <AlertDialogContent className="rounded-[2.5rem] p-0 overflow-hidden border border-destructive/30 shadow-2xl bg-card max-w-lg">
          <div className="p-8 border-b border-destructive/20 bg-destructive/10">
            <AlertDialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-destructive text-white shadow-lg">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <div>
                  <AlertDialogTitle className="text-xl font-black uppercase tracking-tight text-destructive">
                    ¿Confirmar Eliminación Definitiva?
                  </AlertDialogTitle>
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mt-0.5">
                    Operación Irreversible de Liberación de Espacio
                  </p>
                </div>
              </div>
            </AlertDialogHeader>
          </div>

          <div className="p-8 space-y-6">
            <AlertDialogDescription className="text-xs text-foreground/80 leading-relaxed space-y-2">
              <p>
                Estás a punto de borrar definitivamente <strong>{recordsToPurge.length.toLocaleString()} registros</strong> de la colección de manualidades correspondientes a:
              </p>
              <div className="p-3 rounded-xl bg-muted/40 border border-border font-black text-xs text-primary">
                {purgeMode === "months" 
                  ? `Año ${purgeYear} — Meses: ${purgeSelectedMonths.map(m => MONTHS_LIST.find(x => x.num === m)?.name).join(", ")}` 
                  : `Período: ${purgeDateFrom} hasta ${purgeDateTo}`}
              </div>
              <p className="text-destructive font-bold">
                ⚠️ Una vez eliminados, estos registros no se podrán recuperar en el sistema ni en la vista de producción.
              </p>
            </AlertDialogDescription>

            <div className="space-y-2 pt-2 border-t border-border">
              <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">
                Para confirmar, escribe la palabra <span className="text-destructive font-black">ELIMINAR</span> a continuación:
              </Label>
              <Input
                value={confirmInput}
                onChange={e => setConfirmInput(e.target.value.toUpperCase())}
                placeholder="ELIMINAR"
                disabled={isPurging}
                className="erp-input h-12 font-black tracking-widest text-center text-destructive text-base"
                autoFocus
              />
            </div>

            {isPurging && (
              <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 flex items-center gap-3">
                <Loader2 className="h-5 w-5 animate-spin text-destructive shrink-0" />
                <p className="text-xs font-black text-destructive uppercase tracking-wide">
                  {purgeProgress || "Eliminando registros por lotes en Firestore..."}
                </p>
              </div>
            )}

            <AlertDialogFooter className="gap-3 pt-4 border-t border-border/50">
              <AlertDialogCancel 
                disabled={isPurging} 
                onClick={() => setIsConfirmDialogOpen(false)}
                className="rounded-xl h-12 font-bold uppercase text-xs border-border"
              >
                Cancelar
              </AlertDialogCancel>
              <Button
                type="button"
                onClick={handleExecutePurge}
                disabled={confirmInput.trim().toUpperCase() !== "ELIMINAR" || isPurging}
                className="bg-destructive hover:bg-destructive/90 text-white rounded-xl h-12 font-black uppercase text-xs shadow-lg shadow-destructive/20 gap-2 flex-1"
              >
                {isPurging ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {isPurging ? "Borrando..." : "Confirmar y Purgar Definitivamente"}
              </Button>
            </AlertDialogFooter>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
