export type StockCategory = 'floor' | 'wall' | 'roof'
export type OpeningKind = 'door' | 'window'
export type WallId = 'front' | 'back' | 'left' | 'right'
export type ViewMode = 'roof' | 'floor' | WallId

export interface Opening {
  id: string
  kind: OpeningKind
  wall: WallId
  x: number
  width: number
  height: number
  sill: number
}

export interface StockSpec {
  section: string
  length: number
}

export interface ShedDesign {
  name: string
  length: number
  width: number
  wallHeight: number
  wallThickness: number
  roofSlopePercent: number
  spacing: number
  overhang: number
  stock: Record<StockCategory, StockSpec>
  openings: Opening[]
}

export interface FrameMember {
  id: string
  category: StockCategory
  label: string
  length: number
  mark: string
}

export interface StockBoard {
  category: StockCategory
  section: string
  stockLength: number
  cuts: FrameMember[]
  offcut: number
}

export interface CutGroup {
  category: StockCategory
  section: string
  length: number
  quantity: number
  label: string
  mark: string
}

export interface FrameResult {
  members: FrameMember[]
  boards: StockBoard[]
  cutGroups: CutGroup[]
  warnings: string[]
  optimal: boolean
  totalOffcut: number
}

export const STOCK_SECTIONS = ['38 x 89', '38 x 140', '45 x 95', '45 x 145', '45 x 195']
export const WALL_THICKNESSES = [...new Set(STOCK_SECTIONS.map((section) => Number(section.split('x')[1].trim())))].sort((a, b) => a - b)
export const STOCK_LENGTHS = [2400, 3000, 3600, 4200, 4800, 5400, 6000]
export const MIN_ROOF_SLOPE_PERCENT = 0.1
export const MIN_RECOMMENDED_ROOF_SLOPE_PERCENT = 5
export const MAX_ROOF_SLOPE_PERCENT = 100
export const CATEGORY_LABELS: Record<StockCategory, string> = {
  floor: 'Floor',
  wall: 'Walls',
  roof: 'Roof',
}
export const WALL_LABELS: Record<WallId, string> = {
  front: 'Front (low wall)',
  back: 'Back (high wall)',
  left: 'Left end',
  right: 'Right end',
}
export const WALL_IDS: WallId[] = ['front', 'back', 'left', 'right']

export function wallSectionForThickness(thickness: number): string | undefined {
  return STOCK_SECTIONS.find((section) => Number(section.split('x')[1].trim()) === thickness)
}

export function wallSectionDepth(section: string): number | undefined {
  const depth = Number(section.split('x')[1]?.trim())
  return Number.isFinite(depth) ? depth : undefined
}

export function roofRiseForDesign(design: Pick<ShedDesign, 'width' | 'roofSlopePercent'>): number {
  return design.width * design.roofSlopePercent / 100
}

export const DEFAULT_DESIGN: ShedDesign = {
  name: 'Garden studio',
  length: 4800,
  width: 3600,
  wallHeight: 2400,
  wallThickness: 89,
  roofSlopePercent: 25,
  spacing: 600,
  overhang: 300,
  stock: {
    floor: { section: '45 x 145', length: 4800 },
    wall: { section: '38 x 89', length: 4800 },
    roof: { section: '45 x 145', length: 6000 },
  },
  openings: [
    { id: 'door-1', kind: 'door', wall: 'front', x: 1200, width: 900, height: 2100, sill: 0 },
    { id: 'window-1', kind: 'window', wall: 'front', x: 3000, width: 800, height: 800, sill: 1000 },
  ],
}

const STORAGE_KEY = 'frameplan.design.v1'
const CATEGORY_ORDER: StockCategory[] = ['floor', 'wall', 'roof']
const MAX_SEARCH_STATES = 75_000
const MAX_MEMBERS = 400

