import api from './client'

export const routeRequestApi = {
  // Autoservicio (colaborador)
  create: (data) => api.post('/route-requests', data),
  getMyRequests: () => api.get('/route-requests/my'),
  getById: (id) => api.get(`/route-requests/${id}`),
  cancel: (id) => api.post(`/route-requests/${id}/cancel`),
  cerrar: (id, data) => api.post(`/route-requests/${id}/cerrar`, data),
  uploadEvidencia: (id, formData) => api.post(`/route-requests/${id}/evidencia`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),

  // Jefe directo
  getPendingForJefe: () => api.get('/route-requests/pending-for-jefe'),
  authorizeOperacion: (id, data) => api.post(`/route-requests/${id}/authorize-operacion`, data),

  // Finanzas / Admin
  getPendingForFinanzas: () => api.get('/route-requests/pending-for-finanzas'),
  authorizeFinanzas: (id, data) => api.post(`/route-requests/${id}/authorize-finanzas`, data),

  // Gestión (Admin/Finanzas)
  getAll: (params) => api.get('/route-requests', { params }),
  remove: (id) => api.delete(`/route-requests/${id}`),
}
