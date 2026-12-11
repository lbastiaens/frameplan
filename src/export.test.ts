import { describe, expect, it } from 'vitest'
import { buildCollada, buildDxf } from './export'
import { calculateFrame, DEFAULT_DESIGN } from './model'

const designWithFourWallOpenings = {
  ...DEFAULT_DESIGN,
  openings: [
    { id: 'front-door', kind: 'door' as const, wall: 'front' as const, x: 1200, width: 900, height: 2100, sill: 0 },
    { id: 'back-window', kind: 'window' as const, wall: 'back' as const, x: 2800, width: 900, height: 600, sill: 1200 },
    { id: 'left-window', kind: 'window' as const, wall: 'left' as const, x: 1000, width: 900, height: 600, sill: 900 },
    { id: 'right-door', kind: 'door' as const, wall: 'right' as const, x: 100, width: 900, height: 2100, sill: 0 },
  ],
}

describe('drawing exports', () => {
  it('creates a millimetre DXF with all elevations and cut-list marks', () => {
    const result = calculateFrame(designWithFourWallOpenings)
    const dxf = buildDxf(designWithFourWallOpenings, result)

    expect(dxf).toContain('AC1015')
    expect(dxf).toContain('$INSUNITS')
    expect(dxf).toContain('ROOF PLAN')
    expect(dxf).toContain('LEFT END ELEVATION')
    expect(dxf).toContain('RIGHT END ELEVATION')
    expect(dxf).toContain('ROOF 5400 x 4200 mm')
    expect(dxf).toContain('3422 mm CLEAR BETWEEN LONG WALLS')
    for (const group of result.cutGroups) expect(dxf).toContain(group.mark)
  })

  it('creates a grouped Collada model with a scene node for each cut-list mark', () => {
    const result = calculateFrame(designWithFourWallOpenings)
    const dae = buildCollada(designWithFourWallOpenings, result)

    expect(dae).toContain('version="1.4.1"')
    expect(dae).toContain('name="millimeter" meter="0.001"')
    expect(dae).toContain('Z_UP')
    expect(dae).toContain('Left end window header')
    for (const group of result.cutGroups) expect(dae).toContain(`id="${group.mark}-geometry"`)
  })

  it('models end-wall stud depth to the selected wall thickness', () => {
    const design = {
      ...DEFAULT_DESIGN,
      wallThickness: 145,
      stock: { ...DEFAULT_DESIGN.stock, wall: { ...DEFAULT_DESIGN.stock.wall, section: '45 x 145' } },
    }
    const result = calculateFrame(design)
    const mark = result.cutGroups.find((group) => group.label === 'Left end stud')?.mark
    if (!mark) throw new Error('Expected an end-wall stud mark.')
    const dae = buildCollada(design, result)
    const geometry = dae.match(new RegExp(`<geometry id="${mark}-geometry"[\\s\\S]*?<float_array[^>]*>([\\s\\S]*?)</float_array>`))
    expect(geometry).not.toBeNull()
    const coordinates = geometry?.[1].trim().split(/\s+/).map(Number) ?? []
    const xCoordinates = coordinates.filter((_coordinate, index) => index % 3 === 0)

    expect(Math.min(...xCoordinates)).toBeCloseTo(0)
    expect(Math.max(...xCoordinates)).toBeCloseTo(145)
  })
})
