import axios from 'axios';

const API_BASE = 'http://127.0.0.1:3001/api';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 10000,
  headers: { 'Content-Type': 'application/json' }
});

api.interceptors.request.use(async (config) => {
  const token = sessionStorage.getItem('pos.admin.token');
  if (token) config.headers.Authorization = 'Bearer ' + token;
  if (window.electronAPI?.getApiToken) {
    config.headers['X-POS-API-Token'] = await window.electronAPI.getApiToken();
  }
  return config;
});

api.interceptors.response.use(response => response, error => {
  if (error.response?.status === 401 && !error.config?.url?.startsWith('/auth/')) {
    window.dispatchEvent(new Event('pos-session-ended'));
  }
  return Promise.reject(error);
});

// Products API
export const productsAPI = {
  getAll: (params) => api.get('/products', { params }),
  getById: (id) => api.get(`/products/${id}`),
  getByBarcode: (barcode) => api.get(`/products/barcode/${encodeURIComponent(barcode)}`),
  getCategories: () => api.get('/products/categories'),
  getExpiring: (days = 7) => api.get('/products/expiring', { params: { days } }),
  create: (data) => api.post('/products', data),
  update: (id, data) => api.put(`/products/${id}`, data),
  getAdjustments: id => api.get(`/products/${id}/adjustments`),
  correctStock: (id, correction) => api.post(`/products/${id}/adjustments`, correction),
  receive: (id, delivery) => api.post(`/products/${id}/receive`, delivery),
  delete: (id) => api.delete(`/products/${id}`)
};

// Sales API
export const salesAPI = {
  checkout: (data) => api.post('/sales/checkout', data),
  getAll: (params) => api.get('/sales', { params }),
  getById: (id) => api.get(`/sales/${id}`),
  void: (id, reason) => api.post(`/sales/${id}/void`, { reason }),
  returnItem: (id, data) => api.post(`/sales/${id}/returns`, data)
};

// Settings API
export const settingsAPI = {
  get: () => api.get('/settings'),
  update: (data) => api.put('/settings', data)
};

export const backupAPI = {
  status: () => api.get('/backup/status'),
  check: () => api.post('/backup/check', {}, { timeout: 35000 })
};

export const suppliersAPI = {
  getAll: () => api.get('/suppliers'),
  getById: id => api.get(`/suppliers/${id}`),
  create: data => api.post('/suppliers', data),
  pay: (id, data) => api.post(`/suppliers/${id}/payments`, data),
  returnDelivery: (id, deliveryId, data) => api.post(`/suppliers/${id}/deliveries/${deliveryId}/returns`, data),
  receiveRefund: (id, data) => api.post(`/suppliers/${id}/refunds`, data),
  offset: (id, data) => api.post(`/suppliers/${id}/offset`, data)
};

export const cashAPI = {
  getDay: date => api.get('/cash/day', { params: { date } }),
  addMovement: data => api.post('/cash/movements', data),
  saveClosing: data => api.put('/cash/closing', data)
};

// Reports API
export const reportsAPI = {
  getDailySummary: (date) => api.get('/reports/daily-summary', { params: { date } }),
  getDailyChart: (days) => api.get('/reports/daily-chart', { params: { days } }),
  getTopProducts: (days, limit) => api.get('/reports/top-products', { params: { days, limit } }),
  getLowStock: () => api.get('/reports/low-stock')
};

// Borrowers / Loan & Credit API
export const borrowersAPI = {
  getAll: (params) => api.get('/borrowers', { params }),
  getStats: () => api.get('/borrowers/stats'),
  getById: (id) => api.get(`/borrowers/${id}`),
  create: (data) => api.post('/borrowers', data),
  update: (id, data) => api.put(`/borrowers/${id}`, data),
  delete: (id, params) => api.delete(`/borrowers/${id}`, { params }),
  saveStatement: (id, type) => api.post(`/borrowers/${id}/statement-pdf`, { type }, { timeout: 90000 }),
  getTransactions: (id, params) => api.get(`/borrowers/${id}/transactions`, { params }),
  recordPayment: (id, data) => api.post(`/borrowers/${id}/payments`, data),
  recordManualLoan: (id, data) => api.post(`/borrowers/${id}/manual-loan`, data)
};

export default api;