export function validateDesign(design: ShedDesign): string[] {
  const errors: string[] = []
  const checkRange = (label: string, value: number, min: number, max: number) => {
    if (!Number.isFinite(value) || value < min || value > max) {
      errors.push(`${label} must be between ${min} and ${max} mm.`)
    }
  }

  if (!design.name.trim()) errors.push('Enter a project name.')
  checkRange('Exterior wall length', design.length, 1200, 10000)
  checkRange('Exterior wall width', design.width, 1200, 8000)
  checkRange('Wall height', design.wallHeight, 1800, 4000)
  if (!WALL_THICKNESSES.includes(design.wallThickness)) {
    errors.push(`Wall thickness must match an available timber depth (${WALL_THICKNESSES.join(', ')} mm).`)
  }
  if (!Number.isFinite(design.roofSlopePercent)
    || design.roofSlopePercent < MIN_ROOF_SLOPE_PERCENT
    || design.roofSlopePercent > MAX_ROOF_SLOPE_PERCENT) {
    errors.push(`Roof slope must be between ${MIN_ROOF_SLOPE_PERCENT}% and ${MAX_ROOF_SLOPE_PERCENT}%.`)
  }
  checkRange('Maximum spacing', design.spacing, 200, 1200)
  checkRange('Overhang', design.overhang, 0, 1000)

  for (const category of CATEGORY_ORDER) {
    const spec = design.stock[category]
    if (!STOCK_SECTIONS.includes(spec.section)) {
      errors.push(`Choose a listed timber section for ${CATEGORY_LABELS[category].toLowerCase()}.`)
    }
    if (!STOCK_LENGTHS.includes(spec.length)) {
      errors.push(`Choose a listed stock length for ${CATEGORY_LABELS[category].toLowerCase()}.`)
    }
  }
  if (wallSectionDepth(design.stock.wall.section) !== design.wallThickness) {
    errors.push('Wall timber depth must match the selected wall thickness.')
  }

  if (design.openings.length > 8) errors.push('Use no more than eight openings across the shed walls.')
  const roofRise = roofRiseForDesign(design)
  for (const wall of WALL_IDS) {
    const wallOpenings = design.openings.filter((opening) => opening.wall === wall).sort((a, b) => a.x - b.x)
    const sideWall = wall === 'left' || wall === 'right'
    const wallSpan = sideWall ? design.width - design.wallThickness * 2 : design.length
    for (let index = 0; index < wallOpenings.length; index += 1) {
      const opening = wallOpenings[index]
      if (!Number.isFinite(opening.x) || opening.x < 0) {
        errors.push(`${WALL_LABELS[wall]} opening positions must be zero or greater.`)
      }
      checkRange('Opening width', opening.width, 300, 3000)
      checkRange('Opening height', opening.height, 300, 3000)
      checkRange('Window sill height', opening.sill, 0, 2500)
      if (opening.x + opening.width > wallSpan) {
        errors.push(`Each opening must fit within the ${WALL_LABELS[wall].toLowerCase()}.`)
      }
      const lowSideHeight = wall === 'front'
        ? design.wallHeight
        : wall === 'back'
          ? design.wallHeight + roofRise
          : design.wallHeight + (roofRise * (design.wallThickness + opening.x)) / design.width
      if (opening.sill + opening.height > lowSideHeight) {
        errors.push(`Each opening must fit below the top plate on the ${WALL_LABELS[wall].toLowerCase()}.`)
      }
      if (opening.kind === 'door' && opening.sill !== 0) {
        errors.push('Door openings must start at floor level.')
      }
      if (index > 0 && wallOpenings[index - 1].x + wallOpenings[index - 1].width > opening.x) {
        errors.push(`Openings on the ${WALL_LABELS[wall].toLowerCase()} cannot overlap.`)
      }
    }
  }
  if (design.openings.some((opening) => !WALL_IDS.includes(opening.wall))) {
    errors.push('Choose a valid wall for every opening.')
  }

  return [...new Set(errors)]
}

function evenlySpacedPositions(length: number, spacing: number): number[] {
  const divisions = Math.ceil(length / spacing)
  return Array.from({ length: divisions + 1 }, (_, index) => (length * index) / divisions)
}

