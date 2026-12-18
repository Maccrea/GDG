import { RotateCcw, Zap } from 'lucide-react'

const scenarios = ['Demand spike', 'Supplier delay', 'Short delivery']

export function DemoControlBar({
  selected, onSelect, onReset,
}: {
  selected: string
  onSelect: (scenario: string) => void
  onReset: () => void
}) {
  return (
    <div className="demo-toolbar">
      <div className="demo-title"><span><Zap size={14} /></span><div><b>Simulasi</b><small>Mode demo aktif</small></div></div>
      <div className="scenario-buttons">
        {scenarios.map((scenario) => <button className={selected === scenario ? 'scenario-selected' : ''} key={scenario} onClick={() => onSelect(scenario)}>{scenario}</button>)}
      </div>
      <button className="reset-button" onClick={onReset}><RotateCcw size={12} /> Reset</button>
    </div>
  )
}