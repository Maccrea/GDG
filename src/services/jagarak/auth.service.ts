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

export function login(email: string, password: string) {
  return http<LoginResponse>('/auth/login', {
    method: 'POST',
    body: { email, password },
    skipAuth: true,
    timeoutMs: 10_000,
  })
}

export function me() {
  return http<BackendUser>('/auth/me')
}

export function health() {
  return http<HealthResponse>('/health', { skipAuth: true, timeoutMs: 5_000 })
}

export function rootHealth() {
  return http<HealthResponse>('/health', { root: true, skipAuth: true, timeoutMs: 5_000 })
}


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
