
import { useAuthStore } from '../../stores/auth-store'
import { ApiError, type ApiErrorBody } from '../../types/api'

/**
 * HTTP client tunggal untuk seluruh service JagaRak.
 * - Mode dummy (VITE_USE_MOCK=true): diteruskan ke mock adapter yang membaca src/mocks/data.json.
 * - Mode nyata: fetch ke VITE_API_BASE_URL dengan Bearer JWT.
 *
 * Default (tanpa env): langsung ke backend produksi JagaRak v2 + mode nyata,
 * sehingga `npm run dev` selalu terhubung ke API asli tanpa perlu setup env.
 */
export const DEFAULT_API_BASE_URL = 'https://gdg-kappa-nine.vercel.app/api/v1'
export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
export const useMock = import.meta.env.VITE_USE_MOCK === 'true'

/**
 * Error jaringan (server mati / tidak bisa dihubungi / timeout).
 * Dibedakan dari ApiError agar UI bisa menampilkan status "Backend tidak terhubung".
 */
export class NetworkError extends ApiError {
  constructor(message = 'Tidak dapat terhubung ke server JagaRak. Periksa koneksi & pastikan backend berjalan.') {
    super(message, 0, 'network_error')
  }
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type HttpOptions = {
  method?: HttpMethod
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
  /** true → pakai origin root (mis. /health di luar /api/v1). */
  root?: boolean
  /** true → jangan kirim Bearer JWT (mis. login). */
  skipAuth?: boolean
  /** timeout request (ms). Default 15 detik; health check lebih cepat. */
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
  if (!options.skipAuth && session?.token) headers.set('Authorization', `Bearer ${session.token}`)
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  Object.entries(options.headers ?? {}).forEach(([key, value]) => headers.set(key, value))
  const rootBaseUrl = apiBaseUrl.replace(/\/api\/v1\/?$/, '')
  const requestBaseUrl = options.root ? rootBaseUrl : apiBaseUrl.replace(/\/$/, '')
  // Timeout agar request tidak menggantung selamanya saat backend mati.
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
    response = await fetch(`${requestBaseUrl}${path}`, {
      method,
      headers,
      signal: controller.signal,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError' && options.signal?.aborted) throw error
    throw new NetworkError()
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onExternalAbort)
  }

  if (response.status === 401) {
    // Login dengan kredensial salah juga 401 — jangan hapus sesi saat skipAuth.
    if (!options.skipAuth) useAuthStore.getState().clearSession()
    let loginMessage = 'Sesi berakhir. Silakan masuk kembali.'
    if (options.skipAuth) {
      try {
        const body = JSON.parse(await response.clone().text()) as Record<string, unknown>
        const detail = body?.detail ?? body?.message
        if (typeof detail === 'string' && detail) loginMessage = detail
      } catch {
        // abaikan
      }
    }
    throw new ApiError(loginMessage, 401, 'unauthorized')
  }
  if (response.status === 403) {
    // Spesifikasi 2.2: penolakan FORBIDDEN ditampilkan sebagai toast error, TIDAK redirect ke login.
    let forbidden: ApiError | undefined
    try {
      const body = JSON.parse(await response.clone().text()) as Record<string, unknown>
      const nested =
        body && typeof body.error === 'object' && body.error !== null
          ? (body.error as Record<string, unknown>)
          : body
      forbidden = new ApiError(
        typeof nested?.message === 'string' ? nested.message : 'Peran tidak berwenang',
        403,
        typeof nested?.code === 'string' ? nested.code : 'FORBIDDEN',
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
    throw new ApiError(error?.message ?? text ?? response.statusText, response.status, error?.code, error?.details)
  }
  if (!text) throw new ApiError('Server mengembalikan response kosong.', response.status, 'empty_response')
  try {
    return JSON.parse(text) as T
  } catch {
    throw new ApiError('Response server bukan JSON yang valid.', response.status, 'invalid_response')
  }
}

/** Helper query string: buang nilai undefined / kosong. */
export function qs(values: Record<string, string | number | undefined | null>): string {
  const query = new URLSearchParams()
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value))
  })
  return query.toString()
}
