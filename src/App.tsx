import { useMemo, useRef, useState, type ReactElement } from 'react'
import './App.css'
import {
  calculateFrame,
  CATEGORY_LABELS,
  DEFAULT_DESIGN,
  loadDesign,
  MAX_ROOF_SLOPE_PERCENT,
  MIN_ROOF_SLOPE_PERCENT,
  MIN_RECOMMENDED_ROOF_SLOPE_PERCENT,
  parseDesignJson,
  roofRiseForDesign,
  saveDesign,
  serializeDesignJson,
  STOCK_LENGTHS,
  STOCK_SECTIONS,
  validateDesign,
  WALL_IDS,
  WALL_LABELS,
  WALL_THICKNESSES,
  wallSectionForThickness,
  type FrameResult,
  type Opening,
  type ShedDesign,
  type StockCategory,
  type ViewMode,
  type WallId,
} from './model'
import { buildCollada, buildDxf, downloadFile, fileBaseName } from './export'

const categories: StockCategory[] = ['floor', 'wall', 'roof']
const categoryDetails: Record<StockCategory, string> = {
  floor: 'Joists & rims',
  wall: 'Studs & plates',
  roof: 'Mono rafters',
}
const wallTitles: Record<WallId, string> = {
  front: 'Front wall',
  back: 'Back wall',
  left: 'Left end',
  right: 'Right end',
}
const viewTitles: Record<ViewMode, string> = {
  roof: 'Roof plan',
  floor: 'Floor plan',
  front: 'Front wall',
  back: 'Back wall',
  left: 'Left end',
  right: 'Right end',
}
const viewModes: ViewMode[] = ['roof', 'floor', 'front', 'back', 'left', 'right']
const wallThicknessOptions = WALL_THICKNESSES.flatMap((thickness) => {
  const section = wallSectionForThickness(thickness)
  return section ? [{ thickness, section }] : []
})

function readInitialDesign(): { design: ShedDesign; issue: string } {
  try {
    return { design: loadDesign(), issue: '' }
  } catch (error) {
    return {
      design: DEFAULT_DESIGN,
      issue: error instanceof Error ? error.message : 'The saved design could not be loaded.',
    }
  }
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 50,
  suffix = 'mm',
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
}) {
  return (
    <label className="number-field">
      <span>{label}</span>
      <span className="number-input-wrap">
        <input
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span className="input-suffix">{suffix}</span>
      </span>
    </label>
  )
}