function addMember(
  members: FrameMember[],
  category: StockCategory,
  label: string,
  length: number,
): void {
  members.push({ id: `${category}-${members.length + 1}`, category, label, length, mark: '' })
}

function generateMembers(design: ShedDesign): FrameMember[] {
  const members: FrameMember[] = []
  const { length, width, wallHeight, spacing, overhang } = design
  const roofRise = roofRiseForDesign(design)
  const floorStations = evenlySpacedPositions(length, spacing)
  const endWallSpan = width - design.wallThickness * 2
  const endWallRise = roofRise * endWallSpan / width
  const slopedWallLength = Math.hypot(endWallSpan, endWallRise)
  const walls: Array<{
    id: WallId
    title: string
    span: number
    topPlateLength: number
    heightAt: (position: number) => number
  }> = [
    { id: 'front', title: 'Front wall', span: length, topPlateLength: length, heightAt: () => wallHeight },
    { id: 'back', title: 'Back wall', span: length, topPlateLength: length, heightAt: () => wallHeight + roofRise },
    { id: 'left', title: 'Left end', span: endWallSpan, topPlateLength: slopedWallLength, heightAt: (position) => wallHeight + (roofRise * (design.wallThickness + position)) / width },
    { id: 'right', title: 'Right end', span: endWallSpan, topPlateLength: slopedWallLength, heightAt: (position) => wallHeight + (roofRise * (design.wallThickness + position)) / width },
  ]

  addMember(members, 'floor', 'Long rim board', length)
  addMember(members, 'floor', 'Long rim board', length)
  addMember(members, 'floor', 'End rim board', width)
  addMember(members, 'floor', 'End rim board', width)

  for (let index = 1; index < floorStations.length - 1; index += 1) {
    addMember(members, 'floor', 'Floor joist', width)
  }

  for (const wall of walls) {
    const wallOpenings = design.openings.filter((opening) => opening.wall === wall.id).sort((a, b) => a.x - b.x)
    const wallStations = evenlySpacedPositions(wall.span, spacing)
    const plateLabel = `${wall.title} bottom plate`
    const doorOpenings = wallOpenings.filter((opening) => opening.kind === 'door')
    let plateStart = 0
    for (const opening of doorOpenings) {
      if (opening.x > plateStart) addMember(members, 'wall', plateLabel, opening.x - plateStart)
      plateStart = opening.x + opening.width
    }
    if (plateStart < wall.span) addMember(members, 'wall', plateLabel, wall.span - plateStart)
    addMember(members, 'wall', `${wall.title} top plate`, wall.topPlateLength)
    addMember(members, 'wall', `${wall.title} top plate`, wall.topPlateLength)

    for (const position of wallStations) {
      if (wallOpenings.some((opening) => position >= opening.x && position <= opening.x + opening.width)) {
        continue
      }
      addMember(members, 'wall', `${wall.title} stud`, wall.heightAt(position))
    }

    for (const opening of wallOpenings) {
      const top = opening.sill + opening.height
      const name = opening.kind === 'door' ? 'Door' : 'Window'
      for (let side = 0; side < 2; side += 1) {
        const postPosition = opening.x + opening.width * side
        const sideHeight = wall.heightAt(postPosition)
        addMember(members, 'wall', `${wall.title} ${name} king stud`, sideHeight)
        addMember(members, 'wall', `${wall.title} ${name} jack stud`, top)
        if (opening.kind === 'window' && opening.sill > 0) {
          addMember(members, 'wall', `${wall.title} window sill cripple`, opening.sill)
        }
        if (top < sideHeight) {
          addMember(members, 'wall', `${wall.title} ${name.toLowerCase()} header cripple`, sideHeight - top)
        }
      }
      addMember(members, 'wall', `${wall.title} ${name.toLowerCase()} header`, opening.width)
      if (opening.kind === 'window') addMember(members, 'wall', `${wall.title} window sill`, opening.width)
    }
  }

  const rafterSlopeFactor = Math.hypot(width, roofRise) / width
  const rafterLength = Math.hypot(width, roofRise) + overhang * 2 * rafterSlopeFactor
  const rafterStations = evenlySpacedPositions(length + overhang * 2, spacing)
  for (const _position of rafterStations) {
    addMember(members, 'roof', 'Mono-pitch rafter', rafterLength)
  }

  const groupKeys = [...new Set(members.map((member) => `${member.category}|${member.label}|${Math.round(member.length)}`))]
    .sort((first, second) => {
      const [firstCategory, firstLabel, firstLength] = first.split('|')
      const [secondCategory, secondLabel, secondLength] = second.split('|')
      return CATEGORY_ORDER.indexOf(firstCategory as StockCategory) - CATEGORY_ORDER.indexOf(secondCategory as StockCategory)
        || firstLabel.localeCompare(secondLabel)
        || Number(secondLength) - Number(firstLength)
    })
  const markByGroup = new Map<string, string>()
  const markCounts: Record<StockCategory, number> = { floor: 0, wall: 0, roof: 0 }
  for (const key of groupKeys) {
    const category = key.split('|')[0] as StockCategory
    markCounts[category] += 1
    const prefix = category === 'floor' ? 'F' : category === 'wall' ? 'W' : 'R'
    markByGroup.set(key, `${prefix}${String(markCounts[category]).padStart(2, '0')}`)
  }
  return members.map((member) => ({
    ...member,
    mark: markByGroup.get(`${member.category}|${member.label}|${Math.round(member.length)}`) ?? '',
  }))
}

