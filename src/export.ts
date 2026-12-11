import {
  CATEGORY_LABELS,
  roofRiseForDesign,
  type FrameResult,
  type ShedDesign,
  type StockCategory,
  type WallId,
} from './model'

const wallTitles: Record<WallId, string> = {
  front: 'Front wall',
  back: 'Back wall',
  left: 'Left end',
  right: 'Right end',
}
const wallOrder: WallId[] = ['front', 'back', 'left', 'right']
const categoryOrder: StockCategory[] = ['floor', 'wall', 'roof']
type Vec3 = [number, number, number]

interface Beam {
  mark: string
  category: StockCategory
  label: string
  start: Vec3
  end: Vec3
  width: number
  depth: number
}

function formatNumber(value: number): string {
  return Number(value.toFixed(3)).toString()
}

function getMark(result: FrameResult, label: string, category: StockCategory, length: number): string {
  const group = result.cutGroups.find((item) => (
    item.label === label && item.category === category && item.length === Math.round(length)
  ))
  if (!group) throw new Error(`Could not find drawing mark for ${label} (${Math.round(length)} mm).`)
  return group.mark
}

function createDxf(design: ShedDesign, result: FrameResult): string {
  const entities: string[] = []
  const line = (x1: number, y1: number, x2: number, y2: number, layer = 'WALLS') => {
    entities.push([
      '0', 'LINE', '8', layer,
      '10', formatNumber(x1), '20', formatNumber(y1), '30', '0',
      '11', formatNumber(x2), '21', formatNumber(y2), '31', '0',
    ].join('\n'))
  }
  const text = (x: number, y: number, value: string, layer = 'LABELS', height = 100) => {
    const safeText = value.replace(/[\r\n]/g, ' ')
    entities.push([
      '0', 'TEXT', '8', layer,
      '10', formatNumber(x), '20', formatNumber(y), '30', '0',
      '40', formatNumber(height), '1', safeText,
    ].join('\n'))
  }
  const rect = (x1: number, y1: number, x2: number, y2: number, layer: string) => {
    line(x1, y1, x2, y1, layer)
    line(x2, y1, x2, y2, layer)
    line(x2, y2, x1, y2, layer)
    line(x1, y2, x1, y1, layer)
  }

  const { length, width, wallHeight, spacing, overhang } = design
  const roofRise = roofRiseForDesign(design)
  const roofLabelY = width + overhang + 380
  const rafters = Math.ceil((length + overhang * 2) / spacing)
  const endWallSpan = width - 2 * design.wallThickness
  const endWallRise = roofRise * endWallSpan / width
  const endPlateLength = Math.hypot(endWallSpan, endWallRise)
  text(0, roofLabelY, `ROOF PLAN - WALL OUTSIDE ${length} x ${width} mm - ROOF ${length + overhang * 2} x ${width + overhang * 2} mm`)
  rect(-overhang, -overhang, length + overhang, width + overhang, 'ROOF')
  rect(0, 0, length, width, 'WALLS')
  rect(design.wallThickness, design.wallThickness, length - design.wallThickness, width - design.wallThickness, 'WALLS')
  for (let index = 0; index <= rafters; index += 1) {
    const position = (length + overhang * 2) * index / rafters - overhang
    line(position, -overhang, position, width + overhang, 'ROOF')
  }
  const rafterSlopeLength = Math.hypot(width, roofRise)
  const rafterLength = rafterSlopeLength + overhang * 2 * rafterSlopeLength / width
  text(length / 2, width / 2, getMark(result, 'Mono-pitch rafter', 'roof', rafterLength), 'MARKS', 130)
  text(length / 2, -170, `${design.length} mm WALL OUTSIDE`, 'DIMENSIONS')
  text(-230, width / 2, `${design.width} mm WALL OUTSIDE`, 'DIMENSIONS', 100)
  text(0, -overhang - 340, 'Roof overhang extends outside wall dimensions', 'DIMENSIONS', 85)

  for (const wall of wallOrder) {
    const label = wallTitles[wall]
    const wallTopLength = wall === 'left' || wall === 'right' ? endPlateLength : length
    const topMark = getMark(result, `${label} top plate`, 'wall', wallTopLength)
    const markX = wall === 'front' || wall === 'back' ? length / 2 : wall === 'left' ? -140 : length + 140
    const markY = wall === 'front' ? -145 : wall === 'back' ? width + 145 : width / 2
    text(markX, markY, topMark, 'MARKS', 110)
    for (const opening of design.openings.filter((item) => item.wall === wall)) {
      const axisStart = opening.x
      const axisEnd = opening.x + opening.width
      const mark = getMark(result, `${label} ${opening.kind} header`, 'wall', opening.width)
      if (wall === 'front') {
        line(axisStart, 0, axisEnd, 0, 'OPENINGS')
        text((axisStart + axisEnd) / 2, -280, mark, 'MARKS', 90)
      } else if (wall === 'back') {
        line(axisStart, width, axisEnd, width, 'OPENINGS')
        text((axisStart + axisEnd) / 2, width + 280, mark, 'MARKS', 90)
      } else if (wall === 'left') {
        line(0, design.wallThickness + axisStart, 0, design.wallThickness + axisEnd, 'OPENINGS')
        text(-320, design.wallThickness + (axisStart + axisEnd) / 2, mark, 'MARKS', 90)
      } else {
        line(length, design.wallThickness + axisStart, length, design.wallThickness + axisEnd, 'OPENINGS')
        text(length + 220, design.wallThickness + (axisStart + axisEnd) / 2, mark, 'MARKS', 90)
      }
    }
  }

  const floorOriginY = -(width + overhang * 2 + 1500)
  text(0, floorOriginY + width + 250, 'FLOOR PLAN')
  rect(0, floorOriginY, length, floorOriginY + width, 'FLOOR')
  const floorDivisions = Math.ceil(length / spacing)
  for (let index = 1; index < floorDivisions; index += 1) {
    const position = length * index / floorDivisions
    line(position, floorOriginY, position, floorOriginY + width, 'FLOOR')
  }
  const floorJoistMark = result.cutGroups.find((group) => group.label === 'Floor joist')?.mark
  if (floorJoistMark) text(length / 2, floorOriginY + width / 2, floorJoistMark, 'MARKS', 130)
  text(length / 2, floorOriginY - 180, getMark(result, 'Long rim board', 'floor', length), 'MARKS', 100)
  text(-240, floorOriginY + width / 2, getMark(result, 'End rim board', 'floor', width), 'MARKS', 100)
  text(0, floorOriginY - 360, `${length} x ${width} mm - WALL OUTSIDE`, 'DIMENSIONS', 85)

  const elevationX = length + overhang * 2 + 1200
  const lowerElevationY = -(wallHeight + roofRise + 1200)
  const addElevation = (wall: WallId, originX: number, originY: number) => {
    const isLong = wall === 'front' || wall === 'back'
    const span = isLong ? length : width - 2 * design.wallThickness
    const title = wallTitles[wall]
    const baseHeight = wall === 'front' ? wallHeight : wall === 'back' ? wallHeight + roofRise : wallHeight
    const heightAt = (position: number) => isLong
      ? baseHeight
      : wallHeight + roofRise * (design.wallThickness + position) / width
    const openings = design.openings.filter((opening) => opening.wall === wall)
    const divisions = Math.ceil(span / spacing)
    const spanDescription = isLong ? `${span} mm WALL OUTSIDE` : `${span} mm CLEAR BETWEEN LONG WALLS`
    text(originX, originY + wallHeight + roofRise + 300, `${title.toUpperCase()} ELEVATION - ${spanDescription}`)
    const points = [
      [originX, originY],
      [originX + span, originY],
      [originX + span, originY + heightAt(span)],
      [originX, originY + heightAt(0)],
    ]
    for (let index = 0; index < points.length; index += 1) {
      const first = points[index]
      const second = points[(index + 1) % points.length]
      line(first[0], first[1], second[0], second[1], 'WALLS')
    }

    for (let index = 0; index <= divisions; index += 1) {
      const position = span * index / divisions
      if (openings.some((opening) => position >= opening.x && position <= opening.x + opening.width)) continue
      const height = heightAt(position)
      line(originX + position, originY, originX + position, originY + height, 'STUDS')
      text(originX + position + 25, originY + height / 2, getMark(result, `${title} stud`, 'wall', height), 'MARKS', 75)
    }
    const topLength = isLong ? span : Math.hypot(span, roofRise * span / width)
    text(originX + span / 2, originY + heightAt(span / 2) + 120, getMark(result, `${title} top plate`, 'wall', topLength), 'MARKS', 95)

    const doorOpenings = openings.filter((opening) => opening.kind === 'door').sort((a, b) => a.x - b.x)
    let plateStart = 0
    const bottomSegments: Array<{ start: number; end: number }> = []
    for (const opening of doorOpenings) {
      if (opening.x > plateStart) bottomSegments.push({ start: plateStart, end: opening.x })
      plateStart = opening.x + opening.width
    }
    if (plateStart < span) bottomSegments.push({ start: plateStart, end: span })
    if (doorOpenings.length === 0) bottomSegments.push({ start: 0, end: span })
    for (const segment of bottomSegments) {
      line(originX + segment.start, originY, originX + segment.end, originY, 'WALLS')
      text(originX + (segment.start + segment.end) / 2, originY - 120, getMark(result, `${title} bottom plate`, 'wall', segment.end - segment.start), 'MARKS', 85)
    }

    for (const opening of openings) {
      const top = opening.sill + opening.height
      const startX = originX + opening.x
      const endX = startX + opening.width
      const openingBase = originY + opening.sill
      const openingTop = originY + top
      const name = opening.kind === 'door' ? 'door' : 'window'
      line(startX, openingBase, startX, openingTop, 'OPENINGS')
      line(endX, openingBase, endX, openingTop, 'OPENINGS')
      line(startX, openingTop, endX, openingTop, 'OPENINGS')
      if (opening.kind === 'window') line(startX, openingBase, endX, openingBase, 'OPENINGS')
      text(startX + opening.width / 2, openingTop + 100, getMark(result, `${title} ${name} header`, 'wall', opening.width), 'MARKS', 85)
      const kingLabel = `${title} ${opening.kind === 'door' ? 'Door' : 'Window'} king stud`
      const jackLabel = `${title} ${opening.kind === 'door' ? 'Door' : 'Window'} jack stud`
      text(startX + 25, openingBase + opening.height / 2, getMark(result, kingLabel, 'wall', heightAt(opening.x)), 'MARKS', 75)
      text(endX - 25, openingBase + opening.height / 2, getMark(result, kingLabel, 'wall', heightAt(opening.x + opening.width)), 'MARKS', 75)
      text(startX + 45, openingBase + opening.height / 3, getMark(result, jackLabel, 'wall', opening.sill + opening.height), 'MARKS', 75)
      if (opening.kind === 'window') {
        text(startX + opening.width / 2, openingBase - 100, getMark(result, `${title} window sill`, 'wall', opening.width), 'MARKS', 75)
        if (opening.sill > 0) text(startX + 45, originY + opening.sill / 2, getMark(result, `${title} window sill cripple`, 'wall', opening.sill), 'MARKS', 65)
      }
      const leftCripple = heightAt(opening.x) - opening.sill - opening.height
      const rightCripple = heightAt(opening.x + opening.width) - opening.sill - opening.height
      const crippleLabel = `${title} ${name} header cripple`
      if (leftCripple > 0) text(startX + 35, openingTop + leftCripple / 2, getMark(result, crippleLabel, 'wall', leftCripple), 'MARKS', 65)
      if (rightCripple > 0) text(endX - 35, openingTop + rightCripple / 2, getMark(result, crippleLabel, 'wall', rightCripple), 'MARKS', 65)
    }
  }

  addElevation('front', elevationX, 0)
  addElevation('back', elevationX, lowerElevationY)
  const endElevationX = elevationX + length + 1000
  addElevation('left', endElevationX, 0)
  addElevation('right', endElevationX, lowerElevationY)

  const layers = ['WALLS', 'STUDS', 'FLOOR', 'ROOF', 'OPENINGS', 'MARKS', 'DIMENSIONS', 'LABELS']
  const layerTable = [
    '0', 'TABLE', '2', 'LAYER', '70', String(layers.length),
    ...layers.flatMap((layer) => ['0', 'LAYER', '2', layer, '70', '0', '62', layer === 'OPENINGS' ? '1' : '7', '6', 'CONTINUOUS']),
    '0', 'ENDTAB',
  ].join('\n')
  const header = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1015',
    '9', '$INSUNITS', '70', '4',
    '9', '$MEASUREMENT', '70', '1',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES', layerTable, '0', 'ENDSEC',
  ].join('\n')
  return `${header}\n0\nSECTION\n2\nENTITIES\n${entities.join('\n')}\n0\nENDSEC\n0\nEOF\n`
}