export function PlanDrawing({ design, viewMode, result }: { design: ShedDesign; viewMode: ViewMode; result: FrameResult }) {
  const roofRise = roofRiseForDesign(design)
  const markFor = (label: string, category: StockCategory, length?: number) => (
    result.cutGroups.find((group) => (
      group.label === label
      && group.category === category
      && (length === undefined || group.length === Math.round(length))
    ))?.mark ?? ''
  )
  const markTag = (mark: string, x: number, y: number, key: string) => mark ? (
    <g key={key} className="drawing-mark">
      <rect x={x - 20} y={y - 10} width="40" height="20" rx="6" />
      <text x={x} y={y + 3} textAnchor="middle">{mark}</text>
    </g>
  ) : null
  const sharedBackground = (
    <>
      <defs>
        <pattern id="drawing-grid" width="18" height="18" patternUnits="userSpaceOnUse">
          <path d="M 18 0 L 0 0 0 18" fill="none" stroke="#edf0eb" strokeWidth="1" />
        </pattern>
      </defs>
      <rect x="16" y="16" width="618" height="378" rx="14" fill="url(#drawing-grid)" />
    </>
  )

  if (viewMode === 'roof' || viewMode === 'floor') {
    const plotWidth = 470
    const plotHeight = 235
    const scale = Math.min(plotWidth / design.length, plotHeight / design.width)
    const width = design.length * scale
    const height = design.width * scale
    const x = 90 + (plotWidth - width) / 2
    const y = 81 + (plotHeight - height) / 2
    const wallInset = design.wallThickness * scale
    const overhangX = design.overhang * scale
    const overhangY = design.overhang * scale
    const frontY = y + height
    const rafterSpan = design.length + design.overhang * 2
    const rafterDivisions = Math.ceil(rafterSpan / design.spacing)
    const rafterPositions = Array.from({ length: rafterDivisions + 1 }, (_, index) => (rafterSpan * index) / rafterDivisions)
    const floorDivisions = Math.ceil(design.length / design.spacing)
    const floorPositions = Array.from({ length: Math.max(0, floorDivisions - 1) }, (_, index) => (design.length * (index + 1)) / floorDivisions)
    const wallEndSpan = design.width - 2 * design.wallThickness
    const wallEndRise = roofRise * wallEndSpan / design.width
    const endPlateLength = Math.hypot(wallEndSpan, wallEndRise)
    const rafterSlopeLength = Math.hypot(design.width, roofRise)
    const rafterLength = rafterSlopeLength + design.overhang * 2 * rafterSlopeLength / design.width
    const openingLine = (opening: Opening) => {
      const axisStart = opening.x * scale
      const axisEnd = (opening.x + opening.width) * scale
      const color = opening.kind === 'door' ? '#ce865c' : '#81a9b5'
      const line = opening.wall === 'front'
        ? { x1: x + axisStart, y1: frontY, x2: x + axisEnd, y2: frontY, labelX: x + (axisStart + axisEnd) / 2, labelY: frontY + 15 }
        : opening.wall === 'back'
          ? { x1: x + axisStart, y1: y, x2: x + axisEnd, y2: y, labelX: x + (axisStart + axisEnd) / 2, labelY: y - 15 }
          : opening.wall === 'left'
            ? { x1: x, y1: y + wallInset + axisStart, x2: x, y2: y + wallInset + axisEnd, labelX: x - 18, labelY: y + wallInset + (axisStart + axisEnd) / 2 }
            : { x1: x + width, y1: y + wallInset + axisStart, x2: x + width, y2: y + wallInset + axisEnd, labelX: x + width + 18, labelY: y + wallInset + (axisStart + axisEnd) / 2 }
      const headerLabel = `${wallTitles[opening.wall]} ${opening.kind} header`
      return (
        <g key={opening.id}>
          <line x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke="#fff" strokeWidth="8" />
          <line x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke={color} strokeWidth="4" />
          {markTag(markFor(headerLabel, 'wall', opening.width), line.labelX, line.labelY, `${opening.id}-mark`)}
        </g>
      )
    }

    return (
      <svg className="plan-svg" viewBox="0 0 650 410" role="img" aria-label={`${viewTitles[viewMode]} showing wall footprint and numbered framing members`}>
        {sharedBackground}
        <text x="34" y="42" className="drawing-label">{viewMode === 'roof' ? 'ROOF PLAN · WALLS SHOWN BELOW EAVES' : 'FLOOR PLAN · WALLS AND JOISTS'}</text>
        {viewMode === 'roof' && (
          <>
            <rect x={x - overhangX} y={y - overhangY} width={width + overhangX * 2} height={height + overhangY * 2} fill="#f3f5ef" stroke="#bdc7ba" strokeDasharray="5 6" strokeWidth="1.5" />
            <rect x={x} y={y} width={width} height={height} fill="#e1e9df" />
            <rect x={x + wallInset} y={y + wallInset} width={width - wallInset * 2} height={height - wallInset * 2} fill="#fff" />
            {rafterPositions.map((position, index) => {
              const lineX = x - overhangX + position * scale
              return <line key={`rafter-${index}`} x1={lineX} y1={y - overhangY} x2={lineX} y2={frontY + overhangY} stroke="#8aa18e" strokeWidth={index === 0 || index === rafterPositions.length - 1 ? 2.5 : 1.5} />
            })}
            {markTag(markFor('Mono-pitch rafter', 'roof', rafterLength), x + width / 2, y + height / 2, 'rafter-mark')}
            {markTag(markFor('Front wall top plate', 'wall', design.length), x + width / 2, frontY + 16, 'front-plate-mark')}
            {markTag(markFor('Back wall top plate', 'wall', design.length), x + width / 2, y - 16, 'back-plate-mark')}
            {markTag(markFor('Left end top plate', 'wall', endPlateLength), x - 20, y + height / 2, 'left-plate-mark')}
            {markTag(markFor('Right end top plate', 'wall', endPlateLength), x + width + 20, y + height / 2, 'right-plate-mark')}
          </>
        )}
        {viewMode === 'floor' && (
          <>
            <rect x={x} y={y} width={width} height={height} fill="#e1e9df" />
            <rect x={x + wallInset} y={y + wallInset} width={width - wallInset * 2} height={height - wallInset * 2} fill="#f5f6f1" />
            {floorPositions.map((position, index) => (
              <line key={`joist-${index}`} x1={x + position * scale} y1={y} x2={x + position * scale} y2={frontY} stroke="#8aa18e" strokeWidth="2" />
            ))}
            {markTag(markFor('Floor joist', 'floor', design.width), x + width / 2, y + height / 2, 'joist-mark')}
            {markTag(markFor('Long rim board', 'floor', design.length), x + width / 2, frontY + 15, 'long-rim-mark')}
            {markTag(markFor('End rim board', 'floor', design.width), x - 20, y + height / 2, 'end-rim-mark')}
          </>
        )}
        <rect x={x} y={y} width={width} height={height} fill="none" stroke="#31594a" strokeWidth="3" />
        <rect x={x + wallInset} y={y + wallInset} width={width - wallInset * 2} height={height - wallInset * 2} fill="none" stroke="#91a390" strokeWidth="1.5" />
        {design.openings.map(openingLine)}
        <text x={x + width / 2} y={y - 10} textAnchor="middle" className="dimension-label">{design.length} mm · wall outside</text>
        <text x={x - 12} y={y + height / 2} textAnchor="middle" transform={`rotate(-90 ${x - 12} ${y + height / 2})`} className="dimension-label">{design.width} mm · wall outside</text>
        <text x="34" y="365" className="drawing-note">
          Wall outside: {design.length} × {design.width} mm · wall thickness: {design.wallThickness} mm · roof overall: {design.length + design.overhang * 2} × {design.width + design.overhang * 2} mm
        </text>
        <text x="34" y="382" className="drawing-note">Number tags match the timber and cutting list.</text>
      </svg>
    )
  }

  const isLongWall = viewMode === 'front' || viewMode === 'back'
  const span = isLongWall ? design.length : design.width - 2 * design.wallThickness
  const wallTitle = wallTitles[viewMode]
  const lowWallHeight = viewMode === 'front' ? design.wallHeight : viewMode === 'back' ? design.wallHeight + roofRise : design.wallHeight
  const heightAt = (position: number) => isLongWall
    ? lowWallHeight
    : design.wallHeight + (roofRise * (design.wallThickness + position)) / design.width
  const maximumHeight = isLongWall ? lowWallHeight : heightAt(span)
  const elevationScale = Math.min(490 / span, 235 / maximumHeight)
  const wallWidth = span * elevationScale
  const wallX = (650 - wallWidth) / 2
  const baseY = 325
  const divisions = Math.ceil(span / design.spacing)
  const stations = Array.from({ length: divisions + 1 }, (_, index) => (span * index) / divisions)
  const wallOpenings = design.openings.filter((opening) => opening.wall === viewMode)
  const wallBottomLabel = `${wallTitle} bottom plate`
  const wallTopLabel = `${wallTitle} top plate`
  const wallTopLength = isLongWall ? span : Math.hypot(span, roofRise * span / design.width)
  const shownMarks = new Set<string>()
  const topPoint = (position: number) => baseY - heightAt(position) * elevationScale
  const wallPolygon = isLongWall
    ? `M ${wallX} ${topPoint(0)} L ${wallX + wallWidth} ${topPoint(span)} L ${wallX + wallWidth} ${baseY} L ${wallX} ${baseY} Z`
    : `M ${wallX} ${topPoint(0)} L ${wallX + wallWidth} ${topPoint(span)} L ${wallX + wallWidth} ${baseY} L ${wallX} ${baseY} Z`
  const singleTag = (mark: string, x: number, y: number, key: string) => {
    if (!mark || shownMarks.has(mark)) return null
    shownMarks.add(mark)
    return markTag(mark, x, y, key)
  }
  const bottomSegments: Array<{ start: number; end: number }> = []
  let segmentStart = 0
  for (const opening of wallOpenings.filter((item) => item.kind === 'door').sort((a, b) => a.x - b.x)) {
    if (opening.x > segmentStart) bottomSegments.push({ start: segmentStart, end: opening.x })
    segmentStart = opening.x + opening.width
  }
  if (segmentStart < span) bottomSegments.push({ start: segmentStart, end: span })
  if (wallOpenings.every((opening) => opening.kind !== 'door')) bottomSegments.push({ start: 0, end: span })

  return (
    <svg className="plan-svg" viewBox="0 0 650 410" role="img" aria-label={`${viewTitles[viewMode]} framed wall elevation with numbered members`}>
      {sharedBackground}
      <text x="34" y="42" className="drawing-label">{wallTitle.toUpperCase()} · FRAMING ELEVATION</text>
      <path d={wallPolygon} fill="#f3f5ef" stroke="#31594a" strokeWidth="3" />
      {stations.map((position, index) => {
        if (wallOpenings.some((opening) => position >= opening.x && position <= opening.x + opening.width)) return null
        const studX = wallX + position * elevationScale
        const studTop = topPoint(position)
        const mark = markFor(`${wallTitle} stud`, 'wall', heightAt(position))
        return (
          <g key={`stud-${index}`}>
            <line x1={studX} y1={studTop} x2={studX} y2={baseY} stroke="#8aa18e" strokeWidth="2" />
            {singleTag(mark, studX, (studTop + baseY) / 2, `stud-mark-${index}`)}
          </g>
        )
      })}
      {bottomSegments.map((segment, index) => {
        const segmentLength = segment.end - segment.start
        const mark = markFor(wallBottomLabel, 'wall', segmentLength)
        return (
          <g key={`bottom-${index}`}>
            <line x1={wallX + segment.start * elevationScale} y1={baseY} x2={wallX + segment.end * elevationScale} y2={baseY} stroke="#31594a" strokeWidth="5" />
            {singleTag(mark, wallX + (segment.start + segment.end) * elevationScale / 2, baseY + 13, `bottom-mark-${index}`)}
          </g>
        )
      })}
      <line x1={wallX} y1={topPoint(0)} x2={wallX + wallWidth} y2={topPoint(span)} stroke="#31594a" strokeWidth="5" />
      {singleTag(markFor(wallTopLabel, 'wall', wallTopLength), wallX + wallWidth / 2, topPoint(span / 2) - 13, 'top-plate-mark')}
      {wallOpenings.map((opening) => {
        const openX = wallX + opening.x * elevationScale
        const openWidth = opening.width * elevationScale
        const openTop = baseY - (opening.sill + opening.height) * elevationScale
        const openBottom = baseY - opening.sill * elevationScale
        const openingName = opening.kind === 'door' ? 'door' : 'window'
        const header = `${wallTitle} ${openingName} header`
        const king = `${wallTitle} ${opening.kind === 'door' ? 'Door' : 'Window'} king stud`
        const jack = `${wallTitle} ${opening.kind === 'door' ? 'Door' : 'Window'} jack stud`
        const color = opening.kind === 'door' ? '#ce865c' : '#81a9b5'
        const openingHeight = heightAt(opening.x)
        const openingEndHeight = heightAt(opening.x + opening.width)
        const cripples: ReactElement[] = []
        if (opening.sill > 0) {
          const crippleMark = markFor(`${wallTitle} window sill cripple`, 'wall', opening.sill)
          cripples.push(<g key="sill-cripples"><line x1={openX + 4} y1={baseY - opening.sill * elevationScale} x2={openX + 4} y2={baseY} stroke="#a9b89f" strokeWidth="2" /><line x1={openX + openWidth - 4} y1={baseY - opening.sill * elevationScale} x2={openX + openWidth - 4} y2={baseY} stroke="#a9b89f" strokeWidth="2" />{singleTag(crippleMark, openX + openWidth / 2, baseY - opening.sill * elevationScale / 2, `${opening.id}-sill-cripple`)}</g>)
        }
        const leftCrippleLength = openingHeight - opening.sill - opening.height
        const rightCrippleLength = openingEndHeight - opening.sill - opening.height
        if (leftCrippleLength > 0 || rightCrippleLength > 0) {
          cripples.push(
            <g key="header-cripples">
              {leftCrippleLength > 0 && <line x1={openX + 4} y1={topPoint(opening.x)} x2={openX + 4} y2={openTop} stroke="#a9b89f" strokeWidth="2" />}
              {rightCrippleLength > 0 && <line x1={openX + openWidth - 4} y1={topPoint(opening.x + opening.width)} x2={openX + openWidth - 4} y2={openTop} stroke="#a9b89f" strokeWidth="2" />}
              {singleTag(markFor(`${wallTitle} ${openingName} header cripple`, 'wall', leftCrippleLength), openX + 15, (topPoint(opening.x) + openTop) / 2, `${opening.id}-left-header-cripple`)}
              {singleTag(markFor(`${wallTitle} ${openingName} header cripple`, 'wall', rightCrippleLength), openX + openWidth - 15, (topPoint(opening.x + opening.width) + openTop) / 2, `${opening.id}-right-header-cripple`)}
            </g>,
          )
        }
        return (
          <g key={opening.id}>
            <rect x={openX} y={openTop} width={openWidth} height={openBottom - openTop} fill="#fff" stroke={color} strokeWidth="2" />
            <line x1={openX} y1={topPoint(opening.x)} x2={openX} y2={baseY} stroke={color} strokeWidth="3" />
            <line x1={openX + openWidth} y1={topPoint(opening.x)} x2={openX + openWidth} y2={baseY} stroke={color} strokeWidth="3" />
            <line x1={openX + 4} y1={openTop} x2={openX + 4} y2={baseY} stroke="#b88c69" strokeWidth="2" />
            <line x1={openX + openWidth - 4} y1={openTop} x2={openX + openWidth - 4} y2={baseY} stroke="#b88c69" strokeWidth="2" />
            <line x1={openX} y1={openTop} x2={openX + openWidth} y2={openTop} stroke="#31594a" strokeWidth="4" />
            {opening.kind === 'window' && <line x1={openX} y1={openBottom} x2={openX + openWidth} y2={openBottom} stroke="#31594a" strokeWidth="3" />}
            {singleTag(markFor(king, 'wall', openingHeight), openX - 20, (topPoint(opening.x) + baseY) / 2, `${opening.id}-left-king`)}
            {singleTag(markFor(king, 'wall', openingEndHeight), openX + openWidth + 20, (topPoint(opening.x + opening.width) + baseY) / 2, `${opening.id}-right-king`)}
            {singleTag(markFor(jack, 'wall', opening.sill + opening.height), openX + 20, (openTop + baseY) / 2, `${opening.id}-jack`)}
            {singleTag(markFor(header, 'wall', opening.width), openX + openWidth / 2, openTop - 12, `${opening.id}-header`)}
            {opening.kind === 'window' && singleTag(markFor(`${wallTitle} window sill`, 'wall', opening.width), openX + openWidth / 2, openBottom + 12, `${opening.id}-sill`)}
            {cripples}
          </g>
        )
      })}
      <text x={wallX + wallWidth / 2} y="357" textAnchor="middle" className="dimension-label">{isLongWall ? `${span} mm · wall outside` : `${span} mm · clear between long walls`}</text>
      <text x="34" y="382" className="drawing-note">Wall openings are positioned from the {isLongWall ? 'left corner' : 'inside face of the front wall'} · tags match the cut list.</text>
    </svg>
  )
}