export interface PackingResult {
  bins: FrameMember[][]
  optimal: boolean
}

function firstFitDecreasing(members: FrameMember[], stockLength: number): FrameMember[][] {
  const bins: FrameMember[][] = []
  const remaining: number[] = []
  const sorted = [...members].sort((a, b) => b.length - a.length || a.id.localeCompare(b.id))

  for (const member of sorted) {
    let bestIndex = -1
    let leastWaste = Number.POSITIVE_INFINITY
    for (let index = 0; index < bins.length; index += 1) {
      const waste = remaining[index] - member.length
      if (waste >= 0 && waste < leastWaste) {
        bestIndex = index
        leastWaste = waste
      }
    }
    if (bestIndex === -1) {
      bins.push([member])
      remaining.push(stockLength - member.length)
    } else {
      bins[bestIndex].push(member)
      remaining[bestIndex] -= member.length
    }
  }
  return bins
}

export function optimizeStockCuts(members: FrameMember[], stockLength: number): PackingResult {
  const initialBins = firstFitDecreasing(members, stockLength)
  const sorted = [...members].sort((a, b) => b.length - a.length || a.id.localeCompare(b.id))
  const totalLength = sorted.reduce((sum, member) => sum + member.length, 0)
  const lowerBound = Math.max(1, Math.ceil(totalLength / stockLength))
  let states = 0
  let exceededSearchLimit = false

  for (let targetBins = lowerBound; targetBins < initialBins.length; targetBins += 1) {
    const bins: FrameMember[][] = []
    const remaining: number[] = []
    const chosenBins: number[] = []
    const memo = new Set<string>()

    const place = (memberIndex: number): boolean => {
      states += 1
      if (states > MAX_SEARCH_STATES) {
        exceededSearchLimit = true
        return false
      }
      if (memberIndex === sorted.length) return bins.length === targetBins
      if (bins.length + sorted.length - memberIndex < targetBins) return false

      const canonicalRemaining = [...remaining].sort((a, b) => b - a)
      const stateKey = `${memberIndex}:${canonicalRemaining.join(',')}`
      if (memo.has(stateKey)) return false
      memo.add(stateKey)

      const member = sorted[memberIndex]
      const candidates = remaining
        .map((capacity, index) => ({ capacity, index }))
        .filter(({ capacity }) => capacity >= member.length)
        .sort((a, b) => a.capacity - b.capacity)
      const triedCapacities = new Set<number>()

      for (const { capacity, index } of candidates) {
        if (triedCapacities.has(capacity)) continue
        triedCapacities.add(capacity)
        remaining[index] -= member.length
        bins[index].push(member)
        chosenBins[memberIndex] = index
        if (place(memberIndex + 1)) return true
        bins[index].pop()
        remaining[index] += member.length
        if (exceededSearchLimit) return false
      }

      if (bins.length < targetBins) {
        const index = bins.length
        bins.push([member])
        remaining.push(stockLength - member.length)
        chosenBins[memberIndex] = index
        if (place(memberIndex + 1)) return true
        bins.pop()
        remaining.pop()
      }
      return false
    }

    if (place(0)) {
      const packed = Array.from({ length: targetBins }, () => [] as FrameMember[])
      sorted.forEach((member, index) => packed[chosenBins[index]].push(member))
      return { bins: packed, optimal: true }
    }
    if (exceededSearchLimit) break
  }

  return { bins: initialBins, optimal: !exceededSearchLimit }
}

