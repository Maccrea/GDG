/**
 * JagaRak API service layer — satu pintu untuk semua endpoint backend.
 *
 * Struktur:
 *   services/jagarak/http.ts            → HTTP client tunggal (mode dummy vs backend nyata)
 *   services/jagarak/*.service.ts       → service per modul (auth, master, dashboard, inventory,
 *                                         agent, approvals, procurement, transfers, audit, telegram)
 *   services/jagarak/sse.ts             → stream SSE /agent/runs/:id/stream
 *
 * Mode dummy: VITE_USE_MOCK=true → request dilayani adapter src/mocks/handlers.ts dari
 * src/mocks/data.json. Saat backend siap, cukup ganti VITE_USE_MOCK=false + VITE_API_BASE_URL.
 */
export { http, qs, apiBaseUrl, useMock, NetworkError, type HttpMethod, type HttpOptions } from './http'
export * as authService from './auth.service'
export * as masterService from './master.service'
export * as dashboardService from './dashboard.service'
export * as inventoryService from './inventory.service'
export * as agentService from './agent.service'
export * as approvalsService from './approvals.service'
export * as procurementService from './procurement.service'
export * as transfersService from './transfers.service'
export * as auditService from './audit.service'
export * as telegramService from './telegram.service'

export type { BackendUser, LoginResponse, HealthResponse } from './auth.service'
export type {
  BranchOut,
  LocationOut,
  SectorOut,
  CategoryOut,
  ProductOut,
  SupplierOut,
  PageFilters,
} from './master.service'
export type { BranchHealth, DashboardSummaryOut } from './dashboard.service'
export type {
  CategoryPreviewOut,
  CategoryUpdateIn,
  CategoryUpdateOut,
  ProductIn,
  SupplierIn,
} from './master.service'
export type {
  InventoryItemOut,
  MovementOut,
  ForecastDetailOut,
  SupplierOptionOut,
  InventoryDetailOut,
  SalesDailyPoint,
  StockCountOut,
  StockCountItemOut,
  StockCountSubmitOut,
} from './inventory.service'
export type {
  AgentRunCreateIn,
  AgentRunCreateOut,
  AgentRunOut,
  AgentOut,
  DivisionReportOut,
  RunDivisionsOut,
  FieldTaskOut,
  CompleteTaskOut,
  NotificationOut,
  BriefTelegramOut,
  SimulateScenarioOut,
  ResetSeedOut,
  FastForwardOut,
} from './agent.service'
export type { ApprovalOut, ApprovalDecisionOut, ApprovalStatus } from './approvals.service'
export type {
  PurchaseRequisitionOut,
  PurchaseOrderOut,
  PurchaseOrderItemOut,
  PurchaseOrderEventOut,
  PurchaseOrderDetailOut,
  GoodsReceiptIn,
  GoodsReceiptOut,
  SupplierWebhookIn,
  SupplierWebhookOut,
} from './procurement.service'
export type {
  TransferOut,
  TransferItemOut,
  DispatchTransferOut,
  ReceiveTransferOut,
} from './transfers.service'
export type { AuditLogOut } from './audit.service'
export type { TelegramLogOut, TelegramSettingsOut } from './telegram.service'
