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

export type HealthResponse = { status: string; service: string; version?: string }

/** Auth: POST /auth/login (publik) */
export function login(email: string, password: string) {
  return http<LoginResponse>('/auth/login', {
    method: 'POST',
    body: { email, password },
    skipAuth: true,
    timeoutMs: 10_000,
  })
}

/** Auth: GET /auth/me (Semua) */
export function me() {
  return http<BackendUser>('/auth/me')
}

/** Health: GET /api/v1/health (publik) — endpoint health utama sesuai spesifikasi v2. */
export function health() {
  return http<HealthResponse>('/health', { skipAuth: true, timeoutMs: 5_000 })
}

/** Health: GET /health (publik, root origin) — fallback bila /api/v1/health tidak tersedia. */
export function rootHealth() {
  return http<HealthResponse>('/health', { root: true, skipAuth: true, timeoutMs: 5_000 })
}

/**
 * Cek koneksi backend: coba /api/v1/health lalu fallback ke /health root.
 * Melempar NetworkError bila keduanya tidak bisa dihubungi.
 */
export async function checkConnection(): Promise<HealthResponse> {
  try {
    return await health()
  } catch (error) {
    try {
      return await rootHealth()
    } catch {
      throw error
    }
  }
}
