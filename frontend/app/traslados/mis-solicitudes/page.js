'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useAuthorization } from '@/hooks/useAuthorization';
import ProtectedRoute from '@/components/ProtectedRoute';
import DashboardLayout from '@/components/DashboardLayout';
import { routeRequestApi } from '@/lib/api';
import { toast } from 'react-hot-toast';
import Link from 'next/link';
import RouteTeamApprovals from '@/components/RouteTeamApprovals';
import { ESTATUS_BADGES, ESTATUS_TEXT, TIPO_TRASLADO_TEXT, formatDate } from '@/utils/routeRequestHelpers';

export default function MisTrasladosPage() {
  const { user } = useAuth();
  const { hasModule } = useAuthorization();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchRequests = async () => {
    try {
      setLoading(true);
      const res = await routeRequestApi.getMyRequests();
      setRequests(res.data?.data || []);
    } catch (error) {
      console.error(error);
      toast.error('Error al cargar tus solicitudes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (hasModule('RUTAS_COMBUSTIBLE')) {
      fetchRequests();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  return (
    <ProtectedRoute requiredModule="RUTAS_COMBUSTIBLE" redirectTo="/dashboard/mi-espacio">
      <DashboardLayout>
        <div className="p-6">
          <div className="mb-8 flex justify-between items-start">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Mis Traslados</h1>
              <p className="text-gray-600">Solicitudes de ruta, kilometraje y combustible/viáticos en campo</p>
            </div>
            <Link href="/traslados/nueva-solicitud" className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-medium">
              + Nueva solicitud
            </Link>
          </div>

          <div className="bg-white rounded-lg shadow-md overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900">Mis solicitudes</h2>
            </div>
            {loading ? (
              <div className="px-6 py-8 text-center text-gray-500">Cargando...</div>
            ) : requests.length === 0 ? (
              <div className="px-6 py-8 text-center text-gray-500">No tienes solicitudes de traslado.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Folio</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Periodo</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Tipo</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Km Estimados</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Estado</th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {requests.map((r) => (
                      <tr key={r.id} className="hover:bg-gray-50">
                        <td className="px-6 py-4 text-sm font-medium text-gray-900">#{r.folio}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{formatDate(r.periodoInicio)} – {formatDate(r.periodoFin)}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{TIPO_TRASLADO_TEXT[r.tipoTraslado] || r.tipoTraslado}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{r.kmEstimadosTotal} km</td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 text-xs font-medium rounded-full ${ESTATUS_BADGES[r.estatus] || 'bg-gray-100 text-gray-800'}`}>
                            {ESTATUS_TEXT[r.estatus] || r.estatus}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <Link href={`/traslados/mis-solicitudes/${r.id}`} className="text-blue-600 hover:text-blue-800 text-sm font-medium">
                            Ver detalle
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <RouteTeamApprovals />
        </div>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
