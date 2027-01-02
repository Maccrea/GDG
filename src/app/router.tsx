import { createHashRouter, Navigate, type RouteObject } from 'react-router'
import App from '../App'
import { ProtectedRoute } from './ProtectedRoute'
import { RequirePage, type PageKey } from './RequirePage' 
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
import { BriefPage } from '../features/brief/BriefPage'

const guard = (page: PageKey, ...children: RouteObject[]): RouteObject => ({
  element: <RequirePage page={page} />,
  children,
})

export const router = createHashRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <App />,
        children: [
          { index: true, element: <CommandCenterPage /> },
          guard('office', { path: 'ai-office', element: <OfficePage /> }),
          { path: 'inventory', element: <InventoryPage /> },
          guard('brief', { path: 'brief', element: <BriefPage /> }),
          guard('approvals', { path: 'approvals', element: <ApprovalsPage /> }),
          guard(
            'procurement',
            { path: 'procurement', element: <ProcurementPage /> },
            { path: 'procurement/pos/:id', element: <PoDetailPage /> },
          ),
          guard('transfers', { path: 'transfers', element: <TransfersPage /> }),
          guard(
            'history',
            { path: 'runs', element: <RunsHistoryPage /> },
            { path: 'audit-logs', element: <AuditLogsPage /> },
          ),
          guard('master', { path: 'master', element: <MasterDataPage /> }),
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])