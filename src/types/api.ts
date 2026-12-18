export type PaginationMeta = {
  page: number
  page_size?: number
  limit?: number
  total: number
  total_pages?: number
}

export type ListResponse<T> = {
  data: T[]
  meta: PaginationMeta
}

export type ApiErrorBody = {
  code: string
  message: string
  details?: Record<string, unknown>
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: Record<string, unknown>

  constructor(
    message: string,
    status: number,
    code = 'request_failed',
    details?: Record<string, unknown>,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}