'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';
import DashboardLayout from '@/components/DashboardLayout';
import { routeRequestApi } from '@/lib/api';
import { toast } from 'react-hot-toast';
import {
  ESTATUS_BADGES, ESTATUS_TEXT, TIPO_TRASLADO_TEXT, EVIDENCIA_TIPOS,
  formatDate, formatCurrency
} from '@/utils/routeRequestHelpers';

export default function DetalleMiTrasladoPage() {
  const { id } = useParams();
  const router = useRouter();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [kmReales, setKmReales] = useState({});
  const [odometroFinal, setOdometroFinal] = useState('');
  const [desviacionJustificacion, setDesviacionJustificacion] = useState('');
  const [evidenciaTipo, setEvidenciaTipo] = useState(EVIDENCIA_TIPOS[0].value);
  const [evidenciaArchivo, setEvidenciaArchivo] = useState(null);
  const [uploadingEvidencia, setUploadingEvidencia] = useState(false);

  const fetchRequest = useCallback(async () => {
    try {
      setLoading(true);
      const res = await routeRequestApi.getById(id);
      setRequest(res.data?.data || null);
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al cargar la solicitud');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchRequest(); }, [fetchRequest]);

  const handleCancel = async () => {
    if (!window.confirm('¿Cancelar esta solicitud de traslado?')) return;
    try {
      await routeRequestApi.cancel(id);
      toast.success('Solicitud cancelada');
      fetchRequest();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al cancelar');
    }
  };

  const handleCerrar = async (e) => {
    e.preventDefault();
    const stopsPayload = request.stops.map((s) => ({ id: s.id, kmReales: kmReales[s.id] }));
    if (stopsPayload.some((s) => s.kmReales === undefined || s.kmReales === '')) {
      toast.error('Captura los km reales de cada ruta');
      return;
    }
    try {
      setSubmitting(true);
      await routeRequestApi.cerrar(id, {
        odometroFinal: odometroFinal || null,
        desviacionJustificacion: desviacionJustificacion || null,
        stops: stopsPayload
      });
      toast.success('Ruta cerrada exitosamente');
      fetchRequest();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al cerrar la ruta');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadEvidencia = async (e) => {
    e.preventDefault();
    if (!evidenciaArchivo) { toast.error('Selecciona un archivo'); return; }
    try {
      setUploadingEvidencia(true);
      const formData = new FormData();
      formData.append('tipo', evidenciaTipo);
      formData.append('document', evidenciaArchivo);
      await routeRequestApi.uploadEvidencia(id, formData);
      toast.success('Evidencia subida');
      setEvidenciaArchivo(null);
      fetchRequest();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al subir evidencia');
    } finally {
      setUploadingEvidencia(false);
    }
  };

  if (loading) {
    return (
      <ProtectedRoute requiredModule="RUTAS_COMBUSTIBLE" redirectTo="/dashboard/mi-espacio">
        <DashboardLayout><div className="p-6 text-center text-gray-500">Cargando...</div></DashboardLayout>
      </ProtectedRoute>
    );
  }

  if (!request) {
    return (
      <ProtectedRoute requiredModule="RUTAS_COMBUSTIBLE" redirectTo="/dashboard/mi-espacio">
        <DashboardLayout><div className="p-6 text-center text-gray-500">Solicitud no encontrada.</div></DashboardLayout>
      </ProtectedRoute>
    );
  }

  const kmEstimadosTotal = request.kmEstimadosTotal;
  const kmRealesTotal = request.stops.reduce((acc, s) => {
    const v = kmReales[s.id] !== undefined ? parseFloat(kmReales[s.id]) || 0 : (s.kmReales || 0);
    return acc + v;
  }, 0);
  const odometroFinalNum = odometroFinal !== '' ? parseFloat(odometroFinal) : null;
  const odometroDelta = (request.odometroInicial != null && odometroFinalNum != null)
    ? odometroFinalNum - request.odometroInicial
    : null;
  const desviacionOdometro = odometroDelta != null ? odometroDelta - kmRealesTotal : null;

  return (
    <ProtectedRoute requiredModule="RUTAS_COMBUSTIBLE" redirectTo="/dashboard/mi-espacio">
      <DashboardLayout>
        <div className="p-6 max-w-5xl mx-auto">
          <div className="mb-6 flex justify-between items-start">
            <div>
              <button onClick={() => router.push('/traslados/mis-solicitudes')} className="text-sm text-blue-600 hover:underline mb-2">← Volver a mis traslados</button>
              <h1 className="text-2xl font-bold text-gray-900">Solicitud #{request.folio}</h1>
            </div>
            <span className={`px-3 py-1 rounded-full text-sm font-medium ${ESTATUS_BADGES[request.estatus] || 'bg-gray-100 text-gray-800'}`}>
              {ESTATUS_TEXT[request.estatus] || request.estatus}
            </span>
          </div>

          <div className="bg-white rounded-lg shadow-md p-6 mb-6 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div><p className="text-sm text-gray-500">Periodo</p><p className="font-medium">{formatDate(request.periodoInicio)} – {formatDate(request.periodoFin)}</p></div>
            <div><p className="text-sm text-gray-500">Tipo de traslado</p><p className="font-medium">{TIPO_TRASLADO_TEXT[request.tipoTraslado]}</p></div>
            <div><p className="text-sm text-gray-500">Vehículo</p><p className="font-medium">{request.marcaModeloVehiculo || '—'} {request.placas ? `(${request.placas})` : ''}</p></div>
            <div><p className="text-sm text-gray-500">Odómetro inicial</p><p className="font-medium">{request.odometroInicial ?? '—'} km</p></div>
            {request.estatus === 'CERRADO' && (
              <div><p className="text-sm text-gray-500">Odómetro final</p><p className="font-medium">{request.odometroFinal ?? '—'} km</p></div>
            )}
            {request.comentarioOperacion && (
              <div className="md:col-span-3"><p className="text-sm text-gray-500">Comentario del jefe</p><p className="font-medium">{request.comentarioOperacion}</p></div>
            )}
            {request.comentarioFinanzas && (
              <div className="md:col-span-3"><p className="text-sm text-gray-500">Comentario de Finanzas</p><p className="font-medium">{request.comentarioFinanzas}</p></div>
            )}
          </div>

          {['AUTORIZADO_FINANZAS', 'CERRADO'].includes(request.estatus) && (
            <div className="bg-white rounded-lg shadow-md p-6 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Recursos autorizados</h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
                {request.tipoTraslado === 'LOCAL' ? (
                  <>
                    <div><p className="text-gray-500">Litros asignados</p><p className="font-medium">{request.litrosAsignados ?? '—'} L</p></div>
                    <div><p className="text-gray-500">Monto autorizado</p><p className="font-medium">{formatCurrency(request.montoAutorizado)}</p></div>
                  </>
                ) : (
                  <>
                    <div><p className="text-gray-500">Estado/Ciudad destino</p><p className="font-medium">{request.estadoDestino || '—'}</p></div>
                    <div><p className="text-gray-500">Casetas</p><p className="font-medium">{formatCurrency(request.casetasEstimadas)}</p></div>
                    <div><p className="text-gray-500">Viáticos</p><p className="font-medium">{formatCurrency(request.viaticosSolicitados)}</p></div>
                    <div><p className="text-gray-500">Combustible foráneo</p><p className="font-medium">{formatCurrency(request.combustibleForaneo)}</p></div>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="bg-white rounded-lg shadow-md overflow-hidden mb-6">
            <div className="px-6 py-4 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900">Rutas programadas</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Fecha</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Origen</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Destino</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Motivo</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Km Est.</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Km Reales</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {request.stops.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-2 text-sm">{formatDate(s.fecha)}</td>
                      <td className="px-4 py-2 text-sm">{s.origen}</td>
                      <td className="px-4 py-2 text-sm">{s.destino}</td>
                      <td className="px-4 py-2 text-sm">{s.motivo}</td>
                      <td className="px-4 py-2 text-sm">{s.kmEstimados}</td>
                      <td className="px-4 py-2 text-sm">
                        {request.estatus === 'AUTORIZADO_FINANZAS' ? (
                          <input
                            type="number" min="0"
                            value={kmReales[s.id] ?? ''}
                            onChange={(e) => setKmReales((prev) => ({ ...prev, [s.id]: e.target.value }))}
                            className="w-24 px-2 py-1 border border-gray-300 rounded-md text-sm"
                          />
                        ) : (s.kmReales ?? '—')}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-gray-50 font-semibold">
                    <td colSpan={4} className="px-4 py-2 text-sm text-right">TOTAL</td>
                    <td className="px-4 py-2 text-sm">{kmEstimadosTotal} km</td>
                    <td className="px-4 py-2 text-sm">{kmRealesTotal} km</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {request.estatus === 'PENDIENTE' && (
            <div className="flex justify-end mb-6">
              <button onClick={handleCancel} className="px-4 py-2 border border-red-300 text-red-700 hover:bg-red-50 rounded-md font-medium">
                Cancelar solicitud
              </button>
            </div>
          )}

          {request.estatus === 'AUTORIZADO_FINANZAS' && (
            <form onSubmit={handleCerrar} className="bg-white rounded-lg shadow-md p-6 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Cierre de ruta</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Odómetro final (km)</label>
                  <input type="number" min="0" value={odometroFinal} onChange={(e) => setOdometroFinal(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Desviación (reales − estimados): {kmRealesTotal - kmEstimadosTotal} km
                  </label>
                </div>
              </div>
              {odometroDelta != null && (
                <div className={`mb-4 rounded-md px-3 py-2 text-sm ${Math.abs(desviacionOdometro) > 5 ? 'bg-yellow-50 text-yellow-800 border border-yellow-200' : 'bg-gray-50 text-gray-600'}`}>
                  Odómetro recorrido: <span className="font-semibold">{odometroDelta} km</span> vs. suma de km reales capturados: <span className="font-semibold">{kmRealesTotal} km</span>
                  {' '}→ diferencia: <span className="font-semibold">{desviacionOdometro} km</span>
                  {Math.abs(desviacionOdometro) > 5 && ' — revisa que los km reales por ruta correspondan a lo que marcó el odómetro, o justifícalo abajo.'}
                </div>
              )}
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-1">Justificación de desviaciones (si aplica)</label>
                <textarea value={desviacionJustificacion} onChange={(e) => setDesviacionJustificacion(e.target.value)} rows={2} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
              </div>
              <div className="flex justify-end">
                <button type="submit" disabled={submitting} className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-medium disabled:opacity-50">
                  {submitting ? 'Cerrando...' : 'Cerrar ruta'}
                </button>
              </div>
            </form>
          )}

          {['AUTORIZADO_FINANZAS', 'CERRADO'].includes(request.estatus) && (
            <div className="bg-white rounded-lg shadow-md p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Evidencia</h2>
              {request.evidencias?.length > 0 && (
                <ul className="mb-4 text-sm text-gray-700 space-y-1">
                  {request.evidencias.map((ev) => (
                    <li key={ev.id}>📎 {EVIDENCIA_TIPOS.find((t) => t.value === ev.tipo)?.label || ev.tipo}: {ev.nombreArchivo}</li>
                  ))}
                </ul>
              )}
              <form onSubmit={handleUploadEvidencia} className="flex flex-wrap gap-3 items-end">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de evidencia</label>
                  <select value={evidenciaTipo} onChange={(e) => setEvidenciaTipo(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-md text-sm">
                    {EVIDENCIA_TIPOS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Archivo</label>
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={(e) => setEvidenciaArchivo(e.target.files?.[0] || null)} className="text-sm" />
                </div>
                <button type="submit" disabled={uploadingEvidencia} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium disabled:opacity-50">
                  {uploadingEvidencia ? 'Subiendo...' : 'Subir'}
                </button>
              </form>
            </div>
          )}
        </div>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
