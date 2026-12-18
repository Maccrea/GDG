export const stockStatuses = ['ok', 'low', 'critical', 'stockout', 'overstock'] as const
export type StockStatus = (typeof stockStatuses)[number]

export const approvalStatuses = ['pending', 'approved', 'modified', 'rejected', 'expired'] as const
export type ApprovalStatus = (typeof approvalStatuses)[number]

export const transferStatuses = [
  'proposed',
  'approved',
  'picking',
  'packed',
  'in_transit',
  'received',
  'cancelled',
] as const
export type TransferStatus = (typeof transferStatuses)[number]

export const actionTypes = ['purchase_order', 'stock_transfer'] as const
export type ActionType = (typeof actionTypes)[number]

export type UserRole = 'ops_manager' | 'owner'
export type RunTrigger = 'manual' | 'scheduled' | 'simulation'
export type MovementType = 'inbound' | 'outbound' | 'transfer_in' | 'transfer_out' | 'adjustment'