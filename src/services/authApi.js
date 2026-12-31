import { api } from './api.js'

export const loginStaff = (credentials) => api.post('/auth/staff/login', credentials)

export const changeStaffPassword = (body) => api.post('/auth/staff/change-password', body)
