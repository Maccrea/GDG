import { useAuthStore } from '../stores/auth-store'
import { ApiError, type ApiErrorBody } from '../types/api'

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'
const useMock = import.meta.env.VITE_USE_MOCK === 'true'

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
  root?: boolean
  skipAuth?: boolean
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET'
  if (useMock) {
    const { handleMockRequest } = await import('../mocks/handlers')
    return handleMockRequest<T>(path, method, options.body)
  }

  const headers = new Headers({ Accept: 'application/json' })
  const session = useAuthStore.getState().session
  if (!options.skipAuth && session?.token) headers.set('Authorization', `Bearer ${session.token}`)
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  const rootBaseUrl = apiBaseUrl.replace(/\/api\/v1\/?$/, '')
  const requestBaseUrl = options.root ? rootBaseUrl : apiBaseUrl.replace(/\/$/, '')
  const response = await fetch(`${requestBaseUrl}${path}`, {
    method,
    headers,
    signal: options.signal,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })

  if (response.status === 401) {
    useAuthStore.getState().clearSession()
    throw new ApiError('Sesi berakhir. Silakan masuk kembali.', 401, 'unauthorized')
  }
  if (response.status === 204) return undefined as T
  const text = await response.text()
  if (!response.ok) {
    let error: ApiErrorBody | undefined
    try {
      const body = JSON.parse(text) as unknown
      if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>
        const nestedError =
          record.error && typeof record.error === 'object' && !Array.isArray(record.error)
            ? record.error as Record<string, unknown>
            : record
        const detail = nestedError.detail ?? record.detail
        const message =
          typeof nestedError.message === 'string'
            ? nestedError.message
            : typeof record.message === 'string'
              ? record.message
            : typeof detail === 'string'
              ? detail
              : Array.isArray(detail)
                ? detail
                    .map((item) =>
                      item && typeof item === 'object' && 'msg' in item
                        ? String(item.msg)
                        : '',
                    )
                    .filter(Boolean)
                    .join('; ')
                : undefined
        error = {
          code:
            typeof nestedError.code === 'string'
              ? nestedError.code
              : typeof record.code === 'string'
                ? record.code
                : 'request_failed',
          message: message ?? response.statusText,
          details:
            nestedError.details && typeof nestedError.details === 'object'
              ? nestedError.details as Record<string, unknown>
              : record.details && typeof record.details === 'object'
                ? record.details as Record<string, unknown>
              : undefined,
        }
      }
    } catch {
      error = undefined
    }
    throw new ApiError(error?.message ?? text ?? response.statusText, response.status, error?.code, error?.details)
  }
  if (!text) throw new ApiError('Server mengembalikan response kosong.', response.status, 'empty_response')
  try {
    return JSON.parse(text) as T
  } catch {
    throw new ApiError('Response server bukan JSON yang valid.', response.status, 'invalid_response')
  }
}