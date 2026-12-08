'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useAuthorization } from '@/hooks/useAuthorization';
import { routeRequestApi } from '@/lib/api';
import { toast } from 'react-hot-toast';
import Link from 'next/link';

function formatDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.substring(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function nombreEmpleado(emp) {
  if (!emp) return '—';
  return [emp.nombres || emp.nombre, emp.apellidoPaterno].filter(Boolean).join(' ');
}

// Widget embebido en "Mis Traslados" — igual patrón que VacationTeamApprovals:
// un jefe directo ve aquí las solicitudes de su equipo pendientes de
// autorizar, sin necesitar una pantalla aparte.
export default function RouteTeamApprovals() {
  const { user } = useAuth();
  const { hasModule } = useAuthorization();
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchPending = async () => {
    try {
      setLoading(true);
      const res = await routeRequestApi.getPendingForJefe();
      setPending(res.data?.data || []);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (hasModule('RUTAS_COMBUSTIBLE')) {
      fetchPending();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleAuthorize = async (id, aprobado) => {
    try {
      await routeRequestApi.authorizeOperacion(id, { aprobado });
      toast.success(aprobado ? 'Solicitud autorizada' : 'Solicitud rechazada');
      fetchPending();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Error al actualizar la solicitud');
    }
  };

  if (!loading && pending.length === 0) return null;

  return (
    <div className="bg-white rounded-lg shadow-md overflow-hidden mt-8">
      <div className="px-6 py-4 border-b border-gray-200">
        <h2 className="text-lg font-semibold text-gray-900">Traslados de mi equipo pendientes de autorizar</h2>
      </div>
      {loading ? (
        <div className="px-6 py-8 text-center text-gray-500">Cargando...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Empleado</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Periodo</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Tipo</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Km Estimados</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Acciones</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {pending.map((r) => (
                <tr key={r.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 text-sm text-gray-900">{nombreEmpleado(r.solicitante)}</td>
                  <td className="px-6 py-4 text-sm text-gray-900">{formatDate(r.periodoInicio)} – {formatDate(r.periodoFin)}</td>
                  <td className="px-6 py-4 text-sm text-gray-900">{r.tipoTraslado === 'LOCAL' ? 'Local' : 'Foráneo'}</td>
                  <td className="px-6 py-4 text-sm text-gray-900">{r.kmEstimadosTotal} km</td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex gap-2 justify-end">
                      <Link href={`/dashboard/traslados/${r.id}`} className="px-3 py-1 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-md text-sm font-medium">
                        Ver detalle
                      </Link>
                      <button onClick={() => handleAuthorize(r.id, true)} className="px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded-md text-sm font-medium">
                        Autorizar
                      </button>
                      <button onClick={() => handleAuthorize(r.id, false)} className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded-md text-sm font-medium">
                        Rechazar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
