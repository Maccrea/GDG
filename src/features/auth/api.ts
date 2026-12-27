import { authService, type BackendUser, type HealthResponse } from '../../services/jagarak'
import type { UserProfile } from '../../types/models'

export type LoginPayload = { email: string; password: string }
export type SessionResponse = { token: string; user: UserProfile }

function mapUser(user: BackendUser): UserProfile {
  return {
    id: user.id,
    name: user.name,
    username: user.email ? user.email.split('@')[0] : user.id,
    role: user.role as UserProfile['role'],
    branchId: user.branch_id ?? null,
  }
}

/**
 * Cek koneksi backend: GET /api/v1/health (fallback GET /health).
 * Dipakai di halaman login dan status koneksi global.
 */
export function checkHealth(): Promise<HealthResponse> {
  return authService.checkConnection()
}

export async function login(payload: LoginPayload): Promise<SessionResponse> {
  const response = await authService.login(payload.email, payload.password)
  return { token: response.access_token, user: mapUser(response.user) }
}

export async function getCurrentUser() {
  const response = await authService.me()
  return mapUser(response)
}
