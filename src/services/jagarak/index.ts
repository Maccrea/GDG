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
} from './inventory.service'
export type {
  AgentRunCreateIn,
  AgentRunCreateOut,
  AgentRunOut,
  DivisionReportOut,
  RunDivisionsOut,
  FieldTaskOut,
  CompleteTaskOut,
  NotificationOut,
  BriefTelegramOut,
  SimulateScenarioOut,
  ResetSeedOut,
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
