import { apiRequest } from '../../lib/api-client'
import type { UserProfile } from '../../types/models'

export type LoginPayload = { email: string; password: string }
export type SessionResponse = { token: string; user: UserProfile }

type BackendUser = Omit<UserProfile, 'username'> & { email: string }
type BackendSession = { access_token: string; user: BackendUser }

export function checkHealth() {
  return apiRequest<{ status: string; service: string }>('/health', { root: true, skipAuth: true })
}

function mapUser(user: BackendUser): UserProfile {
  return { ...user, username: user.email.split('@')[0] }
}

export async function login(payload: LoginPayload): Promise<SessionResponse> {
  const response = await apiRequest<BackendSession>('/auth/login', { method: 'POST', body: payload })
  return { token: response.access_token, user: mapUser(response.user) }
}

export async function getCurrentUser() {
  const response = await apiRequest<BackendUser>('/auth/me')
  return mapUser(response)
}