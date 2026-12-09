"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import { 
  Search, 
  Loader2, 
  History as HistoryIcon, 
  Clock, 
  User, 
  CheckCircle2, 
  XCircle, 
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  RefreshCcw,
  Zap,
  ShieldCheck
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { HandicraftsReviewTable } from "@/components/produccion/handicrafts-review-table";
import { useAuth } from "@/hooks/use-auth";
import { db } from "@/lib/firebase";
import { 
  collection, 
  query, 
  updateDoc, 
  doc, 
  Timestamp,
  orderBy,
  deleteDoc,
  where,
  limit,
  serverTimestamp,
  getDocs,
  writeBatch
} from "firebase/firestore";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { format, startOfMonth, endOfMonth, addMonths, subMonths } from "date-fns";
import { es } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";
import { useRouter } from "next/navigation";
import { toDate } from "@/lib/toDate";
import {
  MANUAL_WORKS_TTL_MS,
  PROD_ENTRIES_TTL_MS,
  getCachedManualWorks,
  setCachedManualWorks,
  invalidateManualWorksCache,
  getCachedProdEntries,
  setCachedProdEntries,
  fetchProduccionOnce,
} from "@/lib/produccion-session-cache";

/**
 * MOTOR DE RESOLUCIÓN DE IDENTIDAD VISIBLE (LOTE)
 */
function getVisibleLotName(lote: any): string {
  if (!lote) return "S/L";
  const candidates = [
    lote.lotNumber,
    lote.numeroLote,
    lote.loteId,
    lote.lote,
    lote.loteNumero,
    lote.numLote,
    lote.id
  ];

  for (const val of candidates) {
    const s = String(val ?? "").trim();
    if (s && s.length < 25 && s !== "[object Object]" && s.toLowerCase() !== "undefined") {
      return s.toUpperCase();
    }
  }
  return "S/L";
}

