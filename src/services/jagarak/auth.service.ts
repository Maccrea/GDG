import { http } from './http'

export type BackendUser = {
  id: string
  name: string
  email?: string
  role: string
  branch_id?: string | null
}

export type LoginResponse = {
  access_token: string
  token_type?: string
  user: BackendUser
}

export type HealthResponse = { status: string; service: string }

/** 4.1 Auth: POST /auth/login (publik) */
export function login(email: string, password: string) {
  return http<LoginResponse>('/auth/login', {
    method: 'POST',
    body: { email, password },
    skipAuth: true,
  })
}

/** 4.1 Auth: GET /auth/me (Semua) */
export function me() {
  return http<BackendUser>('/auth/me')
}

/** 4.1: GET /health (publik, di root origin) */
export function health() {
  return http<HealthResponse>('/health', { root: true, skipAuth: true })
}