function StatCard({ value, label, icon }: { value: string; label: string; icon: string }) {
  return (
    <div className="stat-card">
      <span className="stat-icon" aria-hidden="true">{icon}</span>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  )
}

function downloadCutList(result: FrameResult, name: string) {
  const rows = [
    ['Mark', 'Category', 'Section (mm)', 'Cut length (mm)', 'Quantity', 'Member'],
    ...result.cutGroups.map((group) => [
      group.mark,
      CATEGORY_LABELS[group.category],
      group.section,
      String(Math.round(group.length)),
      String(group.quantity),
      group.label,
    ]),
  ]
  const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\r\n')
  downloadFile(`${fileBaseName(name)}-cut-list.csv`, csv, 'text/csv;charset=utf-8')
}

function PrintDocument({ design, result }: { design: ShedDesign; result: FrameResult }) {
  return (
    <article className="print-document">
      <header className="print-header">
        <div><p>FRAMEPLAN · TIMBER SHED PLANNER</p><h1>{design.name}</h1></div>
        <p>Wall outside dimensions: {design.length} × {design.width} mm<br />Wall thickness: {design.wallThickness} mm<br />Roof overhang: {design.overhang} mm each side</p>
      </header>
      <h2>Framing drawings</h2>
      <div className="print-drawing-grid">
        {viewModes.map((view) => (
          <section className="print-drawing" key={view}>
            <h3>{viewTitles[view]}</h3>
            <PlanDrawing design={design} viewMode={view} result={result} />
          </section>
        ))}
      </div>
      <section className="print-list-section">
        <h2>Numbered timber and cutting list</h2>
        <table className="print-table">
          <thead><tr><th>Mark</th><th>Member</th><th>Section</th><th>Cut length</th><th>Qty</th><th>Stock</th></tr></thead>
          <tbody>{result.cutGroups.map((group) => (
            <tr key={group.mark}>
              <td><strong>{group.mark}</strong></td>
              <td>{group.label}</td>
              <td>{group.section}</td>
              <td>{group.length} mm</td>
              <td>{group.quantity}</td>
              <td>{design.stock[group.category].length} mm</td>
            </tr>
          ))}</tbody>
        </table>
      </section>
      <section className="print-list-section">
        <h2>Board-by-board cutting instructions</h2>
        <table className="print-table">
          <thead><tr><th>Board</th><th>Category / stock</th><th>Marks and cuts</th><th>Offcut</th></tr></thead>
          <tbody>{result.boards.map((board, index) => (
            <tr key={`${board.category}-${index}`}>
              <td>{index + 1}</td>
              <td>{CATEGORY_LABELS[board.category]} · {board.section} · {board.stockLength} mm</td>
              <td>{board.cuts.map((cut) => `${cut.mark} ${Math.round(cut.length)} mm ${cut.label.toLowerCase()}`).join(' + ')}</td>
              <td>{Math.round(board.offcut)} mm</td>
            </tr>
          ))}</tbody>
        </table>
      </section>
      <footer className="print-safety"><strong>Planning aid only.</strong> Member capacity, connections, loads, foundations, and local building-code requirements have not been verified. Have this design reviewed by a qualified professional before construction.</footer>
    </article>
  )
}

