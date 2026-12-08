'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import ProtectedRoute from '@/components/ProtectedRoute';
import DashboardLayout from '@/components/DashboardLayout';
import { routeRequestApi } from '@/lib/api';
import { toast } from 'react-hot-toast';
import {
  ESTATUS_BADGES, ESTATUS_TEXT, TIPO_TRASLADO_TEXT, EVIDENCIA_TIPOS,
  formatDate, formatCurrency, nombreEmpleado, litrosSugeridosDe, RENDIMIENTO_KM_POR_LITRO
} from '@/utils/routeRequestHelpers';

export default function DetalleTrasladoAdminPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [comentario, setComentario] = useState('');
  const [recursos, setRecursos] = useState({ litrosAsignados: '', montoAutorizado: '', casetasEstimadas: '', viaticosSolicitados: '', combustibleForaneo: '' });

  const fetchRequest = useCallback(async () => {
    try {
      setLoading(true);
      const res = await routeRequestApi.getById(id);
      const data = res.data?.data || null;
      setRequest(data);
      if (data) {
        // Si Finanzas aún no asignó litros en una ruta LOCAL pendiente de
        // autorizar, se precarga la sugerencia (km estimados / rendimiento
        // de referencia) para que no tenga que calcularla a mano — sigue
        // siendo editable antes de autorizar.
        const sugerirLitros = data.tipoTraslado === 'LOCAL'
          && data.estatus === 'AUTORIZADO_OPERACION'
          && data.litrosAsignados == null;
        setRecursos({
          litrosAsignados: sugerirLitros ? litrosSugeridosDe(data.kmEstimadosTotal) : (data.litrosAsignados ?? ''),
          montoAutorizado: data.montoAutorizado ?? '',
          casetasEstimadas: data.casetasEstimadas ?? '',
          viaticosSolicitados: data.viaticosSolicitados ?? '',
          combustibleForaneo: data.combustibleForaneo ?? ''
        });
      }
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al cargar la solicitud');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchRequest(); }, [fetchRequest]);

  const handleAuthorizeOperacion = async (aprobado) => {
    try {
      setSubmitting(true);
      await routeRequestApi.authorizeOperacion(id, { aprobado, comentario: comentario || undefined });
      toast.success(aprobado ? 'Solicitud autorizada' : 'Solicitud rechazada');
      setComentario('');
      fetchRequest();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al autorizar');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAuthorizeFinanzas = async (aprobado) => {
    try {
      setSubmitting(true);
      await routeRequestApi.authorizeFinanzas(id, {
        aprobado,
        comentario: comentario || undefined,
        litrosAsignados: recursos.litrosAsignados || undefined,
        montoAutorizado: recursos.montoAutorizado || undefined,
        casetasEstimadas: recursos.casetasEstimadas || undefined,
        viaticosSolicitados: recursos.viaticosSolicitados || undefined,
        combustibleForaneo: recursos.combustibleForaneo || undefined
      });
      toast.success(aprobado ? 'Recursos autorizados' : 'Solicitud rechazada');
      setComentario('');
      fetchRequest();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al autorizar recursos');
    } finally {
      setSubmitting(false);
    }
  };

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

  const handleDelete = async () => {
    if (!window.confirm('¿Eliminar esta solicitud de traslado permanentemente? Esta acción no se puede deshacer.')) return;
    try {
      await routeRequestApi.remove(id);
      toast.success('Solicitud eliminada');
      router.push('/dashboard/traslados');
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al eliminar');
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

  return (
    <ProtectedRoute requiredModule="RUTAS_COMBUSTIBLE" redirectTo="/dashboard/mi-espacio">
      <DashboardLayout>
        <div className="p-6 max-w-5xl mx-auto">
          <div className="mb-6 flex justify-between items-start">
            <div>
              <button onClick={() => router.push('/dashboard/traslados')} className="text-sm text-blue-600 hover:underline mb-2">← Volver a Rutas y Combustible</button>
              <h1 className="text-2xl font-bold text-gray-900">Solicitud #{request.folio} — {nombreEmpleado(request.solicitante)}</h1>
            </div>
            <span className={`px-3 py-1 rounded-full text-sm font-medium ${ESTATUS_BADGES[request.estatus] || 'bg-gray-100 text-gray-800'}`}>
              {ESTATUS_TEXT[request.estatus] || request.estatus}
            </span>
          </div>

          <div className="bg-white rounded-lg shadow-md p-6 mb-6 grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div><p className="text-gray-500">Periodo</p><p className="font-medium">{formatDate(request.periodoInicio)} – {formatDate(request.periodoFin)}</p></div>
            <div><p className="text-gray-500">Tipo de traslado</p><p className="font-medium">{TIPO_TRASLADO_TEXT[request.tipoTraslado]}</p></div>
            <div><p className="text-gray-500">Vehículo</p><p className="font-medium">{request.marcaModeloVehiculo || '—'} {request.placas ? `(${request.placas})` : ''}</p></div>
            <div><p className="text-gray-500">Odómetro inicial / final</p><p className="font-medium">{request.odometroInicial ?? '—'} / {request.odometroFinal ?? '—'} km</p></div>
            <div><p className="text-gray-500">Departamento</p><p className="font-medium">{request.solicitante?.departamento?.nombre || '—'}</p></div>
            <div><p className="text-gray-500">Puesto</p><p className="font-medium">{request.solicitante?.puesto?.nombre || '—'}</p></div>
          </div>

          {request.odometroDelta != null && (
            <div className={`rounded-lg p-4 mb-6 text-sm ${Math.abs(request.desviacionOdometro) > 5 ? 'bg-yellow-50 border border-yellow-200 text-yellow-800' : 'bg-gray-50 border border-gray-200 text-gray-600'}`}>
              <span className="font-semibold">Verificación contra odómetro:</span> el vehículo recorrió {request.odometroDelta} km según el odómetro, contra {request.kmRealesTotal} km reportados por ruta — diferencia de {request.desviacionOdometro} km.
              {Math.abs(request.desviacionOdometro) > 5 && ' Esta diferencia es significativa; revisa la justificación antes de dar por válido el cierre.'}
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
                      <td className="px-4 py-2 text-sm">{s.kmReales ?? '—'}</td>
                    </tr>
                  ))}
                  <tr className="bg-gray-50 font-semibold">
                    <td colSpan={4} className="px-4 py-2 text-sm text-right">TOTAL</td>
                    <td className="px-4 py-2 text-sm">{request.kmEstimadosTotal} km</td>
                    <td className="px-4 py-2 text-sm">{request.kmRealesTotal} km</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {request.desviacionJustificacion && (
              <div className="px-6 py-4 border-t border-gray-200 text-sm">
                <p className="text-gray-500">Justificación de desviación</p>
                <p className="font-medium">{request.desviacionJustificacion}</p>
              </div>
            )}
          </div>

          {request.tipoTraslado === 'FORANEO' && (
            <div className="bg-white rounded-lg shadow-md p-6 mb-6 grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
              <div><p className="text-gray-500">Estado/Ciudad destino</p><p className="font-medium">{request.estadoDestino || '—'}</p></div>
              <div><p className="text-gray-500">Casetas</p><p className="font-medium">{formatCurrency(request.casetasEstimadas)}</p></div>
              <div><p className="text-gray-500">Viáticos</p><p className="font-medium">{formatCurrency(request.viaticosSolicitados)}</p></div>
              <div><p className="text-gray-500">Combustible foráneo</p><p className="font-medium">{formatCurrency(request.combustibleForaneo)}</p></div>
            </div>
          )}

          {request.tipoTraslado === 'LOCAL' && ['AUTORIZADO_FINANZAS', 'CERRADO'].includes(request.estatus) && (
            <div className="bg-white rounded-lg shadow-md p-6 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Recursos autorizados por Finanzas</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div><p className="text-gray-500">Litros asignados</p><p className="font-medium">{request.litrosAsignados ?? '—'} L</p></div>
                <div><p className="text-gray-500">Monto autorizado</p><p className="font-medium">{formatCurrency(request.montoAutorizado)}</p></div>
              </div>
            </div>
          )}

          {request.evidencias?.length > 0 && (
            <div className="bg-white rounded-lg shadow-md p-6 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-2">Evidencia adjunta</h2>
              <ul className="text-sm text-gray-700 space-y-1">
                {request.evidencias.map((ev) => (
                  <li key={ev.id}>📎 {EVIDENCIA_TIPOS.find((t) => t.value === ev.tipo)?.label || ev.tipo}: {ev.nombreArchivo}</li>
                ))}
              </ul>
            </div>
          )}

          {request.estatus === 'PENDIENTE' && (
            <div className="bg-white rounded-lg shadow-md p-6 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Autorizar operación (jefe inmediato)</h2>
              <p className="text-sm text-gray-500 mb-3">Valida que las rutas y el motivo del traslado correspondan a actividades laborales reales.</p>
              <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Comentario (opcional)" rows={2} className="w-full px-3 py-2 border border-gray-300 rounded-md mb-3" />
              <div className="flex gap-2 justify-end">
                <button onClick={() => handleAuthorizeOperacion(false)} disabled={submitting} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-md font-medium disabled:opacity-50">Rechazar</button>
                <button onClick={() => handleAuthorizeOperacion(true)} disabled={submitting} className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-md font-medium disabled:opacity-50">Autorizar</button>
              </div>
            </div>
          )}

          {request.estatus === 'AUTORIZADO_OPERACION' && (
            <div className="bg-white rounded-lg shadow-md p-6 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Autorizar recursos (Finanzas)</h2>
              {request.tipoTraslado === 'LOCAL' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Litros asignados</label>
                    <input
                      type="number" min="0" step="1"
                      value={recursos.litrosAsignados}
                      onChange={(e) => setRecursos({ ...recursos, litrosAsignados: e.target.value })}
                      onBlur={(e) => {
                        const valor = parseFloat(e.target.value);
                        if (!isNaN(valor) && !Number.isInteger(valor)) {
                          setRecursos((prev) => ({ ...prev, litrosAsignados: Math.ceil(valor) }));
                        }
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Sugerido: {litrosSugeridosDe(request.kmEstimadosTotal)} L ({request.kmEstimadosTotal} km ÷ {RENDIMIENTO_KM_POR_LITRO} km/L de referencia). Puede ajustarlo.
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Monto autorizado (MXN)</label>
                    <input type="number" min="0" value={recursos.montoAutorizado} onChange={(e) => setRecursos({ ...recursos, montoAutorizado: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Casetas (MXN)</label>
                    <input type="number" min="0" value={recursos.casetasEstimadas} onChange={(e) => setRecursos({ ...recursos, casetasEstimadas: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Viáticos (MXN)</label>
                    <input type="number" min="0" value={recursos.viaticosSolicitados} onChange={(e) => setRecursos({ ...recursos, viaticosSolicitados: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Combustible foráneo (MXN)</label>
                    <input type="number" min="0" value={recursos.combustibleForaneo} onChange={(e) => setRecursos({ ...recursos, combustibleForaneo: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                  </div>
                </div>
              )}
              <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Comentario (opcional)" rows={2} className="w-full px-3 py-2 border border-gray-300 rounded-md mb-3" />
              <div className="flex gap-2 justify-end">
                <button onClick={() => handleAuthorizeFinanzas(false)} disabled={submitting} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-md font-medium disabled:opacity-50">Rechazar</button>
                <button onClick={() => handleAuthorizeFinanzas(true)} disabled={submitting} className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-md font-medium disabled:opacity-50">Autorizar recursos</button>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3">
            {!['CERRADO', 'CANCELADO'].includes(request.estatus) && (
              <button onClick={handleCancel} className="px-4 py-2 border border-yellow-300 text-yellow-700 hover:bg-yellow-50 rounded-md font-medium">Cancelar solicitud</button>
            )}
            {user?.role === 'ADMIN' && (
              <button onClick={handleDelete} className="px-4 py-2 border border-red-300 text-red-700 hover:bg-red-50 rounded-md font-medium">Eliminar</button>
            )}
          </div>
        </div>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