function parseSection(section: string): { width: number; depth: number } {
  const [width, depth] = section.split('x').map((part) => Number(part.trim()))
  if (!Number.isFinite(width) || !Number.isFinite(depth)) throw new Error(`Invalid timber section: ${section}`)
  return { width, depth }
}

function cross(first: Vec3, second: Vec3): Vec3 {
  return [
    first[1] * second[2] - first[2] * second[1],
    first[2] * second[0] - first[0] * second[2],
    first[0] * second[1] - first[1] * second[0],
  ]
}

function normalize(vector: Vec3): Vec3 {
  const magnitude = Math.hypot(...vector)
  if (magnitude === 0) throw new Error('Cannot export a zero-length timber member.')
  return [vector[0] / magnitude, vector[1] / magnitude, vector[2] / magnitude]
}

function addToVector(point: Vec3, first: Vec3, firstScale: number, second: Vec3, secondScale: number): Vec3 {
  return [
    point[0] + first[0] * firstScale + second[0] * secondScale,
    point[1] + first[1] * firstScale + second[1] * secondScale,
    point[2] + first[2] * firstScale + second[2] * secondScale,
  ]
}

function createCollada(design: ShedDesign, result: FrameResult): string {
  const beams: Beam[] = []
  const sectionSize: Record<StockCategory, { width: number; depth: number }> = {
    floor: parseSection(design.stock.floor.section),
    wall: parseSection(design.stock.wall.section),
    roof: parseSection(design.stock.roof.section),
  }
  const floorDepth = sectionSize.floor.depth
  const wallThickness = design.wallThickness
  const wallDepth = sectionSize.wall.depth
  const wallMemberWidth = sectionSize.wall.width
  const baseZ = floorDepth
  const wallBase = baseZ + wallMemberWidth
  const topPlateStackHeight = wallMemberWidth * 2
  const { length, width, wallHeight, spacing, overhang } = design
  const roofRise = roofRiseForDesign(design)
  const addBeam = (category: StockCategory, mark: string, label: string, start: Vec3, end: Vec3) => {
    beams.push({ category, mark, label, start, end, width: sectionSize[category].width, depth: sectionSize[category].depth })
  }
  const addWallBeam = (wall: WallId, mark: string, label: string, start: Vec3, end: Vec3) => {
    const isLong = wall === 'front' || wall === 'back'
    const isVertical = Math.abs(end[2] - start[2]) > Math.abs(end[0] - start[0]) + Math.abs(end[1] - start[1])
    const width = isVertical && isLong ? sectionSize.wall.width : wallDepth
    const depth = isVertical && isLong ? wallDepth : sectionSize.wall.width
    beams.push({ category: 'wall', mark, label, start, end, width, depth })
  }
  const topAt = (position: number) => wallBase + wallHeight + roofRise * position / width
  const stations = (span: number) => {
    const divisions = Math.ceil(span / spacing)
    return Array.from({ length: divisions + 1 }, (_, index) => span * index / divisions)
  }
  const membersAt = (category: StockCategory, label: string, memberLength: number) => getMark(result, label, category, memberLength)

  const longRimMark = membersAt('floor', 'Long rim board', length)
  const endRimMark = membersAt('floor', 'End rim board', width)
  addBeam('floor', longRimMark, 'Long rim board', [0, sectionSize.floor.width / 2, floorDepth / 2], [length, sectionSize.floor.width / 2, floorDepth / 2])
  addBeam('floor', longRimMark, 'Long rim board', [0, width - sectionSize.floor.width / 2, floorDepth / 2], [length, width - sectionSize.floor.width / 2, floorDepth / 2])
  addBeam('floor', endRimMark, 'End rim board', [sectionSize.floor.width / 2, 0, floorDepth / 2], [sectionSize.floor.width / 2, width, floorDepth / 2])
  addBeam('floor', endRimMark, 'End rim board', [length - sectionSize.floor.width / 2, 0, floorDepth / 2], [length - sectionSize.floor.width / 2, width, floorDepth / 2])
  const floorDivisions = Math.ceil(length / spacing)
  for (let index = 1; index < floorDivisions; index += 1) {
    const x = length * index / floorDivisions
    addBeam('floor', membersAt('floor', 'Floor joist', width), 'Floor joist', [x, 0, floorDepth / 2], [x, width, floorDepth / 2])
  }

  for (const wall of wallOrder) {
    const isLong = wall === 'front' || wall === 'back'
    const span = isLong ? length : width - 2 * wallThickness
    const title = wallTitles[wall]
    const openings = design.openings.filter((opening) => opening.wall === wall)
    const heightAt = (position: number) => isLong
      ? wall === 'front' ? wallHeight : wallHeight + roofRise
      : wallHeight + roofRise * (wallThickness + position) / width
    const plane = wall === 'front'
      ? { axis: 'x' as const, fixed: wallThickness / 2 }
      : wall === 'back'
        ? { axis: 'x' as const, fixed: width - wallThickness / 2 }
        : wall === 'left'
          ? { axis: 'y' as const, fixed: wallThickness / 2 }
          : { axis: 'y' as const, fixed: length - wallThickness / 2 }
    const pointAt = (position: number, z: number): Vec3 => plane.axis === 'x'
      ? [position, plane.fixed, z]
      : [plane.fixed, wallThickness + position, z]
    const bottomLabel = `${title} bottom plate`
    const topLabel = `${title} top plate`
    const doorOpenings = openings.filter((opening) => opening.kind === 'door').sort((a, b) => a.x - b.x)
    let plateStart = 0
    const bottomSegments: Array<{ start: number; end: number }> = []
    for (const opening of doorOpenings) {
      if (opening.x > plateStart) bottomSegments.push({ start: plateStart, end: opening.x })
      plateStart = opening.x + opening.width
    }
    if (plateStart < span) bottomSegments.push({ start: plateStart, end: span })
    if (doorOpenings.length === 0) bottomSegments.push({ start: 0, end: span })
    for (const segment of bottomSegments) {
      const segmentLength = segment.end - segment.start
      const labelMark = membersAt('wall', bottomLabel, segmentLength)
      addWallBeam(wall, labelMark, bottomLabel, pointAt(segment.start, baseZ + wallMemberWidth / 2), pointAt(segment.end, baseZ + wallMemberWidth / 2))
    }

    const topLength = isLong ? span : Math.hypot(span, roofRise * span / width)
    const topMark = membersAt('wall', topLabel, topLength)
    for (let layer = 0; layer < 2; layer += 1) {
      const lift = wallMemberWidth / 2 + layer * wallMemberWidth
      if (isLong) {
        const z = wallBase + heightAt(0) + lift
        addWallBeam(wall, topMark, topLabel, pointAt(0, z), pointAt(span, z))
      } else {
        const start = pointAt(0, topAt(wallThickness) + wallMemberWidth / 2 + layer * wallMemberWidth)
        const end = pointAt(span, topAt(width - wallThickness) + wallMemberWidth / 2 + layer * wallMemberWidth)
        addWallBeam(wall, topMark, topLabel, start, end)
      }
    }

    for (const position of stations(span)) {
      if (openings.some((opening) => position >= opening.x && position <= opening.x + opening.width)) continue
      const studHeight = heightAt(position)
      const start = pointAt(position, wallBase)
      const end = pointAt(position, wallBase + studHeight)
      addWallBeam(wall, membersAt('wall', `${title} stud`, studHeight), `${title} stud`, start, end)
    }

    for (const opening of openings) {
      const openingTop = opening.sill + opening.height
      const name = opening.kind === 'door' ? 'Door' : 'Window'
      for (const side of [0, 1]) {
        const position = opening.x + opening.width * side
        const sideHeight = heightAt(position)
        const kingLabel = `${title} ${name} king stud`
        addWallBeam(wall, membersAt('wall', kingLabel, sideHeight), kingLabel, pointAt(position, wallBase), pointAt(position, wallBase + sideHeight))
        const jackLabel = `${title} ${name} jack stud`
        addWallBeam(wall, membersAt('wall', jackLabel, openingTop), jackLabel, pointAt(position, wallBase), pointAt(position, wallBase + openingTop))
        if (opening.kind === 'window' && opening.sill > 0) {
          const sillCrippleLabel = `${title} window sill cripple`
          addWallBeam(wall, membersAt('wall', sillCrippleLabel, opening.sill), sillCrippleLabel, pointAt(position, wallBase), pointAt(position, wallBase + opening.sill))
        }
        const headerCrippleLength = sideHeight - openingTop
        if (headerCrippleLength > 0) {
          const crippleLabel = `${title} ${opening.kind.toLowerCase()} header cripple`
          addWallBeam(wall, membersAt('wall', crippleLabel, headerCrippleLength), crippleLabel, pointAt(position, wallBase + openingTop), pointAt(position, wallBase + sideHeight))
        }
      }
      const headerLabel = `${title} ${opening.kind} header`
      const headerZ = wallBase + openingTop + wallMemberWidth / 2
      addWallBeam(wall, membersAt('wall', headerLabel, opening.width), headerLabel, pointAt(opening.x, headerZ), pointAt(opening.x + opening.width, headerZ))
      if (opening.kind === 'window') {
        const sillLabel = `${title} window sill`
        const sillZ = wallBase + opening.sill + wallMemberWidth / 2
        addWallBeam(wall, membersAt('wall', sillLabel, opening.width), sillLabel, pointAt(opening.x, sillZ), pointAt(opening.x + opening.width, sillZ))
      }
    }
  }

  const roofLength = length + overhang * 2
  const rafterDivisions = Math.ceil(roofLength / spacing)
  const rafterLength = Math.hypot(width, roofRise) + overhang * 2 * Math.hypot(width, roofRise) / width
  const rafterMark = membersAt('roof', 'Mono-pitch rafter', rafterLength)
  const slope = roofRise / width
  for (let index = 0; index <= rafterDivisions; index += 1) {
    const x = -overhang + roofLength * index / rafterDivisions
    const lowY = -overhang
    const highY = width + overhang
    const start: Vec3 = [x, lowY, wallBase + wallHeight + topPlateStackHeight + slope * lowY]
    const end: Vec3 = [x, highY, wallBase + wallHeight + topPlateStackHeight + slope * highY]
    addBeam('roof', rafterMark, 'Mono-pitch rafter', start, end)
  }

  const grouped = new Map<string, Beam[]>()
  for (const beam of beams) {
    const current = grouped.get(beam.mark) ?? []
    current.push(beam)
    grouped.set(beam.mark, current)
  }

  const meshes = new Map<string, { positions: number[]; indices: number[] }>()
  for (const [mark, markBeams] of grouped) {
    const category = markBeams[0].category
    const mesh = meshes.get(mark) ?? { positions: [], indices: [] }
    for (const beam of markBeams) {
      const direction = normalize([
        beam.end[0] - beam.start[0],
        beam.end[1] - beam.start[1],
        beam.end[2] - beam.start[2],
      ])
      let firstAxis: Vec3
      let secondAxis: Vec3
      if (Math.abs(direction[2]) > 0.999) {
        firstAxis = [1, 0, 0]
        secondAxis = [0, 1, 0]
      } else if (Math.abs(direction[0]) > 0.999) {
        firstAxis = [0, 1, 0]
        secondAxis = [0, 0, 1]
      } else if (Math.abs(direction[1]) > 0.999) {
        firstAxis = [1, 0, 0]
        secondAxis = [0, 0, 1]
      } else {
        firstAxis = [1, 0, 0]
        secondAxis = normalize(cross(firstAxis, direction))
      }
      const vertices = [
        addToVector(beam.start, firstAxis, -beam.width / 2, secondAxis, -beam.depth / 2),
        addToVector(beam.start, firstAxis, beam.width / 2, secondAxis, -beam.depth / 2),
        addToVector(beam.start, firstAxis, -beam.width / 2, secondAxis, beam.depth / 2),
        addToVector(beam.start, firstAxis, beam.width / 2, secondAxis, beam.depth / 2),
        addToVector(beam.end, firstAxis, -beam.width / 2, secondAxis, -beam.depth / 2),
        addToVector(beam.end, firstAxis, beam.width / 2, secondAxis, -beam.depth / 2),
        addToVector(beam.end, firstAxis, -beam.width / 2, secondAxis, beam.depth / 2),
        addToVector(beam.end, firstAxis, beam.width / 2, secondAxis, beam.depth / 2),
      ]
      const base = mesh.positions.length / 3
      for (const vertex of vertices) mesh.positions.push(...vertex.map((coordinate) => Number(formatNumber(coordinate))))
      const faceTriangles = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]
      mesh.indices.push(...faceTriangles.map((index) => base + index))
    }
    meshes.set(mark, mesh)
    if (markBeams.some((beam) => beam.category !== category)) throw new Error(`Drawing mark ${mark} spans multiple material categories.`)
  }

  const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
  const colors: Record<StockCategory, string> = {
    floor: '0.55 0.65 0.50 1',
    wall: '0.78 0.59 0.40 1',
    roof: '0.39 0.57 0.63 1',
  }
  const meshXml = [...grouped.entries()].map(([mark, markBeams]) => {
    const category = markBeams[0].category
    const mesh = meshes.get(mark)
    if (!mesh) return ''
    const positions = mesh.positions.join(' ')
    const indices = mesh.indices.join(' ')
    const count = mesh.indices.length / 3
    const name = `${mark} ${markBeams[0].label} x${markBeams.length}`
    return `
      <geometry id="${mark}-geometry" name="${escapeXml(name)}">
        <mesh>
          <source id="${mark}-positions">
            <float_array id="${mark}-positions-array" count="${mesh.positions.length}">${positions}</float_array>
            <technique_common><accessor source="#${mark}-positions-array" count="${mesh.positions.length / 3}" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common>
          </source>
          <vertices id="${mark}-vertices"><input semantic="POSITION" source="#${mark}-positions"/></vertices>
          <triangles material="${category}-material" count="${count}"><input semantic="VERTEX" source="#${mark}-vertices" offset="0"/><p>${indices}</p></triangles>
        </mesh>
      </geometry>`
  }).join('')
  const visualNodes = [...grouped.entries()].map(([mark, markBeams]) => {
    const name = `${mark} ${markBeams[0].label} x${markBeams.length}`
    return `<node id="${mark}-node" name="${escapeXml(name)}"><instance_geometry url="#${mark}-geometry"><bind_material><technique_common><instance_material symbol="${markBeams[0].category}-material" target="#${markBeams[0].category}-material"/></technique_common></bind_material></instance_geometry></node>`
  }).join('')
  const effects = categoryOrder.map((category) => `
    <effect id="${category}-effect"><profile_COMMON><technique sid="common"><lambert><diffuse><color>${colors[category]}</color></diffuse></lambert></technique></profile_COMMON></effect>`).join('')
  const materials = categoryOrder.map((category) => `
    <material id="${category}-material" name="${CATEGORY_LABELS[category]} timber"><instance_effect url="#${category}-effect"/></material>`).join('')

  return `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset><contributor><authoring_tool>Frameplan</authoring_tool></contributor><unit name="millimeter" meter="0.001"/><up_axis>Z_UP</up_axis></asset>
  <library_effects>${effects}</library_effects>
  <library_materials>${materials}</library_materials>
  <library_geometries>${meshXml}
  </library_geometries>
  <library_visual_scenes><visual_scene id="FrameplanScene" name="${escapeXml(design.name)}">${visualNodes}</visual_scene></library_visual_scenes>
  <scene><instance_visual_scene url="#FrameplanScene"/></scene>
</COLLADA>`
}

export function buildDxf(design: ShedDesign, result: FrameResult): string {
  return createDxf(design, result)
}

export function buildCollada(design: ShedDesign, result: FrameResult): string {
  return createCollada(design, result)
}

export function downloadFile(name: string, contents: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: mimeType }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

export function fileBaseName(value: string): string {
  return value.trim().replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'shed'
}
