import { useAuthStore } from '../../stores/auth-store'
import { ApiError, type ApiErrorBody } from '../../types/api'

export const DEFAULT_API_BASE_URL = 'https://gdg-kappa-nine.vercel.app/api/v1'
export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
export const useMock = import.meta.env.VITE_USE_MOCK === 'true'

export class NetworkError extends ApiError {
  constructor(
    message = 'Tidak dapat terhubung ke server JagaRak. Periksa koneksi & pastikan backend berjalan.',
  ) {
    super(message, 0, 'network_error')
  }
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type HttpOptions = {
  method?: HttpMethod
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
  root?: boolean
  skipAuth?: boolean
  timeoutMs?: number
}

export async function http<T>(path: string, options: HttpOptions = {}): Promise<T> {
  const method = options.method ?? 'GET'
  if (useMock) {
    const { handleMockRequest } = await import('../../mocks/handlers')
    return handleMockRequest<T>(path, method, options.body)
  }

  const headers = new Headers({ Accept: 'application/json' })
  const session = useAuthStore.getState().session
  if (!options.skipAuth && session?.token) {
    headers.set('Authorization', `Bearer ${session.token}`)
  }
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }
  for (const [key, value] of Object.entries(options.headers ?? {})) {
    headers.set(key, value)
  }

  const rootBaseUrl = apiBaseUrl.replace(/\/api\/v1\/?$/, '')
  const requestBaseUrl = (options.root ? rootBaseUrl : apiBaseUrl).replace(/\/$/, '')
  const normalizedPath = path.startsWith('/') ? path : `/${path}`

  const timeoutMs = options.timeoutMs ?? 15_000
  const controller = new AbortController()
  const onExternalAbort = () => controller.abort()

  if (options.signal) {
    if (options.signal.aborted) controller.abort()
    else options.signal.addEventListener('abort', onExternalAbort, { once: true })
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let response: Response

  try {
    response = await fetch(`${requestBaseUrl}${normalizedPath}`, {
      method,
      headers,
      signal: controller.signal,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError' && options.signal?.aborted) {
      throw error
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new NetworkError('Server terlalu lama merespons (timeout). Coba lagi sebentar lagi.')
    }
    throw new NetworkError()
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onExternalAbort)
  }

  if (response.status === 401) {
    if (!options.skipAuth) useAuthStore.getState().clearSession()
    let message = 'Sesi berakhir. Silakan masuk kembali.'
    if (options.skipAuth) {
      try {
        const body = (await response.clone().json()) as Record<string, unknown>
        const detail = body.detail ?? body.message
        if (typeof detail === 'string' && detail) message = detail
      } catch {
      }
    }
    throw new ApiError(message, 401, 'unauthorized')
  }

  if (response.status === 403) {
    let forbidden: ApiError | undefined
    try {
      const body = (await response.clone().json()) as Record<string, unknown>
      const nested =
        body.error && typeof body.error === 'object' && !Array.isArray(body.error)
          ? (body.error as Record<string, unknown>)
          : body
      forbidden = new ApiError(
        typeof nested.message === 'string' ? nested.message : 'Peran tidak berwenang',
        403,
        typeof nested.code === 'string' ? nested.code : 'FORBIDDEN',
      )
    } catch {
      forbidden = undefined
    }
    throw forbidden ?? new ApiError('Peran tidak berwenang', 403, 'FORBIDDEN')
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
            ? (record.error as Record<string, unknown>)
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
                        item && typeof item === 'object' && 'msg' in item ? String(item.msg) : '',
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
              ? (nestedError.details as Record<string, unknown>)
              : record.details && typeof record.details === 'object'
                ? (record.details as Record<string, unknown>)
                : undefined,
        }
      }
    } catch {
      error = undefined
    }

    throw new ApiError(
      error?.message || text || response.statusText,
      response.status,
      error?.code,
      error?.details,
    )
  }

  if (!text) {
    throw new ApiError('Server mengembalikan response kosong.', response.status, 'empty_response')
  }

  try {
    return JSON.parse(text) as T
  } catch {
    throw new ApiError('Response server bukan JSON yang valid.', response.status, 'invalid_response')
  }
}

export function qs(values: Record<string, string | number | undefined | null>): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value))
    }
  }
  return query.toString()
}