export function calculateFrame(design: ShedDesign): FrameResult {
  const errors = validateDesign(design)
  if (errors.length > 0) throw new Error(errors.join(' '))

  const members = generateMembers(design)
  if (members.length > MAX_MEMBERS) {
    throw new Error(`This configuration creates more than ${MAX_MEMBERS} framing cuts. Increase spacing or reduce the shed dimensions.`)
  }

  const warnings: string[] = []
  const boards: StockBoard[] = []
  let optimal = true

  for (const category of CATEGORY_ORDER) {
    const spec = design.stock[category]
    const categoryMembers = members.filter((member) => member.category === category)
    const tooLong = categoryMembers.find((member) => member.length > spec.length)
    if (tooLong) {
      throw new Error(`${tooLong.label} (${Math.round(tooLong.length)} mm) is longer than the selected ${spec.length} mm ${CATEGORY_LABELS[category].toLowerCase()} stock.`)
    }
    const packed = optimizeStockCuts(categoryMembers, spec.length)
    optimal = optimal && packed.optimal
    for (const cuts of packed.bins) {
      const used = cuts.reduce((sum, member) => sum + member.length, 0)
      boards.push({
        category,
        section: spec.section,
        stockLength: spec.length,
        cuts,
        offcut: spec.length - used,
      })
    }
  }

  if (!optimal) {
    warnings.push('The cut optimizer reached its search limit. This is the best layout found so far, but a smaller stock-piece count may be possible.')
  }
  warnings.push('Planning aid only: member sizes, connections, loads, foundations, and local code requirements are not structurally verified.')

  const grouped = new Map<string, CutGroup>()
  for (const member of members) {
    const section = design.stock[member.category].section
    const key = `${member.category}|${section}|${Math.round(member.length)}|${member.label}|${member.mark}`
    const existing = grouped.get(key)
    if (existing) existing.quantity += 1
    else grouped.set(key, {
      category: member.category,
      section,
      length: Math.round(member.length),
      quantity: 1,
      label: member.label,
      mark: member.mark,
    })
  }
  const cutGroups = [...grouped.values()].sort(
    (a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category)
      || a.mark.localeCompare(b.mark),
  )

  return {
    members,
    boards,
    cutGroups,
    warnings,
    optimal,
    totalOffcut: boards.reduce((sum, board) => sum + board.offcut, 0),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isWallId(value: unknown): value is WallId {
  return WALL_IDS.some((wall) => wall === value)
}

function isShedDesign(value: unknown): value is ShedDesign {
  if (!isRecord(value) || typeof value.name !== 'string') return false
  for (const key of ['length', 'width', 'wallHeight', 'wallThickness', 'roofSlopePercent', 'spacing', 'overhang']) {
    if (typeof value[key] !== 'number') return false
  }
  if (!isRecord(value.stock) || !Array.isArray(value.openings)) return false
  for (const category of CATEGORY_ORDER) {
    const spec = value.stock[category]
    if (!isRecord(spec) || typeof spec.section !== 'string' || typeof spec.length !== 'number') return false
  }
  return value.openings.every((opening) => (
    isRecord(opening)
    && typeof opening.id === 'string'
    && (opening.kind === 'door' || opening.kind === 'window')
    && isWallId(opening.wall)
    && typeof opening.x === 'number'
    && typeof opening.width === 'number'
    && typeof opening.height === 'number'
    && typeof opening.sill === 'number'
  ))
}

function decodeDesign(parsed: unknown): ShedDesign {
  if (!isRecord(parsed)) throw new Error('Design data has an unexpected format.')
  if (parsed.format === 'frameplan-design' && parsed.version !== 1 && parsed.version !== 2 && parsed.version !== 3) {
    throw new Error('This Frameplan JSON version is not supported.')
  }
  const source = 'design' in parsed ? parsed.design : parsed
  if (!isRecord(source) || !Array.isArray(source.openings)) {
    throw new Error('Design data has an unexpected format.')
  }
  const stock = isRecord(source.stock) ? source.stock : null
  const wallStock = stock && isRecord(stock.wall) ? stock.wall : null
  const wallThickness = wallStock && typeof wallStock.section === 'string'
    ? wallSectionDepth(wallStock.section)
    : undefined
  if (wallThickness === undefined) throw new Error('Design data is missing a wall thickness.')
  if (typeof source.wallThickness === 'number' && source.wallThickness !== wallThickness) {
    throw new Error('Saved wall thickness does not match the wall timber section.')
  }
  const roofSlopePercent = typeof source.roofSlopePercent === 'number'
    ? source.roofSlopePercent
    : typeof source.roofRise === 'number' && typeof source.width === 'number' && source.width > 0
      ? source.roofRise / source.width * 100
      : undefined
  if (roofSlopePercent === undefined) throw new Error('Design data is missing a roof slope.')
  const currentSettings = { ...source }
  delete currentSettings.roofRise
  const migrated = {
    ...currentSettings,
    wallThickness,
    roofSlopePercent,
    openings: source.openings.map((opening) => (
      isRecord(opening) && !('wall' in opening) ? { ...opening, wall: 'front' } : opening
    )),
  }
  if (!isShedDesign(migrated)) throw new Error('Design data has an unexpected format.')
  const errors = validateDesign(migrated)
  if (errors.length > 0) throw new Error(errors.join(' '))
  return migrated
}

export function parseDesignJson(contents: string): ShedDesign {
  let parsed: unknown
  try {
    parsed = JSON.parse(contents)
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('The selected file is not valid JSON.')
    throw error
  }
  return decodeDesign(parsed)
}

export function serializeDesignJson(design: ShedDesign): string {
  const errors = validateDesign(design)
  if (errors.length > 0) throw new Error(errors.join(' '))
  const settings = {
    name: design.name,
    length: design.length,
    width: design.width,
    wallHeight: design.wallHeight,
    roofSlopePercent: design.roofSlopePercent,
    spacing: design.spacing,
    overhang: design.overhang,
    stock: {
      floor: { section: design.stock.floor.section, length: design.stock.floor.length },
      wall: { section: design.stock.wall.section, length: design.stock.wall.length },
      roof: { section: design.stock.roof.section, length: design.stock.roof.length },
    },
    openings: design.openings.map((opening) => ({
      id: opening.id,
      kind: opening.kind,
      wall: opening.wall,
      x: opening.x,
      width: opening.width,
      height: opening.height,
      sill: opening.sill,
    })),
  }
  return JSON.stringify({ format: 'frameplan-design', version: 3, design: settings }, null, 2)
}

export function loadDesign(): ShedDesign {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (!stored) return DEFAULT_DESIGN
    const parsed: unknown = JSON.parse(stored)
    return decodeDesign(parsed)
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('Saved design data could not be read.')
    throw error
  }
}

export function saveDesign(design: ShedDesign): void {
  const errors = validateDesign(design)
  if (errors.length > 0) throw new Error(errors.join(' '))
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ design }))
  } catch {
    throw new Error('Could not save this design in browser storage. Check available storage and privacy settings.')
  }
}
