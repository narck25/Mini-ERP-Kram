'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';
import DashboardLayout from '@/components/DashboardLayout';
import RouteMapPicker from '@/components/RouteMapPicker';
import { routeRequestApi } from '@/lib/api';
import { toast } from 'react-hot-toast';

function emptyStop() {
  return { fecha: '', origen: '', destino: '', motivo: '', kmEstimados: '' };
}

export default function NuevaSolicitudTrasladoPage() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    periodoInicio: '',
    periodoFin: '',
    tipoTraslado: 'LOCAL',
    marcaModeloVehiculo: '',
    placas: '',
    odometroInicial: '',
    estadoDestino: '',
    casetasEstimadas: '',
    viaticosSolicitados: '',
    combustibleForaneo: '',
  });
  const [stops, setStops] = useState([emptyStop()]);
  const [mapPickerIndex, setMapPickerIndex] = useState(null);

  const updateStop = (index, field, value) => {
    setStops((prev) => prev.map((s, i) => (i === index ? { ...s, [field]: value } : s)));
  };

  const addStop = () => setStops((prev) => [...prev, emptyStop()]);
  const removeStop = (index) => setStops((prev) => prev.length > 1 ? prev.filter((_, i) => i !== index) : prev);

  const handleMapConfirm = ({ origen, destino, km }) => {
    setStops((prev) => prev.map((s, i) => (i === mapPickerIndex ? { ...s, origen, destino, kmEstimados: km } : s)));
    setMapPickerIndex(null);
  };

  const totalKmEstimados = stops.reduce((acc, s) => acc + (parseFloat(s.kmEstimados) || 0), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.periodoInicio || !form.periodoFin) {
      toast.error('Indica el periodo (semana) de la solicitud');
      return;
    }
    if (form.periodoFin < form.periodoInicio) {
      toast.error('El fin del periodo no puede ser anterior al inicio');
      return;
    }
    const stopsValidos = stops.filter((s) => s.fecha || s.origen || s.destino || s.motivo || s.kmEstimados);
    if (stopsValidos.length === 0) {
      toast.error('Agrega al menos una ruta (día, origen, destino, motivo y km estimados)');
      return;
    }
    for (const s of stopsValidos) {
      if (!s.fecha || !s.origen.trim() || !s.destino.trim() || !s.motivo.trim() || s.kmEstimados === '') {
        toast.error('Cada ruta necesita fecha, origen, destino, motivo y km estimados');
        return;
      }
    }

    try {
      setSubmitting(true);
      await routeRequestApi.create({
        ...form,
        odometroInicial: form.odometroInicial || null,
        casetasEstimadas: form.tipoTraslado === 'FORANEO' ? (form.casetasEstimadas || null) : null,
        viaticosSolicitados: form.tipoTraslado === 'FORANEO' ? (form.viaticosSolicitados || null) : null,
        combustibleForaneo: form.tipoTraslado === 'FORANEO' ? (form.combustibleForaneo || null) : null,
        estadoDestino: form.tipoTraslado === 'FORANEO' ? form.estadoDestino : null,
        stops: stopsValidos,
      });
      toast.success('Solicitud de traslado enviada');
      router.push('/traslados/mis-solicitudes');
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al enviar la solicitud');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ProtectedRoute requiredModule="RUTAS_COMBUSTIBLE" redirectTo="/dashboard/mi-espacio">
      <DashboardLayout>
        <div className="p-6 max-w-5xl mx-auto">
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-gray-900">Solicitud y Control de Rutas, Kilometraje y Traslados</h1>
            <p className="text-gray-600">Programa tus visitas de la semana para justificar la asignación de combustible o viáticos</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* 1. Periodo y vehículo */}
            <div className="bg-white rounded-lg shadow-md p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">1. Periodo y vehículo personal</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Del (periodo)</label>
                  <input type="date" value={form.periodoInicio} onChange={(e) => setForm({ ...form, periodoInicio: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Al (periodo)</label>
                  <input type="date" value={form.periodoFin} min={form.periodoInicio} onChange={(e) => setForm({ ...form, periodoFin: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de traslado</label>
                  <select value={form.tipoTraslado} onChange={(e) => setForm({ ...form, tipoTraslado: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md">
                    <option value="LOCAL">Programación Semanal Local</option>
                    <option value="FORANEO">Viaje Foráneo</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Marca y modelo del vehículo</label>
                  <input type="text" value={form.marcaModeloVehiculo} onChange={(e) => setForm({ ...form, marcaModeloVehiculo: e.target.value })} placeholder="Ej. Nissan Versa 2022" className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Placas</label>
                  <input type="text" value={form.placas} onChange={(e) => setForm({ ...form, placas: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Odómetro inicial (km)</label>
                  <input type="number" min="0" value={form.odometroInicial} onChange={(e) => setForm({ ...form, odometroInicial: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                </div>
              </div>
            </div>

            {/* 2. Rutas */}
            <div className="bg-white rounded-lg shadow-md p-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-lg font-semibold text-gray-900">2. Programación de actividades, rutas y kilometraje</h2>
                <button type="button" onClick={addStop} className="px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-300 hover:bg-blue-100 rounded-md text-sm font-medium">
                  + Agregar ruta
                </button>
              </div>
              <div className="space-y-3">
                {stops.map((s, i) => (
                  <div key={i} className="grid grid-cols-1 md:grid-cols-6 gap-2 items-start border-b border-gray-100 pb-3">
                    <input type="date" value={s.fecha} onChange={(e) => updateStop(i, 'fecha', e.target.value)} className="px-2 py-2 border border-gray-300 rounded-md text-sm" />
                    <input type="text" value={s.origen} onChange={(e) => updateStop(i, 'origen', e.target.value)} placeholder="Origen" className="px-2 py-2 border border-gray-300 rounded-md text-sm" />
                    <input type="text" value={s.destino} onChange={(e) => updateStop(i, 'destino', e.target.value)} placeholder="Destino (cliente/lugar)" className="px-2 py-2 border border-gray-300 rounded-md text-sm" />
                    <input type="text" value={s.motivo} onChange={(e) => updateStop(i, 'motivo', e.target.value)} placeholder="Motivo / actividad" className="px-2 py-2 border border-gray-300 rounded-md text-sm md:col-span-2" />
                    <div className="flex gap-1">
                      <input type="number" min="0" value={s.kmEstimados} onChange={(e) => updateStop(i, 'kmEstimados', e.target.value)} placeholder="Km est." className="px-2 py-2 border border-gray-300 rounded-md text-sm w-full" />
                      <button type="button" onClick={() => setMapPickerIndex(i)} className="text-blue-600 hover:text-blue-800 px-1 text-sm whitespace-nowrap" title="Marcar en el mapa">📍</button>
                      <button type="button" onClick={() => removeStop(i)} className="text-red-500 hover:text-red-700 px-1" title="Quitar fila">✕</button>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-right text-sm font-semibold text-gray-700 mt-3">Total km estimados: {totalKmEstimados}</p>
            </div>

            {/* 3. Requerimientos (solo si es foráneo; el local lo asigna Finanzas al autorizar) */}
            {form.tipoTraslado === 'FORANEO' && (
              <div className="bg-white rounded-lg shadow-md p-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">3. Requerimientos del viaje foráneo</h2>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Estado / Ciudad destino</label>
                    <input type="text" value={form.estadoDestino} onChange={(e) => setForm({ ...form, estadoDestino: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Casetas estimadas (MXN)</label>
                    <input type="number" min="0" value={form.casetasEstimadas} onChange={(e) => setForm({ ...form, casetasEstimadas: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Viáticos solicitados (MXN)</label>
                    <input type="number" min="0" value={form.viaticosSolicitados} onChange={(e) => setForm({ ...form, viaticosSolicitados: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Combustible foráneo (MXN)</label>
                    <input type="number" min="0" value={form.combustibleForaneo} onChange={(e) => setForm({ ...form, combustibleForaneo: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                  </div>
                </div>
                <p className="text-xs text-gray-500 mt-3">Sujeto a comprobación con facturas CFDI SAT al momento del cierre.</p>
              </div>
            )}
            {form.tipoTraslado === 'LOCAL' && (
              <p className="text-sm text-gray-500 px-1">El combustible local (litros y monto autorizado) lo asigna Finanzas al autorizar tu solicitud — no necesitas capturarlo aquí.</p>
            )}

            <div className="flex justify-end">
              <button type="submit" disabled={submitting} className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-medium disabled:opacity-50">
                {submitting ? 'Enviando...' : 'Enviar solicitud'}
              </button>
            </div>
          </form>

          {mapPickerIndex !== null && (
            <RouteMapPicker
              initialOrigen={stops[mapPickerIndex].origen}
              initialDestino={stops[mapPickerIndex].destino}
              onConfirm={handleMapConfirm}
              onClose={() => setMapPickerIndex(null)}
            />
          )}
        </div>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
