'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useAuthorization } from '@/hooks/useAuthorization';
import ProtectedRoute from '@/components/ProtectedRoute';
import DashboardLayout from '@/components/DashboardLayout';
import { routeRequestApi } from '@/lib/api';
import { toast } from 'react-hot-toast';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import {
  ESTATUS_BADGES, ESTATUS_TEXT, TIPO_TRASLADO_TEXT, formatDate, formatCurrency,
  nombreEmpleado, montoAutorizadoDe, tieneDesviacionOdometro
} from '@/utils/routeRequestHelpers';

const ESTATUS_OPTIONS = ['PENDIENTE', 'AUTORIZADO_OPERACION', 'RECHAZADO_OPERACION', 'AUTORIZADO_FINANZAS', 'RECHAZADO_FINANZAS', 'CERRADO', 'CANCELADO'];

function exportarExcel(filas, nombreHoja, nombreArchivo) {
  const worksheet = XLSX.utils.json_to_sheet(filas);
  const maxWidth = filas.reduce((acc, row) => {
    Object.keys(row).forEach((key) => {
      const cellValue = String(row[key] ?? '');
      acc[key] = Math.max(acc[key] || 0, cellValue.length);
    });
    return acc;
  }, {});
  worksheet['!cols'] = Object.keys(maxWidth).map((key) => ({ wch: Math.min(maxWidth[key] + 2, 50) }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, nombreHoja);
  const fecha = new Date().toISOString().split('T')[0].replace(/-/g, '');
  XLSX.writeFile(workbook, `${nombreArchivo}_${fecha}.xlsx`);
}

export default function TrasladosAdminPage() {
  const { user } = useAuth();
  const { hasModule } = useAuthorization();
  const [pendingFinanzas, setPendingFinanzas] = useState([]);
  const [requests, setRequests] = useState([]);
  // Dataset completo (sin paginar, mismo filtro de búsqueda/estado que la
  // tabla) — alimenta la exportación a Excel y las gráficas de gasto, que
  // deben reflejar TODO lo que cumple el filtro, no solo la página actual.
  const [allRequests, setAllRequests] = useState([]);
  // Dataset del periodo inmediatamente anterior (mismo rango de días, mismo
  // filtro de búsqueda/estado) — solo se llena cuando hay rango de fechas
  // activo, y alimenta el % de variación de las tarjetas KPI.
  const [allRequestsPrevio, setAllRequestsPrevio] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [loading, setLoading] = useState(true);

  const hasAccess = hasModule('RUTAS_COMBUSTIBLE');

  const fetchPendingFinanzas = async () => {
    try {
      const res = await routeRequestApi.getPendingForFinanzas();
      setPendingFinanzas(res.data?.data || []);
    } catch (error) {
      console.error(error);
    }
  };

  const fetchRequests = useCallback(async (page = 1) => {
    try {
      setLoading(true);
      const params = { page, limit: 20 };
      if (search) params.search = search;
      if (statusFilter) params.estatus = statusFilter;
      if (fechaDesde) params.desde = fechaDesde;
      if (fechaHasta) params.hasta = fechaHasta;
      const res = await routeRequestApi.getAll(params);
      setRequests(res.data?.data || []);
      setPagination(res.data?.pagination || { page: 1, limit: 20, total: 0, totalPages: 0 });
    } catch (error) {
      toast.error('Error al cargar las solicitudes de traslado');
      console.error(error);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, fechaDesde, fechaHasta]);

  const fetchAllRequests = useCallback(async () => {
    try {
      const params = { limit: 1000 };
      if (search) params.search = search;
      if (statusFilter) params.estatus = statusFilter;
      if (fechaDesde) params.desde = fechaDesde;
      if (fechaHasta) params.hasta = fechaHasta;
      const res = await routeRequestApi.getAll(params);
      setAllRequests(res.data?.data || []);
    } catch (error) {
      console.error(error);
    }
  }, [search, statusFilter, fechaDesde, fechaHasta]);

  // Rango de días idéntico al seleccionado, inmediatamente anterior a
  // "desde" — p.ej. si el usuario elige 01-15 nov, el periodo anterior es
  // 17-31 oct (mismos 15 días).
  const fetchAllRequestsPrevio = useCallback(async () => {
    if (!fechaDesde || !fechaHasta) {
      setAllRequestsPrevio([]);
      return;
    }
    try {
      const inicio = new Date(`${fechaDesde}T00:00:00Z`);
      const fin = new Date(`${fechaHasta}T00:00:00Z`);
      const diasRango = Math.round((fin - inicio) / 86400000) + 1;
      const finPrevio = new Date(inicio.getTime() - 86400000);
      const inicioPrevio = new Date(finPrevio.getTime() - (diasRango - 1) * 86400000);
      const params = {
        limit: 1000,
        desde: inicioPrevio.toISOString().split('T')[0],
        hasta: finPrevio.toISOString().split('T')[0]
      };
      if (search) params.search = search;
      if (statusFilter) params.estatus = statusFilter;
      const res = await routeRequestApi.getAll(params);
      setAllRequestsPrevio(res.data?.data || []);
    } catch (error) {
      console.error(error);
    }
  }, [search, statusFilter, fechaDesde, fechaHasta]);

  useEffect(() => {
    if (hasAccess) fetchPendingFinanzas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (!hasAccess) return;
    const timeout = setTimeout(() => {
      fetchRequests(1);
      fetchAllRequests();
      fetchAllRequestsPrevio();
    }, 300);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchRequests, fetchAllRequests, fetchAllRequestsPrevio, hasAccess]);

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= pagination.totalPages) fetchRequests(newPage);
  };

  const exportTabla = () => {
    if (!allRequests.length) {
      toast.error('No hay solicitudes para exportar');
      return;
    }
    const filas = allRequests.map((r) => ({
      Folio: `#${r.folio}`,
      Empleado: nombreEmpleado(r.solicitante),
      Departamento: r.solicitante?.departamento?.nombre || '—',
      Puesto: r.solicitante?.puesto?.nombre || '—',
      'Periodo Inicio': formatDate(r.periodoInicio),
      'Periodo Fin': formatDate(r.periodoFin),
      Tipo: TIPO_TRASLADO_TEXT[r.tipoTraslado] || r.tipoTraslado,
      'Km Estimados': r.kmEstimadosTotal,
      'Km Reales': r.kmRealesTotal,
      Estado: ESTATUS_TEXT[r.estatus] || r.estatus,
      'Litros Asignados': r.tipoTraslado === 'LOCAL' ? (r.litrosAsignados ?? '—') : 'N/A',
      'Monto Autorizado': montoAutorizadoDe(r) ?? '',
      'Monto Autorizado (texto)': formatCurrency(montoAutorizadoDe(r)),
      'Desviación Odómetro (km)': r.desviacionOdometro ?? '',
      'Autorizado por (jefe)': r.autorizadoOperacionPor?.name || '',
      'Autorizado por (Finanzas)': r.autorizadoFinanzasPor?.name || ''
    }));
    exportarExcel(filas, 'Traslados', 'Reporte_Traslados');
    toast.success('Reporte exportado exitosamente');
  };

  // ─────────────────────────────────────────────────────────────
  // Gasto autorizado por solicitante / por departamento — solo cuenta lo
  // que Finanzas ya autorizó (AUTORIZADO_FINANZAS/CERRADO), igual criterio
  // que "Gastos por Departamento" en Compras.
  // ─────────────────────────────────────────────────────────────
  const gastoPorSolicitante = (() => {
    const porSolicitante = {};
    allRequests.forEach((r) => {
      const monto = montoAutorizadoDe(r);
      if (monto == null) return;
      const nombre = nombreEmpleado(r.solicitante);
      if (!porSolicitante[nombre]) porSolicitante[nombre] = { solicitante: nombre, total: 0, cantidad: 0 };
      porSolicitante[nombre].total += monto;
      porSolicitante[nombre].cantidad += 1;
    });
    return Object.values(porSolicitante).sort((a, b) => b.total - a.total);
  })();
  const gastoPorSolicitanteChart = gastoPorSolicitante.slice(0, 8);

  const gastoPorDepto = (() => {
    const porDepto = {};
    allRequests.forEach((r) => {
      const monto = montoAutorizadoDe(r);
      if (monto == null) return;
      const depto = r.solicitante?.departamento?.nombre || 'Sin departamento';
      if (!porDepto[depto]) porDepto[depto] = { departamento: depto, total: 0, cantidad: 0 };
      porDepto[depto].total += monto;
      porDepto[depto].cantidad += 1;
    });
    return Object.values(porDepto).sort((a, b) => b.total - a.total);
  })();
  const gastoPorDeptoChart = gastoPorDepto.slice(0, 8);

  const exportGastoPorSolicitante = () => {
    if (!gastoPorSolicitante.length) {
      toast.error('No hay datos de gasto autorizado para exportar');
      return;
    }
    const totalGeneral = gastoPorSolicitante.reduce((s, x) => s + x.total, 0);
    const totalCantidad = gastoPorSolicitante.reduce((s, x) => s + x.cantidad, 0);
    const filas = [
      ...gastoPorSolicitante.map((x) => ({
        Solicitante: x.solicitante, 'Rutas Autorizadas': x.cantidad,
        'Total Autorizado': x.total, 'Total Formateado': formatCurrency(x.total)
      })),
      { Solicitante: 'TOTAL GENERAL', 'Rutas Autorizadas': totalCantidad, 'Total Autorizado': totalGeneral, 'Total Formateado': formatCurrency(totalGeneral) }
    ];
    exportarExcel(filas, 'Gasto por Solicitante', 'Gasto_Traslados_por_Solicitante');
    toast.success('Reporte de gasto por solicitante exportado exitosamente');
  };

  const exportGastoPorDepto = () => {
    if (!gastoPorDepto.length) {
      toast.error('No hay datos de gasto autorizado para exportar');
      return;
    }
    const totalGeneral = gastoPorDepto.reduce((s, x) => s + x.total, 0);
    const totalCantidad = gastoPorDepto.reduce((s, x) => s + x.cantidad, 0);
    const filas = [
      ...gastoPorDepto.map((x) => ({
        Departamento: x.departamento, 'Rutas Autorizadas': x.cantidad,
        'Total Autorizado': x.total, 'Total Formateado': formatCurrency(x.total)
      })),
      { Departamento: 'TOTAL GENERAL', 'Rutas Autorizadas': totalCantidad, 'Total Autorizado': totalGeneral, 'Total Formateado': formatCurrency(totalGeneral) }
    ];
    exportarExcel(filas, 'Gasto por Departamento', 'Gasto_Traslados_por_Departamento');
    toast.success('Reporte de gasto por departamento exportado exitosamente');
  };

  // ─────────────────────────────────────────────────────────────
  // KPIs resumen — sobre allRequests (todo lo que cumple el filtro actual,
  // no solo la página visible).
  // ─────────────────────────────────────────────────────────────
  const totalAutorizado = allRequests.reduce((s, r) => s + (montoAutorizadoDe(r) ?? 0), 0);
  const cantidadAutorizadas = allRequests.filter((r) => montoAutorizadoDe(r) != null).length;
  const promedioPorSolicitud = cantidadAutorizadas ? totalAutorizado / cantidadAutorizadas : 0;
  const cantidadPendientes = allRequests.filter((r) => ['PENDIENTE', 'AUTORIZADO_OPERACION'].includes(r.estatus)).length;
  const cantidadConDesviacion = allRequests.filter(tieneDesviacionOdometro).length;

  const hayRangoFechas = Boolean(fechaDesde && fechaHasta);
  const totalAutorizadoPrevio = allRequestsPrevio.reduce((s, r) => s + (montoAutorizadoDe(r) ?? 0), 0);
  const variacionPct = totalAutorizadoPrevio > 0
    ? ((totalAutorizado - totalAutorizadoPrevio) / totalAutorizadoPrevio) * 100
    : (totalAutorizado > 0 ? null : 0); // null = sin base para comparar (periodo anterior en $0)

  if (!hasAccess) {
    return (
      <DashboardLayout>
        <div className="p-6">
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <h2 className="text-red-800 font-semibold">Acceso denegado</h2>
            <p className="text-red-600 mt-1">No tiene permisos para acceder a Rutas y Combustible.</p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <ProtectedRoute requiredModule="RUTAS_COMBUSTIBLE" redirectTo="/dashboard/mi-espacio">
      <DashboardLayout>
        <div className="p-6">
          <div className="mb-8 flex justify-between items-start flex-wrap gap-3">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Rutas y Combustible</h1>
              <p className="text-gray-600">Solicitud y control de rutas, kilometraje y traslados en campo</p>
            </div>
            <button
              onClick={exportTabla}
              className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-md text-sm font-medium flex items-center gap-1 h-fit"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Exportar a Excel
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <p className="text-xs text-gray-500 uppercase">Total Autorizado</p>
              <p className="text-2xl font-bold text-gray-900">{formatCurrency(totalAutorizado)}</p>
              {hayRangoFechas && (
                variacionPct == null ? (
                  <p className="text-xs text-gray-400 mt-1">Sin datos del periodo anterior</p>
                ) : (
                  <p className={`text-xs mt-1 font-medium ${variacionPct >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {variacionPct >= 0 ? '▲' : '▼'} {Math.abs(variacionPct).toFixed(1)}% vs. periodo anterior
                  </p>
                )
              )}
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <p className="text-xs text-gray-500 uppercase">Promedio por Solicitud</p>
              <p className="text-2xl font-bold text-blue-600">{formatCurrency(promedioPorSolicitud)}</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <p className="text-xs text-gray-500 uppercase">Pendientes de Autorizar</p>
              <p className="text-2xl font-bold text-yellow-600">{cantidadPendientes}</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-4">
              <p className="text-xs text-gray-500 uppercase">Con Desviación de Odómetro</p>
              <p className={`text-2xl font-bold ${cantidadConDesviacion > 0 ? 'text-red-600' : 'text-gray-900'}`}>{cantidadConDesviacion}</p>
            </div>
          </div>

          {pendingFinanzas.length > 0 && (
            <div className="bg-white rounded-lg shadow-md overflow-hidden mb-6">
              <div className="px-6 py-4 border-b border-gray-200 bg-orange-50">
                <h2 className="text-lg font-semibold text-gray-900">Pendientes de autorizar recursos (Finanzas)</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Empleado</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Periodo</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Tipo</th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {pendingFinanzas.map((r) => (
                      <tr key={r.id} className="hover:bg-gray-50">
                        <td className="px-6 py-4 text-sm text-gray-900">{nombreEmpleado(r.solicitante)}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{formatDate(r.periodoInicio)} – {formatDate(r.periodoFin)}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{TIPO_TRASLADO_TEXT[r.tipoTraslado]}</td>
                        <td className="px-6 py-4 text-right">
                          <Link href={`/dashboard/traslados/${r.id}`} className="text-blue-600 hover:text-blue-800 text-sm font-medium">Autorizar recursos</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="mb-6 bg-white border border-gray-200 rounded-lg p-4 flex flex-wrap gap-4 items-end">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Buscar</label>
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nombre del solicitante" className="px-3 py-2 border border-gray-300 rounded-md text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Estado</label>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-md text-sm">
                <option value="">Todos</option>
                {ESTATUS_OPTIONS.map((s) => <option key={s} value={s}>{ESTATUS_TEXT[s]}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Desde</label>
              <input type="date" value={fechaDesde} onChange={(e) => setFechaDesde(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-md text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Hasta</label>
              <input type="date" value={fechaHasta} onChange={(e) => setFechaHasta(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-md text-sm" />
            </div>
            {hayRangoFechas && (
              <button
                onClick={() => { setFechaDesde(''); setFechaHasta(''); }}
                className="px-3 py-2 text-sm text-gray-600 hover:text-gray-900 underline h-fit"
              >
                Limpiar fechas
              </button>
            )}
          </div>

          <div className="bg-white rounded-lg shadow-md overflow-hidden">
            {loading ? (
              <div className="px-6 py-8 text-center text-gray-500">Cargando...</div>
            ) : requests.length === 0 ? (
              <div className="px-6 py-8 text-center text-gray-500">No hay solicitudes con estos filtros.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Folio</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Empleado</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Periodo</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Tipo</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Km Est.</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Estado</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Monto Autorizado</th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {requests.map((r) => (
                      <tr key={r.id} className="hover:bg-gray-50">
                        <td className="px-6 py-4 text-sm font-medium text-gray-900">#{r.folio}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{nombreEmpleado(r.solicitante)}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{formatDate(r.periodoInicio)} – {formatDate(r.periodoFin)}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{TIPO_TRASLADO_TEXT[r.tipoTraslado]}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{r.kmEstimadosTotal} km</td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`px-2 py-1 text-xs font-medium rounded-full ${ESTATUS_BADGES[r.estatus] || 'bg-gray-100 text-gray-800'}`}>
                              {ESTATUS_TEXT[r.estatus] || r.estatus}
                            </span>
                            {tieneDesviacionOdometro(r) && (
                              <span
                                title={`Odómetro recorrió ${r.odometroDelta} km, pero se reportaron ${r.kmRealesTotal} km de ruta (diferencia de ${r.desviacionOdometro} km)`}
                                className="px-2 py-1 text-xs font-medium rounded-full bg-red-100 text-red-800"
                              >
                                ⚠ {r.desviacionOdometro > 0 ? '+' : ''}{r.desviacionOdometro} km
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-900">{formatCurrency(montoAutorizadoDe(r))}</td>
                        <td className="px-6 py-4 text-right">
                          <Link href={`/dashboard/traslados/${r.id}`} className="text-blue-600 hover:text-blue-800 text-sm font-medium">Ver detalle</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {gastoPorSolicitante.length > 0 && (
            <div className="bg-white rounded-xl shadow-md p-6 mt-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-bold text-gray-900">Gasto Autorizado por Solicitante</h2>
                <button
                  onClick={exportGastoPorSolicitante}
                  className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-md text-sm font-medium flex items-center gap-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  Exportar
                </button>
              </div>
              <p className="text-sm text-gray-500 mb-4">
                Monto total autorizado por Finanzas, agrupado por solicitante (rutas en estado &quot;Autorizado — listo para viajar&quot; o &quot;Cerrado&quot;).
                {gastoPorSolicitante.length > 8 && ' Gráfica: top 8 — la tabla de abajo muestra todos.'}
              </p>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={gastoPorSolicitanteChart}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="solicitante" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={(val) => `$${(val / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(val) => formatCurrency(val)} />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]} fill="#3B82F6" />
                </BarChart>
              </ResponsiveContainer>
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2 px-3 font-medium text-gray-600">Solicitante</th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600">Rutas Autorizadas</th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600">Total Autorizado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gastoPorSolicitante.map((x, idx) => (
                      <tr key={idx} className="border-b hover:bg-gray-50">
                        <td className="py-2 px-3 font-medium">{x.solicitante}</td>
                        <td className="py-2 px-3 text-right">{x.cantidad}</td>
                        <td className="py-2 px-3 text-right font-semibold">{formatCurrency(x.total)}</td>
                      </tr>
                    ))}
                    <tr className="bg-gray-50 font-semibold">
                      <td className="py-2 px-3">TOTAL GENERAL</td>
                      <td className="py-2 px-3 text-right">{gastoPorSolicitante.reduce((s, x) => s + x.cantidad, 0)}</td>
                      <td className="py-2 px-3 text-right">{formatCurrency(gastoPorSolicitante.reduce((s, x) => s + x.total, 0))}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {gastoPorDepto.length > 0 && (
            <div className="bg-white rounded-xl shadow-md p-6 mt-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-bold text-gray-900">Gasto Autorizado por Departamento</h2>
                <button
                  onClick={exportGastoPorDepto}
                  className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-md text-sm font-medium flex items-center gap-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  Exportar
                </button>
              </div>
              <p className="text-sm text-gray-500 mb-4">
                Monto total autorizado por Finanzas, agrupado por departamento del solicitante.
                {gastoPorDepto.length > 8 && ' Gráfica: top 8 — la tabla de abajo muestra todos.'}
              </p>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={gastoPorDeptoChart}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="departamento" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={(val) => `$${(val / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(val) => formatCurrency(val)} />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]} fill="#8B5CF6" />
                </BarChart>
              </ResponsiveContainer>
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2 px-3 font-medium text-gray-600">Departamento</th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600">Rutas Autorizadas</th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600">Total Autorizado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gastoPorDepto.map((x, idx) => (
                      <tr key={idx} className="border-b hover:bg-gray-50">
                        <td className="py-2 px-3 font-medium">{x.departamento}</td>
                        <td className="py-2 px-3 text-right">{x.cantidad}</td>
                        <td className="py-2 px-3 text-right font-semibold">{formatCurrency(x.total)}</td>
                      </tr>
                    ))}
                    <tr className="bg-gray-50 font-semibold">
                      <td className="py-2 px-3">TOTAL GENERAL</td>
                      <td className="py-2 px-3 text-right">{gastoPorDepto.reduce((s, x) => s + x.cantidad, 0)}</td>
                      <td className="py-2 px-3 text-right">{formatCurrency(gastoPorDepto.reduce((s, x) => s + x.total, 0))}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between bg-white px-4 py-3 mt-4 rounded-lg shadow-sm border border-gray-200">
              <button onClick={() => handlePageChange(pagination.page - 1)} disabled={pagination.page === 1} className="px-4 py-2 border border-gray-300 text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50">Anterior</button>
              <p className="text-sm text-gray-700">Página {pagination.page} de {pagination.totalPages} ({pagination.total} solicitudes)</p>
              <button onClick={() => handlePageChange(pagination.page + 1)} disabled={pagination.page === pagination.totalPages} className="px-4 py-2 border border-gray-300 text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50">Siguiente</button>
            </div>
          )}
        </div>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