function App() {
  const [initialState] = useState(readInitialDesign)
  const [design, setDesign] = useState<ShedDesign>(initialState.design)
  const [viewMode, setViewMode] = useState<ViewMode>('roof')
  const [saveMessage, setSaveMessage] = useState(initialState.issue || 'Changes save automatically')
  const [exportIssue, setExportIssue] = useState('')
  const importInput = useRef<HTMLInputElement>(null)

  const errors = useMemo(() => validateDesign(design), [design])
  const calculation = useMemo(() => {
    if (errors.length > 0) return { result: null, issue: '' }
    try {
      return { result: calculateFrame(design), issue: '' }
    } catch (error) {
      return { result: null, issue: error instanceof Error ? error.message : 'The frame could not be calculated.' }
    }
  }, [design, errors])
  const result = calculation.result

  const commitDesign = (nextDesign: ShedDesign) => {
    setDesign(nextDesign)
    if (validateDesign(nextDesign).length > 0) {
      setSaveMessage('Update the highlighted settings to save this design.')
      return
    }
    try {
      saveDesign(nextDesign)
      setSaveMessage('Saved in this browser')
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : 'Could not save this design.')
    }
  }

  const exportCadFile = (format: 'dxf' | 'dae') => {
    if (!result) return
    try {
      const baseName = fileBaseName(design.name)
      if (format === 'dxf') {
        downloadFile(`${baseName}-frameplan.dxf`, buildDxf(design, result), 'application/dxf')
      } else {
        downloadFile(`${baseName}-frameplan.dae`, buildCollada(design, result), 'model/vnd.collada+xml')
      }
      setExportIssue('')
    } catch (error) {
      setExportIssue(error instanceof Error ? error.message : 'The drawing export could not be created.')
    }
  }

  const exportSettings = () => {
    try {
      downloadFile(`${fileBaseName(design.name)}-settings.json`, serializeDesignJson(design), 'application/json;charset=utf-8')
      setExportIssue('')
    } catch (error) {
      setExportIssue(error instanceof Error ? error.message : 'The settings export could not be created.')
    }
  }

  const importSettings = async (file: File) => {
    try {
      const importedDesign = parseDesignJson(await file.text())
      commitDesign(importedDesign)
      setExportIssue('')
    } catch (error) {
      setExportIssue(error instanceof Error ? `Settings import failed: ${error.message}` : 'The settings file could not be imported.')
    }
  }

  const stockCount = result?.boards.length ?? 0
  const area = (design.length * design.width) / 1_000_000
  const roofRise = roofRiseForDesign(design)
  const minimumRecommendedRoofRise = design.width * MIN_RECOMMENDED_ROOF_SLOPE_PERCENT / 100
  const update = <K extends keyof ShedDesign>(key: K, value: ShedDesign[K]) => {
    commitDesign({ ...design, [key]: value })
  }

  const updateStock = (category: StockCategory, field: 'section' | 'length', value: string | number) => {
    commitDesign({
      ...design,
      stock: {
        ...design.stock,
        [category]: { ...design.stock[category], [field]: value },
      },
    })
  }

  const updateWallThickness = (thickness: number) => {
    const section = wallSectionForThickness(thickness)
    if (!section) {
      setSaveMessage('No wall timber section matches that thickness.')
      return
    }
    commitDesign({
      ...design,
      wallThickness: thickness,
      stock: { ...design.stock, wall: { ...design.stock.wall, section } },
    })
  }

  const updateOpening = (id: string, changes: Partial<Opening>) => {
    commitDesign({
      ...design,
      openings: design.openings.map((opening) => opening.id === id ? { ...opening, ...changes } : opening),
    })
  }

  const addOpening = () => {
    const nextX = Math.max(0, design.length - 900)
    commitDesign({
      ...design,
      openings: [
        ...design.openings,
        { id: `opening-${Date.now()}`, kind: 'window', wall: 'front', x: nextX, width: 600, height: 600, sill: 900 },
      ],
    })
  }

  const removeOpening = (id: string) => {
    commitDesign({ ...design, openings: design.openings.filter((opening) => opening.id !== id) })
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Frameplan home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 34 34" fill="none">
              <path d="M6 27V11l11-6 11 6v16M11 27V14l6-3 6 3v13M3 27h28M17 11v16" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            </svg>
          </span>
          <span>frameplan<span className="brand-period">.</span></span>
        </a>
        <div className="topbar-right">
          <span className="project-type"><span className="status-dot" /> SHED PLANNER</span>
          <span className="save-status">{saveMessage}</span>
          <details className="export-menu">
            <summary className="quiet-button export-button">Export files <span aria-hidden="true">⌄</span></summary>
            <div className="export-menu-options">
              <button type="button" disabled={!result} onClick={(event) => {
                setExportIssue('')
                window.print()
                event.currentTarget.closest('details')?.removeAttribute('open')
              }}>PDF · Print / Save as PDF</button>
              <button type="button" disabled={!result} onClick={() => exportCadFile('dxf')}>AutoCAD · DXF</button>
              <button type="button" disabled={!result} onClick={() => exportCadFile('dae')}>SketchUp Pro · DAE</button>
              <button type="button" disabled={!result} onClick={(event) => {
                if (result) downloadCutList(result, design.name)
                event.currentTarget.closest('details')?.removeAttribute('open')
              }}>Cut list · CSV</button>
              <button type="button" disabled={errors.length > 0} onClick={(event) => {
                exportSettings()
                event.currentTarget.closest('details')?.removeAttribute('open')
              }}>Settings · JSON</button>
              <button type="button" onClick={() => importInput.current?.click()}>Import settings · JSON</button>
              <input
                ref={importInput}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) {
                    void importSettings(file)
                    event.currentTarget.closest('details')?.removeAttribute('open')
                  }
                  event.target.value = ''
                }}
              />
              <small>JSON contains project settings; importing replaces the current design. DXF / DAE are interchange formats, not native DWG / SKP files.</small>
            </div>
          </details>
        </div>
      </header>

      <main className="workspace">
        <aside className="settings-panel">
          <div className="sidebar-heading">
            <div>
              <span className="eyebrow">YOUR PROJECT</span>
              <h1>Build a shed</h1>
            </div>
            <span className="step-badge">01</span>
          </div>

          <label className="text-field">
            <span>Project name</span>
            <input value={design.name} onChange={(event) => update('name', event.target.value)} />
          </label>

          <section className="setting-section">
            <div className="section-title">
              <span className="section-icon">⌗</span>
              <div><h2>Footprint & height</h2><p>Exterior wall-face dimensions</p></div>
            </div>
            <div className="field-grid">
              <NumberField label="Wall length" value={design.length} min={1200} max={10000} onChange={(value) => update('length', value)} />
              <NumberField label="Wall width" value={design.width} min={1200} max={8000} onChange={(value) => update('width', value)} />
              <NumberField label="Low wall" value={design.wallHeight} min={1800} max={4000} onChange={(value) => update('wallHeight', value)} />
              <NumberField label="Roof slope" value={design.roofSlopePercent} min={MIN_ROOF_SLOPE_PERCENT} max={MAX_ROOF_SLOPE_PERCENT} step={0.1} suffix="%" onChange={(value) => update('roofSlopePercent', value)} />
            </div>
            <p className="field-hint">Slope sets a {Math.round(roofRise)} mm rise across the {design.width} mm width. Recommended minimum: {MIN_RECOMMENDED_ROOF_SLOPE_PERCENT}% ({Math.round(minimumRecommendedRoofRise)} mm rise); check the roofing manufacturer's requirements.</p>
          </section>

          <section className="setting-section">
            <div className="section-title">
              <span className="section-icon">↔</span>
              <div><h2>Framing layout</h2><p>Set maximum member spacing</p></div>
            </div>
            <div className="field-grid">
              <NumberField label="Max. spacing" value={design.spacing} min={200} max={1200} onChange={(value) => update('spacing', value)} />
              <NumberField label="Roof overhang" value={design.overhang} min={0} max={1000} onChange={(value) => update('overhang', value)} />
            </div>
          </section>

          <section className="setting-section stock-section">
            <div className="section-title">
              <span className="section-icon">▤</span>
              <div><h2>Your timber stock</h2><p>Wall thickness matches stud depth</p></div>
            </div>
            <div className="stock-list">
              {categories.map((category) => (
                <div className="stock-row" key={category}>
                  <div className="stock-category"><span className={`wood-swatch ${category}`} />{categoryDetails[category]}</div>
                  {category === 'wall' ? (
                    <select aria-label="Wall thickness; matching stud section" title={`Matching wall timber section: ${design.stock.wall.section}`} value={design.wallThickness} onChange={(event) => updateWallThickness(Number(event.target.value))}>
                      {wallThicknessOptions.map(({ thickness }) => <option key={thickness} value={thickness}>{thickness} mm</option>)}
                    </select>
                  ) : (
                    <select
                      aria-label={`${CATEGORY_LABELS[category]} timber section`}
                      value={design.stock[category].section}
                      onChange={(event) => updateStock(category, 'section', event.target.value)}
                    >
                      {STOCK_SECTIONS.map((section) => <option key={section} value={section}>{section}</option>)}
                    </select>
                  )}
                  <select
                    aria-label={`${CATEGORY_LABELS[category]} stock length`}
                    value={design.stock[category].length}
                    onChange={(event) => updateStock(category, 'length', Number(event.target.value))}
                  >
                    {STOCK_LENGTHS.map((length) => <option key={length} value={length}>{length} mm</option>)}
                  </select>
                </div>
              ))}
            </div>
          </section>

          <section className="setting-section opening-section">
            <div className="section-title opening-title">
              <span className="section-icon">▱</span>
              <div><h2>Wall openings</h2><p>Choose a wall and position each opening</p></div>
              <span className="opening-count">{design.openings.length}</span>
            </div>
            <div className="opening-list">
              {design.openings.map((opening, index) => (
                <article className="opening-card" key={opening.id}>
                  <div className="opening-card-top">
                    <span className={`opening-marker ${opening.kind}`} />
                    <strong>{opening.kind === 'door' ? 'Door' : 'Window'} {index + 1} · {WALL_LABELS[opening.wall]}</strong>
                    <button className="remove-button" type="button" aria-label={`Remove ${opening.kind} ${index + 1}`} onClick={() => removeOpening(opening.id)}>×</button>
                  </div>
                  <div className="opening-fields">
                    <label><span>Wall</span>
                      <select value={opening.wall} onChange={(event) => {
                        const selectedWall = WALL_IDS.find((wall) => wall === event.target.value)
                        if (selectedWall) updateOpening(opening.id, { wall: selectedWall })
                      }}>
                        {WALL_IDS.map((wall) => <option key={wall} value={wall}>{WALL_LABELS[wall]}</option>)}
                      </select>
                    </label>
                    <label><span>Type</span>
                      <select value={opening.kind} onChange={(event) => {
                        const kind: Opening['kind'] = event.target.value === 'door' ? 'door' : 'window'
                        updateOpening(opening.id, { kind, sill: kind === 'door' ? 0 : Math.max(opening.sill, 600) })
                      }}>
                        <option value="door">Door</option><option value="window">Window</option>
                      </select>
                    </label>
                    <label><span>{opening.wall === 'left' || opening.wall === 'right' ? 'From front wall inside face' : 'From left corner'}</span><input type="number" min="0" value={opening.x} onChange={(event) => updateOpening(opening.id, { x: Number(event.target.value) })} /></label>
                    <label><span>Width</span><input type="number" min="300" value={opening.width} onChange={(event) => updateOpening(opening.id, { width: Number(event.target.value) })} /></label>
                    <label><span>Height</span><input type="number" min="300" value={opening.height} onChange={(event) => updateOpening(opening.id, { height: Number(event.target.value) })} /></label>
                    {opening.kind === 'window' && <label><span>Sill height</span><input type="number" min="0" value={opening.sill} onChange={(event) => updateOpening(opening.id, { sill: Number(event.target.value) })} /></label>}
                  </div>
                </article>
              ))}
            </div>
            <button className="add-opening-button" type="button" disabled={design.openings.length >= 8} onClick={addOpening}>
              <span>+</span> Add an opening
            </button>
          </section>

          <div className="sidebar-footer">
            <button className="reset-button" type="button" onClick={() => commitDesign({ ...DEFAULT_DESIGN, stock: { ...DEFAULT_DESIGN.stock }, openings: DEFAULT_DESIGN.openings.map((opening) => ({ ...opening })) })}>
              <span aria-hidden="true">↺</span> Restore sample project
            </button>
            <p>Measurements in millimetres</p>
          </div>
        </aside>

        <section className="results-panel">
          <div className="results-heading">
            <div>
              <div className="breadcrumb"><span>Projects</span><b>/</b><strong>{design.name || 'Untitled project'}</strong></div>
              <h2>Frame overview</h2>
              <p>Your layout updates as you adjust the settings.</p>
            </div>
            <div className="design-badge"><span className="badge-icon">⌂</span><span>LEAN-TO SHED</span></div>
          </div>

          <div className="stats-row">
            <StatCard icon="▱" value={`${area.toFixed(1)} m²`} label="Floor area" />
            <StatCard icon="⌗" value={result ? String(result.members.length) : '—'} label="Framing cuts" />
            <StatCard icon="▤" value={result ? String(stockCount) : '—'} label="Stock boards" />
            <StatCard icon="◌" value={result ? `${(result.totalOffcut / 1000).toFixed(1)} m` : '—'} label="Total offcut" />
          </div>

          {(errors.length > 0 || calculation.issue) && (
            <div className="validation-alert" role="alert">
              <strong>Check your design</strong>
              <ul>{[...errors, ...(calculation.issue ? [calculation.issue] : [])].map((error) => <li key={error}>{error}</li>)}</ul>
            </div>
          )}

          <div className="planning-grid">
          <div className="drawing-card">
            <div className="card-heading">
              <div><h3>Plan drawing</h3><span>Automatic layout · not to scale for construction</span></div>
              <div className="view-switch">
                <select aria-label="Drawing view" value={viewMode} onChange={(event) => {
                  const selectedView = viewModes.find((view) => view === event.target.value)
                  if (selectedView) setViewMode(selectedView)
                }}>
                  {viewModes.map((view) => <option key={view} value={view}>{viewTitles[view]}</option>)}
                </select>
              </div>
            </div>
            <div className="drawing-stage">
              {result ? <PlanDrawing design={design} viewMode={viewMode} result={result} /> : <div className="drawing-error"><span>!</span><p>{calculation.issue || 'Resolve the settings below to generate your frame plan.'}</p></div>}
            </div>
            <div className="drawing-legend">
              <span><i className="legend-line joist" /> Framing members</span>
              <span><i className="legend-line opening-door" /> Door</span>
              <span><i className="legend-line opening-window" /> Window</span>
              <span className="drawing-scale"><b>F01</b> Example mark matches the cut list · max spacing {design.spacing} mm</span>
            </div>
          </div>

          <div className="materials-card">
            <div className="card-heading materials-heading">
              <div><h3>Timber & cutting list</h3><span>Cut lengths calculated from your framing layout</span></div>
              {result && <span className={`optimization-pill ${result.optimal ? 'verified' : 'limited'}`}><span />{result.optimal ? 'Minimum board count' : 'Best found'}</span>}
            </div>
            {result ? (
              <>
                <div className="material-summary">
                  {categories.map((category) => {
                    const categoryBoards = result.boards.filter((board) => board.category === category)
                    return (
                      <div className="material-total" key={category}>
                        <span className={`wood-swatch ${category}`} />
                        <span>{CATEGORY_LABELS[category]}</span>
                        <strong>{categoryBoards.length}</strong>
                        <small>boards</small>
                      </div>
                    )
                  })}
                </div>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Mark</th><th>Member</th><th>Section</th><th>Cut length</th><th>Qty</th><th>Stock</th></tr></thead>
                    <tbody>
                      {result.cutGroups.map((group) => (
                        <tr key={group.mark}>
                          <td><span className="mark-badge">{group.mark}</span></td>
                          <td><span className={`row-dot ${group.category}`} />{group.label}</td>
                          <td>{group.section}</td>
                          <td>{Math.round(group.length).toLocaleString()} mm</td>
                          <td><strong>{group.quantity}</strong></td>
                          <td>{design.stock[group.category].length.toLocaleString()} mm</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="cutting-detail">
                  <div className="cutting-detail-heading"><span className="cutting-icon">⌁</span><div><strong>Board-by-board cuts</strong><small>Grouped by stock category · offcuts shown for each board</small></div></div>
                  <div className="board-list">
                    {result.boards.map((board, index) => (
                      <div className="board-row" key={`${board.category}-${index}`}>
                        <span className={`board-tag ${board.category}`}>{CATEGORY_LABELS[board.category]}</span>
                        <span className="board-section">{board.section} · {board.stockLength} mm stock</span>
                        <span className="board-cuts">{board.cuts.map((cut) => `${cut.mark} ${Math.round(cut.length)} mm ${cut.label.toLowerCase()}`).join(' + ')}</span>
                        <span className="board-offcut">{Math.round(board.offcut)} mm offcut</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="safety-notice">
                  <span className="notice-icon" aria-hidden="true">!</span>
                  <p><strong>Planning aid, not structural approval.</strong> This layout does not verify member capacity, connections, wind/snow loads, foundations, or building-code requirements. Have your design reviewed by a qualified professional before building.</p>
                </div>
                {result.warnings.filter((warning) => !warning.startsWith('Planning aid')).map((warning) => <p className="optimization-warning" key={warning}>{warning}</p>)}
              </>
            ) : (
              <div className="empty-list">A valid framing and cutting list will appear when the inputs are corrected.</div>
            )}
          </div>
          </div>
          <footer className="page-footer"><span>FRAMEPLAN <b>·</b> METRIC SHED BUILDER</span><span>Designed for planning. Build with care.</span></footer>
          {exportIssue && <p className="export-error" role="alert">{exportIssue}</p>}
          {result && <PrintDocument design={design} result={result} />}
        </section>
      </main>
    </div>
  )
}

export default App
