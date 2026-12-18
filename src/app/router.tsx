import { createHashRouter, Navigate } from 'react-router'
import App from '../App'
import { ProtectedRoute } from './ProtectedRoute'
import { LoginPage } from '../features/auth/LoginPage'
import { CommandCenterPage } from '../features/command-center/CommandCenterPage'
import { OfficePage } from '../features/office/OfficePage'
import { ApprovalsPage } from '../features/approvals/ApprovalsPage'
import { InventoryPage } from '../features/inventory/InventoryPage'
import { ProcurementPage } from '../features/procurement/ProcurementPage'
import { PoDetailPage } from '../features/procurement/PoDetailPage'
import { TransfersPage } from '../features/transfers/TransfersPage'
import { RunsHistoryPage } from '../features/runs-history/RunsHistoryPage'
import { AuditLogsPage } from '../features/runs-history/AuditLogsPage'
import { MasterDataPage } from '../features/master-data/MasterDataPage'

export const router = createHashRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <ProtectedRoute />,
    children: [{
      element: <App />,
      children: [
        { index: true, element: <CommandCenterPage /> },
        { path: 'ai-office', element: <OfficePage /> },
        { path: 'approvals', element: <ApprovalsPage /> },
        { path: 'inventory', element: <InventoryPage /> },
        { path: 'procurement', element: <ProcurementPage /> },
        { path: 'procurement/pos/:id', element: <PoDetailPage /> },
        { path: 'transfers', element: <TransfersPage /> },
        { path: 'runs', element: <RunsHistoryPage /> },
        { path: 'audit-logs', element: <AuditLogsPage /> },
        { path: 'master', element: <MasterDataPage /> },
      ],
    }],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])