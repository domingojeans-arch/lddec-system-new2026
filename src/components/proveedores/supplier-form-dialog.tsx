"use client";

import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Supplier, PURCHASE_CATEGORIES, CREDIT_DAYS_OPTIONS } from "@/types/proveedores";
import { db } from "@/lib/firebase";
import { collection, addDoc, updateDoc, doc, serverTimestamp } from "firebase/firestore";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Store, Building2, Phone, Mail, MapPin, CalendarClock, Trash2, DollarSign, AlertCircle, BadgeAlert } from "lucide-react";

interface SupplierFormDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
  supplierToEdit?: Supplier | null;
  onSupplierCreated?: (newSupplier: Supplier) => void;
  onDeleteSupplier?: (supplier: Supplier) => void;
}

export function SupplierFormDialog({
  isOpen,
  onClose,
  onSaved,
  supplierToEdit,
  onSupplierCreated,
  onDeleteSupplier,
}: SupplierFormDialogProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  const [nombre, setNombre] = useState("");
  const [ruc, setRuc] = useState("");
  const [telefono, setTelefono] = useState("");
  const [contacto, setContacto] = useState("");
  const [correo, setCorreo] = useState("");
  const [direccion, setDireccion] = useState("");
  const [categoriaPrincipal, setCategoriaPrincipal] = useState<string>("QUIMICOS");
  const [diasCreditoHabitual, setDiasCreditoHabitual] = useState<number>(30);
  const [notas, setNotas] = useState("");
  const [saldoInicial, setSaldoInicial] = useState<string>("");
  const [fechaSaldoInicial, setFechaSaldoInicial] = useState<string>("");
  const [notasSaldoInicial, setNotasSaldoInicial] = useState<string>("");

  useEffect(() => {
    if (supplierToEdit) {
      setNombre(supplierToEdit.nombre || "");
      setRuc(supplierToEdit.ruc || "");
      setTelefono(supplierToEdit.telefono || "");
      setContacto(supplierToEdit.contacto || "");
      setCorreo(supplierToEdit.correo || "");
      setDireccion(supplierToEdit.direccion || "");
      setCategoriaPrincipal(supplierToEdit.categoriaPrincipal || "QUIMICOS");
      setDiasCreditoHabitual(supplierToEdit.diasCreditoHabitual || 30);
      setNotas(supplierToEdit.notas || "");
      setSaldoInicial(supplierToEdit.saldoInicial !== undefined ? String(supplierToEdit.saldoInicial) : "");
      setFechaSaldoInicial(supplierToEdit.fechaSaldoInicial || "");
      setNotasSaldoInicial(supplierToEdit.notasSaldoInicial || "");
    } else {
      setNombre("");
      setRuc("");
      setTelefono("");
      setContacto("");
      setCorreo("");
      setDireccion("");
      setCategoriaPrincipal("QUIMICOS");
      setDiasCreditoHabitual(30);
      setNotas("");
      setSaldoInicial("");
      setFechaSaldoInicial("");
      setNotasSaldoInicial("");
    }
  }, [supplierToEdit, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) {
      toast({ variant: "destructive", title: "El nombre o razón social es obligatorio" });
      return;
    }

    setLoading(true);
    try {
      const payload: Partial<Supplier> = {
        nombre: nombre.trim().toUpperCase(),
        ruc: ruc.trim(),
        telefono: telefono.trim(),
        contacto: contacto.trim(),
        correo: correo.trim().toLowerCase(),
        direccion: direccion.trim(),
        categoriaPrincipal,
        diasCreditoHabitual: Number(diasCreditoHabitual) || 30,
        notas: notas.trim(),
        saldoInicial: parseFloat(saldoInicial) || 0,
        fechaSaldoInicial: fechaSaldoInicial.trim() || undefined,
        notasSaldoInicial: notasSaldoInicial.trim() || undefined,
        updatedAt: serverTimestamp(),
      };

      if (supplierToEdit) {
        // Evitar escritura innecesaria en Firestore si ningún campo cambió
        const unchanged =
          (supplierToEdit.nombre || "") === payload.nombre &&
          (supplierToEdit.ruc || "") === payload.ruc &&
          (supplierToEdit.telefono || "") === payload.telefono &&
          (supplierToEdit.contacto || "") === payload.contacto &&
          (supplierToEdit.correo || "") === payload.correo &&
          (supplierToEdit.direccion || "") === payload.direccion &&
          supplierToEdit.categoriaPrincipal === payload.categoriaPrincipal &&
          Number(supplierToEdit.diasCreditoHabitual || 30) === payload.diasCreditoHabitual &&
          (supplierToEdit.notas || "") === payload.notas &&
          Number(supplierToEdit.saldoInicial || 0) === payload.saldoInicial &&
          (supplierToEdit.fechaSaldoInicial || undefined) === payload.fechaSaldoInicial &&
          (supplierToEdit.notasSaldoInicial || undefined) === payload.notasSaldoInicial;

        if (unchanged) {
          onClose();
          return;
        }

        await updateDoc(doc(db, "suppliers", supplierToEdit.id), payload);
        toast({
          title: "Proveedor actualizado ✅",
          description: `Los datos de ${nombre} se actualizaron correctamente.`,
          className: "bg-emerald-600 text-white font-bold",
        });
        onSaved?.();
      } else {
        payload.createdAt = serverTimestamp();
        const docRef = await addDoc(collection(db, "suppliers"), payload);
        toast({
          title: "Proveedor registrado ✅",
          description: `Se registró ${nombre} exitosamente.`,
          className: "bg-emerald-600 text-white font-bold",
        });
        if (onSupplierCreated) {
          onSupplierCreated({ id: docRef.id, ...payload } as Supplier);
        }
        onSaved?.();
      }

      onClose();
    } catch (err: any) {
      console.error("Error guardando proveedor:", err);
      toast({
        variant: "destructive",
        title: "Error al guardar proveedor",
        description: err.message || "Ocurrió un error inesperado.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl">
        <DialogHeader>
          <DialogTitle className="text-xl font-black uppercase flex items-center gap-2">
            <Store className="h-5 w-5 text-primary" />
            {supplierToEdit ? "Editar Proveedor" : "Nuevo Proveedor"}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-black uppercase text-muted-foreground">
                Razón Social / Nombre Comercial *
              </Label>
              <div className="relative">
                <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9 erp-input font-bold"
                  placeholder="Ej: QUÍMICOS DEL PACÍFICO S.A."
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-black uppercase text-muted-foreground">RUC o Cédula</Label>
              <Input
                className="erp-input font-bold"
                placeholder="Ej: 1792345678001"
                value={ruc}
                onChange={(e) => setRuc(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-black uppercase text-muted-foreground">Teléfono / Celular</Label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9 erp-input font-bold"
                  placeholder="Ej: 0991234567"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-black uppercase text-muted-foreground">Contacto / Vendedor</Label>
              <Input
                className="erp-input"
                placeholder="Ej: Ing. Carlos Pérez"
                value={contacto}
                onChange={(e) => setContacto(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-black uppercase text-muted-foreground">Correo Electrónico</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="email"
                  className="pl-9 erp-input"
                  placeholder="contacto@proveedor.com"
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-black uppercase text-muted-foreground">Dirección / Ubicación</Label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9 erp-input"
                  placeholder="Ej: Av. Galo Plaza Lasso y Sabanilla, Quito"
                  value={direccion}
                  onChange={(e) => setDireccion(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-black uppercase text-muted-foreground">Categoría Principal</Label>
              <Select value={categoriaPrincipal} onValueChange={setCategoriaPrincipal}>
                <SelectTrigger className="erp-input font-bold">
                  <SelectValue placeholder="Seleccionar" />
                </SelectTrigger>
                <SelectContent className="rounded-2xl">
                  {PURCHASE_CATEGORIES.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-black uppercase text-muted-foreground flex items-center gap-1.5">
                <CalendarClock className="h-3.5 w-3.5 text-primary" /> Plazo Crédito Habitual
              </Label>
              <Select
                value={diasCreditoHabitual.toString()}
                onValueChange={(val) => setDiasCreditoHabitual(Number(val))}
              >
                <SelectTrigger className="erp-input font-bold">
                  <SelectValue placeholder="Días de crédito" />
                </SelectTrigger>
                <SelectContent className="rounded-2xl">
                  {CREDIT_DAYS_OPTIONS.map((days) => (
                    <SelectItem key={days} value={days.toString()}>
                      {days} días de crédito
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* SECCIÓN: SALDO ANTERIOR ARRASTRADO */}
            <div className="sm:col-span-2 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-3">
              <div className="flex items-center gap-2">
                <BadgeAlert className="h-4 w-4 text-amber-600" />
                <span className="text-xs font-black uppercase text-amber-700 dark:text-amber-300">
                  Saldo Anterior Arrastrado (Deuda que se debía antes de este mes)
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground font-medium">
                Ingresa aquí el saldo que venías arrastrando con este proveedor antes de habilitar esta pestaña. Se sumará automáticamente a las facturas para reflejar la deuda total real.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground">Saldo Anterior ($)</Label>
                  <Input 
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={saldoInicial}
                    onChange={(e) => setSaldoInicial(e.target.value)}
                    className="h-10 text-base font-black text-amber-600 erp-input"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground">Fecha de Corte</Label>
                  <Input 
                    type="date"
                    value={fechaSaldoInicial}
                    onChange={(e) => setFechaSaldoInicial(e.target.value)}
                    className="h-10 text-xs font-bold erp-input"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-muted-foreground">Detalle o Referencia del Saldo Arrastrado</Label>
                <Input 
                  placeholder="Ej: Saldo pendiente corte al 30 de septiembre 2026..."
                  value={notasSaldoInicial}
                  onChange={(e) => setNotasSaldoInicial(e.target.value)}
                  className="h-10 text-xs font-bold erp-input"
                />
              </div>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-black uppercase text-muted-foreground">Notas u Observaciones</Label>
              <Textarea
                className="erp-input rounded-2xl min-h-[70px]"
                placeholder="Datos bancarios, número de cuenta para transferencias, etc."
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter className="pt-3 gap-2 flex flex-col sm:flex-row items-center justify-between">
            {supplierToEdit && onDeleteSupplier ? (
              <Button
                type="button"
                variant="destructive"
                onClick={() => onDeleteSupplier(supplierToEdit)}
                disabled={loading}
                className="w-full sm:w-auto rounded-xl font-black text-xs uppercase gap-1.5 bg-red-600 hover:bg-red-700 mr-auto"
              >
                <Trash2 className="h-4 w-4" /> Eliminar Proveedor
              </Button>
            ) : <div />}
            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <Button type="button" variant="outline" onClick={onClose} disabled={loading} className="rounded-xl">
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={loading}
                className="bg-primary hover:bg-primary/90 text-white font-black uppercase text-xs rounded-xl px-6"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                {supplierToEdit ? "Guardar Cambios" : "Crear Proveedor"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