export default function ProduccionPage() {
  const { user } = useAuth();
  const router = useRouter();
  const isReadOnly = user?.role === "socio";

  const [activeTab, setActiveTab] = useState("pendiente");
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [busquedaGlobal, setBusquedaGlobal] = useState(false);

  const initialPeriodKey = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, "0")}`;
  const _initManual = getCachedManualWorks(user?.uid, user?.role, initialPeriodKey);
  const [entries, setEntries] = useState<any[]>([]);
  const [manualWorks, setManualWorks] = useState<any[]>(() => _initManual?.items ?? []);
  const [loading, setLoading] = useState(!_initManual);

  // ESTADOS DE BÚSQUEDA DEBOUNCED
  const [searchTerm, setSearchTerm] = useState("");
  const [searchOperator, setSearchOperator] = useState("");
  const [inputSearch, setInputSearch] = useState("");
  const [inputOperator, setInputOperator] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(inputSearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [inputSearch]);

  useEffect(() => {
    const timer = setTimeout(() => setSearchOperator(inputOperator.trim()), 300);
    return () => clearTimeout(timer);
  }, [inputOperator]);

  const [manualSortKey, setManualSortKey] = useState("createdAt");
  const [manualSortDir, setManualSortDir] = useState("desc");
  
  const { toast } = useToast();

  /**
   * MOTOR DE CARGA OPTIMIZADO EN PARALELO
   * Descarga manualidades del mes y entradas relacionadas para cruce de lotes en una sola ráfaga.
   */
  const loadData = useCallback(async (silent = false, force = false) => {
    if (!db || !user) return;
    const targetMonthNum = selectedDate.getMonth() + 1;
    const targetMonthStr = String(targetMonthNum).padStart(2, "0");
    const targetYearStr = String(selectedDate.getFullYear());
    const periodKey = busquedaGlobal ? "GLOBAL" : `${targetYearStr}-${targetMonthStr}`;

    // Rango para Entradas (Ventana de 3 meses para cruce de lotes)
    const threeMonthsAgo = new Date(selectedDate);
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 2);
    const startEntries = Timestamp.fromDate(startOfMonth(threeMonthsAgo));
    const end = Timestamp.fromDate(endOfMonth(selectedDate));
    const entriesCacheKey = `${startEntries.seconds}-${end.seconds}`;

    const cachedManual = !force ? getCachedManualWorks(user.uid, user.role, periodKey) : null;
    const cachedEntries = !force ? getCachedProdEntries(user.uid, user.role, entriesCacheKey) : null;

    if (cachedEntries) {
      setEntries(cachedEntries.items);
    }
    if (cachedManual) {
      setManualWorks(cachedManual.items);
      setLoading(false);
      const manualFresh = Date.now() - cachedManual.fetchedAt <= MANUAL_WORKS_TTL_MS;
      const entriesFresh = !!cachedEntries && Date.now() - cachedEntries.fetchedAt <= PROD_ENTRIES_TTL_MS;
      if (manualFresh && entriesFresh) {
        return;
      }
    } else if (!silent) {
      setLoading(true);
    }

    try {
      // Rango de fechas de trabajo YYYY-MM-DD para el mes seleccionado
      const lastDayOfMonth = new Date(selectedDate.getFullYear(), targetMonthNum, 0).getDate();
      const startStr = `${targetYearStr}-${targetMonthStr}-01`;
      const endStr = `${targetYearStr}-${targetMonthStr}-${String(lastDayOfMonth).padStart(2, "0")}`;

      const entriesFresh = !force && !!cachedEntries && Date.now() - cachedEntries.fetchedAt <= PROD_ENTRIES_TTL_MS;
      const entriesPromise = entriesFresh
        ? Promise.resolve(cachedEntries!.items)
        : fetchProduccionOnce(user.uid, user.role, `entries:${entriesCacheKey}`, async () => {
            const qEntries = query(
              collection(db, "entries"), 
              where("date", ">=", startEntries),
              where("date", "<=", end),
              orderBy("date", "desc"),
              limit(300)
            );
            const snap = await getDocs(qEntries).catch(() => ({ docs: [] }));
            return (snap as any).docs?.map((d: any) => ({ id: d.id, ...d.data() })) || [];
          });

      const manualPromise = fetchProduccionOnce(user.uid, user.role, `manual:${periodKey}`, async () => {
        let allManualList: any[] = [];
        if (busquedaGlobal) {
          const snap = await getDocs(query(collection(db, "manualidades"), limit(1000)));
          allManualList = snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
        } else {
          const manualResults = await Promise.all([
            getDocs(query(collection(db, "manualidades"), where("fecha", ">=", startStr), where("fecha", "<=", endStr))).catch(() => ({ docs: [] })),
            getDocs(query(collection(db, "manualidades"), where("fechaStr", ">=", startStr), where("fechaStr", "<=", endStr))).catch(() => ({ docs: [] })),
            getDocs(query(collection(db, "manualidades"), where("estado", "==", "pendiente"))).catch(() => ({ docs: [] }))
          ]);
          const docsMap = new Map<string, any>();
          manualResults.forEach(snap => {
            if (snap && snap.docs) {
              snap.docs.forEach((docSnap: any) => {
                docsMap.set(docSnap.id, { id: docSnap.id, ...docSnap.data() });
              });
            }
          });

          // Fallback preventivo SOLO si no trajo absolutamente nada por falta de índice
          if (docsMap.size === 0) {
            const fallbackSnap = await getDocs(query(collection(db, "manualidades"), limit(1000))).catch(() => ({ docs: [] }));
            if (fallbackSnap && (fallbackSnap as any).docs) {
              (fallbackSnap as any).docs.forEach((docSnap: any) => {
                docsMap.set(docSnap.id, { id: docSnap.id, ...docSnap.data() });
              });
            }
          }

          allManualList = Array.from(docsMap.values());
        }

        // Filtrar y ordenar en memoria estrictamente por la fecha de origen real
        return allManualList
          .filter((work: any) => {
            if (busquedaGlobal) return true;
            
            const fechaVal = work.fecha || work.fechaStr || "";
            
            // 1. Formato YYYY-MM-DD
            if (typeof fechaVal === "string" && /^\d{4}-\d{2}-\d{2}$/.test(fechaVal)) {
              const [year, month] = fechaVal.split("-");
              return month === targetMonthStr && year === targetYearStr;
            }

            // 2. Formato DD/MM/YYYY
            if (typeof fechaVal === "string" && /^\d{2}\/\d{2}\/\d{4}$/.test(fechaVal)) {
              const [day, month, year] = fechaVal.split("/");
              return month === targetMonthStr && year === targetYearStr;
            }

            // 3. Objeto Date o Timestamp en campo de fecha real
            const d = toDate(work.fecha || work.fechaStr || work.workDate);
            if (d) {
              const m = String(d.getMonth() + 1).padStart(2, "0");
              const y = String(d.getFullYear());
              return m === targetMonthStr && y === targetYearStr;
            }

            // 4. Último recurso (si el registro no tuviera ningún campo de fecha real)
            const createdDate = toDate(work.createdAt);
            if (createdDate) {
              const m = String(createdDate.getMonth() + 1).padStart(2, "0");
              const y = String(createdDate.getFullYear());
              return m === targetMonthStr && y === targetYearStr;
            }

            return false;
          })
          .sort((a: any, b: any) => {
            const timeA = toDate(a.fecha || a.fechaStr || a.workDate || a.createdAt)?.getTime() || 0;
            const timeB = toDate(b.fecha || b.fechaStr || b.workDate || b.createdAt)?.getTime() || 0;
            return timeB - timeA;
          });
      });

      const [manualList, entriesList] = await Promise.all([manualPromise, entriesPromise]);

      if (!entriesFresh) {
        setCachedProdEntries(user.uid, user.role, entriesCacheKey, entriesList);
      }
      setCachedManualWorks(user.uid, user.role, periodKey, manualList);
      setManualWorks(manualList);
      setEntries(entriesList);
    } catch (error) {
      console.warn("Error en carga de producción:", error);
    } finally {
      setLoading(false);
    }
  }, [selectedDate, busquedaGlobal, user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Revalidar en segundo plano al recuperar foco si expiró el TTL (mantiene estados actualizados entre dispositivos)
  useEffect(() => {
    if (!user) return;
    const onFocus = () => {
      const periodKey = busquedaGlobal
        ? "GLOBAL"
        : `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, "0")}`;
      const cached = getCachedManualWorks(user.uid, user.role, periodKey);
      if (!cached || Date.now() - cached.fetchedAt > MANUAL_WORKS_TTL_MS) {
        loadData(true, false);
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user, busquedaGlobal, selectedDate, loadData]);

  const handleSort = useCallback((key: string) => {
    setManualSortKey(prevKey => {
      if (prevKey === key) {
        setManualSortDir(d => (d === "asc" ? "desc" : "asc"));
        return prevKey;
      }
      setManualSortDir(key === "createdAt" ? "desc" : "asc");
      return key;
    });
  }, []);

  const handleTabChange = useCallback((nextTab: string) => {
    setActiveTab(nextTab);
    if (nextTab === "aprobado_final") {
      setManualSortKey("aprobadoFinalAt");
      setManualSortDir("asc");
    } else {
      setManualSortKey(prev => {
        if (prev === "aprobadoFinalAt") {
          setManualSortDir("desc");
          return "createdAt";
        }
        return prev;
      });
    }
  }, []);

  // ÍNDICE EN MEMORIA O(1) PARA CANTIDAD ORIGINAL DE LOTES (Evita 5 millones de ciclos por segundo)
  const lotMasterQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of entries) {
      const lotesArr = entry.lotes || entry.lots || [];
      for (const lot of lotesArr) {
        const lotName = getVisibleLotName(lot);
        if (lotName && !map.has(lotName)) {
          const prendas = lot.garments || lot.prendas || [];
          const qty = prendas.length > 0
            ? prendas.reduce((acc: number, g: any) => acc + (Number(g.quantity || g.cantidad || g.cantidadConfirmada || 0) || 0), 0)
            : Number(lot.cantidad || lot.cantidadConfirmada || lot.quantity || lot.total || 0);
          map.set(lotName, qty);
        }
      }
    }
    return map;
  }, [entries]);

  const filteredManualWorks = useMemo(() => {
    const s = searchTerm.toLowerCase();
    const op = searchOperator.toLowerCase();
    
    // 1. Filtrar primero por la sub-pestaña activa y términos de búsqueda
    const filtered = manualWorks.filter(m => 
      m.estado === activeTab &&
      (!s || m.loteNumero?.toLowerCase().includes(s) || m.clienteNombre?.toLowerCase().includes(s)) && 
      (!op || m.operarioNombre?.toLowerCase().includes(op))
    );

    // 2. Enriquecer únicamente los elementos filtrados mediante acceso instantáneo O(1)
    const enriched = filtered.map(work => {
      const workLote = String(work.loteNumero).trim().toUpperCase();
      const masterQty = lotMasterQtyMap.get(workLote);
      return { 
        ...work, 
        loteOriginalCant: masterQty !== undefined ? masterQty : undefined
      };
    });

    return enriched.sort((a, b) => {
      let compA: any;
      let compB: any;

      if (manualSortKey === "aprobadoFinalAt") {
        const getApprovalMs = (w: any) => {
          const raw = w.aprobadoFinalAt || w.updatedAt || w.reviewedAt || w.createdAt;
          if (!raw) return 0;
          if (typeof raw?.toMillis === "function") return raw.toMillis();
          if (typeof raw === "object" && "seconds" in raw) {
            return Number(raw.seconds) * 1000 + Math.floor(Number(raw.nanoseconds || 0) / 1e6);
          }
          return toDate(raw)?.getTime() || 0;
        };
        compA = getApprovalMs(a);
        compB = getApprovalMs(b);
      } else if (manualSortKey === "createdAt") {
        const dRestoredA = toDate(a.fecha || a.fechaStr || a.workDate || a.createdAt);
        const dRestoredB = toDate(b.fecha || b.fechaStr || b.workDate || b.createdAt);
        compA = dRestoredA ? dRestoredA.getTime() : 0;
        compB = dRestoredB ? dRestoredB.getTime() : 0;
      } else {
        const valA = a[manualSortKey];
        const valB = b[manualSortKey];
        
        const getComparable = (v: any) => {
          if (!v) return "";
          if (v && typeof v === 'object' && v.seconds !== undefined) return v.seconds; 
          return v;
        };

        compA = getComparable(valA);
        compB = getComparable(valB);
      }

      const numA = Number(compA);
      const numB = Number(compB);
      if (compA !== "" && compB !== "" && !isNaN(numA) && !isNaN(numB)) {
        return manualSortDir === "asc" ? numA - numB : numB - numA;
      }

      const strA = String(compA || "").toLowerCase();
      const strB = String(compB || "").toLowerCase();
      return manualSortDir === "asc" ? strA.localeCompare(strB, 'es') : strB.localeCompare(strA, 'es');
    });
  }, [manualWorks, activeTab, searchTerm, searchOperator, manualSortKey, manualSortDir, lotMasterQtyMap]);

  const handleReviewManualWork = (workId: string, status: 'aprobado' | 'aprobado_final' | 'rechazado' | 'pendiente', price?: number) => {
    if (isReadOnly) return;

    const work = manualWorks.find(m => m.id === workId);
    if (!work) return;

    const originalWork = { ...work };
    const shouldVerifyDbDuplicate = status === 'aprobado' && work.estado === 'pendiente';

    // 1. VALIDACIÓN INSTANTÁNEA EN MEMORIA LOCAL (0 ms, sin bloquear por red)
    if (shouldVerifyDbDuplicate) {
      const targetLote = String(work.loteNumero || "").trim().toUpperCase();
      const targetProceso = String(work.proceso || "").trim().toUpperCase();
      const targetOperario = String(work.operarioNombre || work.operarioId || "").trim().toUpperCase();
      const targetCantidad = Number(work.cantidad);

      const hasLocalDuplicate = manualWorks.some(m =>
        m.id !== workId &&
        (m.estado === "aprobado" || m.estado === "aprobado_final") &&
        String(m.loteNumero || "").trim().toUpperCase() === targetLote &&
        String(m.proceso || "").trim().toUpperCase() === targetProceso &&
        String(m.operarioNombre || m.operarioId || "").trim().toUpperCase() === targetOperario &&
        Number(m.cantidad) === targetCantidad
      );

      if (hasLocalDuplicate) {
        toast({
          variant: "destructive",
          title: "Error de Aprobación",
          description: "Ya existe un registro aprobado para este lote, operario y cantidad."
        });
        return;
      }
    }

    // Calcular valores optimistas
    const precioFinal = price;
    let totalFinal = work.total || 0;
    if ((status === 'aprobado' || status === 'aprobado_final') && price !== undefined) {
      totalFinal = price * (work.cantidad || 0);
    }

    const currentPeriodKey = busquedaGlobal
      ? "GLOBAL"
      : `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, "0")}`;
    const reviewerName = user?.displayName || "Sistema";
    const nowDate = new Date();

    // 2. ACTUALIZACIÓN OPTIMISTA INSTANTÁNEA (0 ms, funcional para soportar clics rápidos consecutivos)
    setManualWorks(prev => {
      const next = prev.map(m => {
        if (m.id !== workId) return m;
        return {
          ...m,
          estado: status,
          precioUnitario: precioFinal !== undefined ? precioFinal : m.precioUnitario,
          total: precioFinal !== undefined ? totalFinal : m.total,
          reviewedBy: status !== 'pendiente' ? reviewerName : null,
          reviewedAt: status !== 'pendiente' ? nowDate : null,
          aprobadoFinalBy: status === 'aprobado_final' ? reviewerName : null,
          aprobadoFinalAt: status === 'aprobado_final' ? nowDate : null
        };
      });
      setCachedManualWorks(user?.uid, user?.role, currentPeriodKey, next);
      return next;
    });

    // Notificación inmediata al usuario
    const toastTitle = status === 'aprobado_final' 
      ? "Lote enviado a Aprobado Final" 
      : status === 'aprobado' 
      ? "Lote Aprobado" 
      : status === 'rechazado' 
      ? "Lote Rechazado" 
      : "Lote devuelto a Pendientes";
    toast({ title: toastTitle });

    // Rollback quirúrgico: solo revierte este registro específico sin afectar otros clics rápidos
    const rollbackSingleWork = (errorTitle: string, errorDescription: string) => {
      setManualWorks(prev => {
        const reverted = prev.map(m => (m.id === workId ? originalWork : m));
        setCachedManualWorks(user?.uid, user?.role, currentPeriodKey, reverted);
        return reverted;
      });
      toast({
        variant: "destructive",
        title: errorTitle,
        description: errorDescription
      });
    };

    // 3. SINCRONIZACIÓN ASÍNCRONA EN SEGUNDO PLANO (No bloquea la interfaz)
    void (async () => {
      try {
        if (shouldVerifyDbDuplicate) {
          try {
            const q = query(
              collection(db, "manualidades"),
              where("loteNumero", "==", work.loteNumero),
              where("proceso", "==", work.proceso),
              where("operarioNombre", "==", work.operarioNombre || work.operarioId || ""),
              where("estado", "in", ["aprobado", "aprobado_final"])
            );
            const querySnapshot = await getDocs(q);
            const isDuplicateInDb = querySnapshot.docs.some(
              docSnap => docSnap.id !== workId && Number(docSnap.data().cantidad) === Number(work.cantidad)
            );

            if (isDuplicateInDb) {
              rollbackSingleWork(
                "Error de Aprobación",
                `El lote ${work.loteNumero} ya está registrado y aprobado en el sistema.`
              );
              return;
            }
          } catch (dupError) {
            console.warn("Verificación de duplicados completada con advertencia:", dupError);
          }
        }

        const updates: any = { 
          estado: status, 
          updatedAt: serverTimestamp()
        };

        if (status === 'aprobado_final') {
          updates.aprobadoFinalBy = reviewerName;
          updates.aprobadoFinalAt = serverTimestamp();
        } else if (status === 'aprobado') {
          updates.reviewedBy = reviewerName;
          updates.reviewedAt = serverTimestamp();
          updates.fechaAprobacion = serverTimestamp();
          updates.aprobadoFinalBy = null;
          updates.aprobadoFinalAt = null;
        } else if (status === 'pendiente') {
          updates.reviewedBy = null;
          updates.reviewedAt = null;
          updates.fechaAprobacion = null;
          updates.aprobadoFinalBy = null;
          updates.aprobadoFinalAt = null;
        } else if (status === 'rechazado') {
          updates.reviewedBy = reviewerName;
          updates.reviewedAt = serverTimestamp();
          updates.aprobadoFinalBy = null;
          updates.aprobadoFinalAt = null;
        }

        if ((status === 'aprobado' || status === 'aprobado_final') && price !== undefined) {
          updates.precioUnitario = price;
          updates.total = totalFinal;
        }

        await updateDoc(doc(db, "manualidades", workId), updates);
      } catch (error) {
        console.error("Error asincrónico al sincronizar en Firestore:", error);
        invalidateManualWorksCache(user?.uid, user?.role);
        rollbackSingleWork(
          "Error al actualizar en Firestore",
          `No se pudo sincronizar el lote ${work.loteNumero}. Se revirtió su estado.`
        );
      }
    })();
  };

  const handleUpdateManualWork = useCallback(async (workId: string, data: any) => {
    if (isReadOnly) return;
    // Evitar escritura innecesaria en Firestore si ningún campo cambió respecto al registro actual
    const existing = manualWorks.find(w => w.id === workId);
    if (existing) {
      const hasChanges = Object.keys(data).some((k) => {
        const nextVal = data[k];
        const prevVal = existing[k];
        if (typeof nextVal === "number" || typeof prevVal === "number") {
          return Number(nextVal ?? 0) !== Number(prevVal ?? 0);
        }
        return String(nextVal ?? "") !== String(prevVal ?? "");
      });
      if (!hasChanges) {
        return;
      }
    }
    try {
      const workRef = doc(db, "manualidades", workId);
      await updateDoc(workRef, {
        ...data,
        updatedAt: serverTimestamp(),
        lastEditedBy: user?.displayName || "Sistema"
      });
      invalidateManualWorksCache(user?.uid, user?.role);
      toast({ title: "Registro Actualizado" });
      loadData(true, true);
    } catch (e) {
      toast({ variant: "destructive", title: "Error al actualizar" });
    }
  }, [isReadOnly, manualWorks, user, toast, loadData]);

  const handleDeleteManualWork = useCallback(async (workId: string) => {
    if (isReadOnly) return;
    if (!window.confirm("¿Está seguro de eliminar este registro de lote de forma permanente?")) return;
    try {
      await deleteDoc(doc(db, "manualidades", workId));
      invalidateManualWorksCache(user?.uid, user?.role);
      toast({ title: "Registro eliminado" });
      loadData(true, true);
    } catch (e) {
      toast({ variant: "destructive", title: "Error al eliminar" });
    }
  }, [isReadOnly, user, toast, loadData]);

  const [syncingTariffs, setSyncingTariffs] = useState(false);

  const handleSyncTariffs = async () => {
    if (!db) return;
    setSyncingTariffs(true);
    try {
      // 1. Obtener todas las tarifas
      const tariffSnap = await getDocs(collection(db, "manualidad_tarifas"));
      const tariffsList = tariffSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));

      if (tariffsList.length === 0) {
        toast({
          variant: "destructive",
          title: "Sincronización cancelada",
          description: "No se encontraron tarifas registradas en 'manualidad_tarifas'."
        });
        setSyncingTariffs(false);
        return;
      }

      // 2. Obtener todos los registros de manualidades que estén pendientes
      const q = query(collection(db, "manualidades"), where("estado", "==", "pendiente"));
      const manualSnap = await getDocs(q);
      
      let updatedCount = 0;
      let skippedCount = 0;
      const batch = writeBatch(db);

      for (const docSnap of manualSnap.docs) {
        const data = docSnap.data();
        const price = Number(data.precioUnitario || 0);
        const total = Number(data.total || 0);

        if (price === 0 || total === 0) {
          const proceso = String(data.proceso || "").trim().toUpperCase();
          const tipoPrenda = String(data.tipoPrenda || "Adulto").trim();
          
          const tariff = tariffsList.find((t: any) => 
            String(t.manualidad || t.processName || t.id).trim().toUpperCase() === proceso
          );

          if (tariff) {
            const isAdult = tipoPrenda.toLowerCase() === "adulto";
            const currentPrice = isAdult 
              ? Number(tariff.precioAdulto ?? tariff.adultPrice ?? 0)
              : Number(tariff.precioNino ?? tariff.childPrice ?? 0);
            
            const qty = Number(data.cantidad || 0);
            const newTotal = currentPrice * qty;

            batch.update(doc(db, "manualidades", docSnap.id), {
              precioUnitario: currentPrice,
              total: newTotal,
              updatedAt: serverTimestamp(),
              lastEditedBy: "Sistema (Sincronización)"
            });
            updatedCount++;
          } else {
            skippedCount++;
          }
        }
      }

      if (updatedCount > 0) {
        await batch.commit();
        invalidateManualWorksCache(user?.uid, user?.role);
        toast({
          title: "Sincronización Completada",
          description: `Se actualizaron ${updatedCount} lotes con sus tarifas. (${skippedCount} sin tarifa encontrada)`
        });
        loadData(true, true);
      } else {
        toast({
          title: "Sin cambios",
          description: "No se encontraron lotes pendientes con costo $0.00 que requieran actualización."
        });
      }
    } catch (error: any) {
      console.error("Error al sincronizar tarifas:", error);
      toast({
        variant: "destructive",
        title: "Error de Sincronización",
        description: error.message || "Ocurrió un error inesperado al actualizar Firestore."
      });
    } finally {
      setSyncingTariffs(false);
    }
  };

  const pendingZeroCostCount = useMemo(() => {
    return manualWorks.filter(m => m.estado === "pendiente" && (Number(m.precioUnitario || 0) === 0 || Number(m.total || 0) === 0)).length;
  }, [manualWorks]);

  const handlePrevMonth = () => setSelectedDate(prev => subMonths(prev, 1));
  const handleNextMonth = () => setSelectedDate(prev => addMonths(prev, 1));

  return (
    <div className="space-y-8 max-w-[1600px] mx-auto animate-in fade-in duration-500 pb-20">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-4xl font-black text-foreground tracking-tighter uppercase">Revisión de Manualidades</h1>
          <p className="text-muted-foreground text-sm font-medium">Control de calidad y aprobación por periodo y estado.</p>
          {isReadOnly && <Badge className="bg-amber-500 text-white border-none font-bold uppercase text-[10px] px-3 mt-2">Modo Solo Lectura</Badge>}
        </div>

        <div className="bg-muted/30 p-2 rounded-xl border border-border flex flex-col lg:flex-row items-center gap-4">
          <div className="relative w-full lg:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input placeholder="Lote o Cliente..." className="pl-10 erp-input h-10 text-xs w-full bg-background border border-border rounded-lg outline-none" value={inputSearch} onChange={e => setInputSearch(e.target.value)} />
          </div>
          <div className="relative w-full lg:w-64">
            <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input placeholder="Operario..." className="pl-10 erp-input h-10 text-xs border-primary/20 w-full bg-background border rounded-lg outline-none" value={inputOperator} onChange={e => setInputOperator(e.target.value)} />
          </div>
          {(user?.displayName === 'EDGAR ADMIN' || user?.email === 'ugeofly@hotmail.com' || process.env.NODE_ENV === 'development') && (
            <label className="flex items-center gap-2 cursor-pointer bg-primary/5 hover:bg-primary/10 border border-primary/20 px-3 py-2 rounded-lg transition-colors h-10 shrink-0 select-none">
              <input type="checkbox" checked={busquedaGlobal} onChange={e => setBusquedaGlobal(e.target.checked)} className="w-3.5 h-3.5 accent-primary cursor-pointer" />
              <span className="text-[10px] font-black uppercase tracking-widest text-primary">Búsqueda Global (Todo el Historial)</span>
            </label>
          )}
          <div className="h-10 flex items-center px-4 bg-background border border-border rounded-lg text-[10px] font-black uppercase text-muted-foreground">
            {loading ? <Loader2 className="h-3 w-3 animate-spin mr-2" /> : <span className="text-primary mr-2 text-sm">{filteredManualWorks.length}</span>} Registros
          </div>
        </div>
      </div>

      <div className="flex flex-col space-y-6">
        <div className="flex items-center justify-center gap-6 bg-card border border-border p-4 rounded-[2rem] shadow-premium max-w-fit mx-auto">
          <Button variant="ghost" size="icon" onClick={handlePrevMonth} className="h-10 w-10 rounded-full hover:bg-primary/10 text-primary">
            <ChevronLeft className="h-6 w-6" />
          </Button>
          <div className="flex items-center gap-3 min-w-[200px] justify-center">
            <CalendarDays className="h-5 w-5 text-primary" />
            <span className="text-lg font-black uppercase tracking-tight text-foreground">
              {format(selectedDate, "MMMM yyyy", { locale: es })}
            </span>
          </div>
          <Button variant="ghost" size="icon" onClick={handleNextMonth} className="h-10 w-10 rounded-full hover:bg-primary/10 text-primary">
            <ChevronRight className="h-6 w-6" />
          </Button>
          <div className="w-px h-8 bg-border mx-2" />
          <Button 
            onClick={() => loadData(false, true)} 
            disabled={loading}
            className="h-10 px-4 bg-muted hover:bg-muted/80 text-foreground font-black text-[10px] uppercase tracking-widest gap-2 rounded-xl border border-border"
          >
            {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCcw className="h-3 w-3" />}
            Consultar
          </Button>
          {!isReadOnly && (
            <>
              <div className="w-px h-8 bg-border mx-2" />
              <Button
                onClick={handleSyncTariffs}
                disabled={loading || syncingTariffs}
                className="h-10 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] uppercase tracking-widest gap-2 rounded-xl border-none shadow-md shadow-emerald-500/10"
              >
                {syncingTariffs ? <Loader2 className="h-3 w-3 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                Sincronizar Tarifas
              </Button>
            </>
          )}
        </div>

        {!isReadOnly && pendingZeroCostCount > 0 && (
          <div className="bg-amber-500/10 border border-amber-500/20 rounded-[1.5rem] p-4 flex flex-col sm:flex-row items-center justify-between gap-4 animate-pulse">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-amber-600 shrink-0" />
              <div className="space-y-0.5">
                <p className="text-xs font-black uppercase text-amber-800">Lotes Pendientes sin Costo</p>
                <p className="text-[11px] text-amber-700 font-medium">Hay {pendingZeroCostCount} lotes en este periodo con precio o total en $0.00. Sincroniza las tarifas para corregirlos.</p>
              </div>
            </div>
            <Button
              onClick={handleSyncTariffs}
              disabled={loading || syncingTariffs}
              className="w-full sm:w-auto h-9 px-4 bg-amber-600 hover:bg-amber-700 text-white font-black text-[9px] uppercase tracking-widest gap-2 rounded-xl border-none shadow-md shadow-amber-500/10 shrink-0"
            >
              {syncingTariffs ? <Loader2 className="h-3 w-3 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
              Sincronizar Ahora
            </Button>
          </div>
        )}

        <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full space-y-6">
          <TabsList className="bg-muted/70 border border-border p-1.5 h-14 w-fit rounded-2xl gap-2 shadow-inner">
            <TabsTrigger 
              value="pendiente" 
              className="px-6 h-11 rounded-xl font-black text-xs uppercase tracking-wider gap-2 text-muted-foreground transition-all hover:text-foreground data-[state=active]:bg-amber-600 data-[state=active]:text-white data-[state=active]:shadow-md"
            >
              <Clock className="h-4 w-4" /> Pendientes
            </TabsTrigger>
            <TabsTrigger 
              value="aprobado" 
              className="px-6 h-11 rounded-xl font-black text-xs uppercase tracking-wider gap-2 text-muted-foreground transition-all hover:text-foreground data-[state=active]:bg-blue-600 data-[state=active]:text-white data-[state=active]:shadow-md"
            >
              <CheckCircle2 className="h-4 w-4" /> Aprobados
            </TabsTrigger>
            <TabsTrigger 
              value="aprobado_final" 
              className="px-6 h-11 rounded-xl font-black text-xs uppercase tracking-wider gap-2 text-muted-foreground transition-all hover:text-foreground data-[state=active]:bg-emerald-600 data-[state=active]:text-white data-[state=active]:shadow-md"
            >
              <ShieldCheck className="h-4 w-4" /> Aprobado Final
            </TabsTrigger>
            <TabsTrigger 
              value="rechazado" 
              className="px-6 h-11 rounded-xl font-black text-xs uppercase tracking-wider gap-2 text-muted-foreground transition-all hover:text-foreground data-[state=active]:bg-red-600 data-[state=active]:text-white data-[state=active]:shadow-md"
            >
              <XCircle className="h-4 w-4" /> Rechazados
            </TabsTrigger>
          </TabsList>

          <TabsContent value="pendiente" className="m-0 outline-none">
            {loading ? (
              <div className="h-64 flex flex-col items-center justify-center space-y-4">
                <Loader2 className="h-12 w-12 animate-spin text-primary/20" />
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Sincronizando mes...</p>
              </div>
            ) : (
              <HandicraftsReviewTable 
                works={filteredManualWorks} 
                onReview={handleReviewManualWork} 
                onUpdate={handleUpdateManualWork}
                onDelete={handleDeleteManualWork}
                isHistory={false} 
                sortKey={manualSortKey} 
                sortDir={manualSortDir} 
                onSort={handleSort} 
              />
            )}
          </TabsContent>
          
          <TabsContent value="aprobado" className="m-0 outline-none">
            {loading ? (
              <div className="h-64 flex flex-col items-center justify-center space-y-4">
                <Loader2 className="h-12 w-12 animate-spin text-primary/20" />
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Recuperando aprobados...</p>
              </div>
            ) : (
              <HandicraftsReviewTable 
                works={filteredManualWorks} 
                onReview={handleReviewManualWork} 
                onUpdate={handleUpdateManualWork}
                onDelete={handleDeleteManualWork}
                isHistory={true} 
                sortKey={manualSortKey} 
                sortDir={manualSortDir} 
                onSort={handleSort} 
              />
            )}
          </TabsContent>

          <TabsContent value="aprobado_final" className="m-0 outline-none space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                Orden de visualización (Aprobado Final):
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={manualSortKey === "aprobadoFinalAt" ? "default" : "outline"}
                  onClick={() => handleSort("aprobadoFinalAt")}
                  className="h-9 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider gap-1.5"
                >
                  <span>Orden de Aprobación ({manualSortKey === "aprobadoFinalAt" ? (manualSortDir === "asc" ? "1° → Últ." : "Últ. → 1°") : "Cuaderno"})</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={manualSortKey === "loteNumero" ? "default" : "outline"}
                  onClick={() => handleSort("loteNumero")}
                  className="h-9 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider gap-1.5"
                >
                  <span>Por Lote {manualSortKey === "loteNumero" ? (manualSortDir === "asc" ? "↑" : "↓") : ""}</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={manualSortKey === "createdAt" ? "default" : "outline"}
                  onClick={() => handleSort("createdAt")}
                  className="h-9 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider gap-1.5"
                >
                  <span>Por Fecha {manualSortKey === "createdAt" ? (manualSortDir === "asc" ? "↑" : "↓") : ""}</span>
                </Button>
              </div>
            </div>
            {loading ? (
              <div className="h-64 flex flex-col items-center justify-center space-y-4">
                <Loader2 className="h-12 w-12 animate-spin text-primary/20" />
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Recuperando aprobados finales...</p>
              </div>
            ) : (
              <HandicraftsReviewTable 
                works={filteredManualWorks} 
                onReview={handleReviewManualWork} 
                onUpdate={handleUpdateManualWork}
                onDelete={handleDeleteManualWork}
                isHistory={true} 
                sortKey={manualSortKey} 
                sortDir={manualSortDir} 
                onSort={handleSort} 
              />
            )}
          </TabsContent>

          <TabsContent value="rechazado" className="m-0 outline-none">
            {loading ? (
              <div className="h-64 flex flex-col items-center justify-center space-y-4">
                <Loader2 className="h-12 w-12 animate-spin text-primary/20" />
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Cargando descartados...</p>
              </div>
            ) : (
              <HandicraftsReviewTable 
                works={filteredManualWorks} 
                onReview={handleReviewManualWork} 
                onUpdate={handleUpdateManualWork}
                onDelete={handleDeleteManualWork}
                isHistory={true} 
                sortKey={manualSortKey} 
                sortDir={manualSortDir} 
                onSort={handleSort} 
              />
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
