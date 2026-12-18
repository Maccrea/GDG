import { create } from 'zustand'

type UiState = {
  branch: string
  search: string
  activeRunId: string | null
  evidenceOpen: boolean
  setBranch: (branch: string) => void
  setSearch: (search: string) => void
  setActiveRunId: (id: string | null) => void
  setEvidenceOpen: (open: boolean) => void
}

export const useUiStore = create<UiState>((set) => ({
  branch: 'Semua cabang',
  search: '',
  activeRunId: null,
  evidenceOpen: false,
  setBranch: (branch) => set({ branch }),
  setSearch: (search) => set({ search }),
  setActiveRunId: (activeRunId) => set({ activeRunId }),
  setEvidenceOpen: (evidenceOpen) => set({ evidenceOpen }),
}))