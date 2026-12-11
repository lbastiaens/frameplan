import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  calculateFrame,
  DEFAULT_DESIGN,
  loadDesign,
  optimizeStockCuts,
  parseDesignJson,
  roofRiseForDesign,
  saveDesign,
  serializeDesignJson,
  wallSectionForThickness,
  validateDesign,
  type FrameMember,
} from './model'

describe('shed frame calculation', () => {
  it('creates a complete stock allocation for the default design', () => {
    const result = calculateFrame(DEFAULT_DESIGN)

    expect(result.members.length).toBeGreaterThan(0)
    expect(result.optimal).toBe(true)
    expect(result.cutGroups.some((group) => group.label === 'Front wall door header')).toBe(true)
    expect(result.cutGroups.some((group) => group.label === 'Front wall window sill')).toBe(true)
    expect(new Set(result.cutGroups.map((group) => group.mark)).size).toBe(result.cutGroups.length)
    expect(result.cutGroups.find((group) => group.label === 'Long rim board')).toMatchObject({
      length: DEFAULT_DESIGN.length,
      quantity: 2,
    })
    expect(result.cutGroups.find((group) => group.label === 'Mono-pitch rafter')?.length).toBeGreaterThan(
      Math.hypot(DEFAULT_DESIGN.width, roofRiseForDesign(DEFAULT_DESIGN)),
    )

    const cutIds = result.boards.flatMap((board) => board.cuts.map((cut) => cut.id))
    expect(cutIds).toHaveLength(result.members.length)
    expect(new Set(cutIds).size).toBe(result.members.length)
    expect(result.boards.every((board) => board.offcut >= 0)).toBe(true)
    expect(result.totalOffcut).toBeCloseTo(result.boards.reduce((sum, board) => sum + board.offcut, 0))
  })

  it('finds the minimum number of stock boards for a cut set', () => {
    const cuts: FrameMember[] = [6, 6, 6, 4, 4, 4].map((length, index) => ({
      id: `cut-${index}`,
      category: 'wall',
      label: 'Test cut',
      length,
      mark: 'W01',
    }))

    const result = optimizeStockCuts(cuts, 10)

    expect(result.optimal).toBe(true)
    expect(result.bins).toHaveLength(3)
    expect(result.bins.every((bin) => bin.reduce((sum, cut) => sum + cut.length, 0) <= 10)).toBe(true)
  })

  it('rejects overlapping or out-of-wall openings', () => {
    const design = {
      ...DEFAULT_DESIGN,
      openings: [
        { id: 'one', kind: 'window' as const, wall: 'front' as const, x: 900, width: 900, height: 600, sill: 900 },
        { id: 'two', kind: 'door' as const, wall: 'front' as const, x: 1500, width: 900, height: 2000, sill: 0 },
      ],
    }

    expect(validateDesign(design).some((error) => error.includes('cannot overlap.'))).toBe(true)
    expect(() => calculateFrame(design)).toThrow('cannot overlap.')
  })

  it('reports when selected stock cannot fit a generated cut', () => {
    const design = {
      ...DEFAULT_DESIGN,
      stock: {
        ...DEFAULT_DESIGN.stock,
        floor: { ...DEFAULT_DESIGN.stock.floor, length: 2400 },
      },
    }

    expect(() => calculateFrame(design)).toThrow('Long rim board')
  })

  it('frames an opening assigned to an end wall and assigns a drawing mark', () => {
    const design = {
      ...DEFAULT_DESIGN,
      openings: [
        { id: 'end-window', kind: 'window' as const, wall: 'left' as const, x: 600, width: 900, height: 600, sill: 900 },
      ],
    }

    const result = calculateFrame(design)
    const header = result.cutGroups.find((group) => group.label === 'Left end window header')

    expect(header).toBeDefined()
    expect(header?.mark).toMatch(/^W\d{2}$/)
    expect(result.members.some((member) => member.label === 'Left end Window king stud')).toBe(true)
  })

  it('validates end-wall openings against the sloped wall height', () => {
    const opening = { id: 'end-door', kind: 'door' as const, wall: 'left' as const, x: 0, width: 900, height: 2500, sill: 0 }
    const invalidDesign = { ...DEFAULT_DESIGN, openings: [opening] }
    const validDesign = {
      ...DEFAULT_DESIGN,
      openings: [{ ...opening, x: 1200, height: 2400 }],
    }

    expect(validateDesign(invalidDesign).some((error) => error.includes('below the top plate'))).toBe(true)
    expect(validateDesign(validDesign)).toEqual([])
  })

  it('limits end-wall openings to the clear span between the long walls', () => {
    const opening = { id: 'end-window', kind: 'window' as const, wall: 'left' as const, x: 3000, width: 500, height: 600, sill: 900 }

    expect(validateDesign({ ...DEFAULT_DESIGN, openings: [opening] })).toContain('Each opening must fit within the left end.')
  })

  it('shortens end-wall framing to the clear width and accounts for the sloped roof', () => {
    const result = calculateFrame(DEFAULT_DESIGN)
    const endPlateLength = Math.hypot(
      DEFAULT_DESIGN.width - 2 * DEFAULT_DESIGN.wallThickness,
      roofRiseForDesign(DEFAULT_DESIGN) * (DEFAULT_DESIGN.width - 2 * DEFAULT_DESIGN.wallThickness) / DEFAULT_DESIGN.width,
    )
    const endStudLengths = result.cutGroups
      .filter((group) => group.label === 'Left end stud')
      .map((group) => group.length)
    const maximumEndStud = DEFAULT_DESIGN.wallHeight
      + roofRiseForDesign(DEFAULT_DESIGN) * (DEFAULT_DESIGN.width - DEFAULT_DESIGN.wallThickness) / DEFAULT_DESIGN.width

    expect(result.cutGroups.find((group) => group.label === 'Left end top plate')?.length).toBe(Math.round(endPlateLength))
    expect(Math.max(...endStudLengths)).toBe(Math.round(maximumEndStud))
  })

  it('requires the selected wall timber depth to match the requested thickness', () => {
    const design = { ...DEFAULT_DESIGN, wallThickness: 145 }

    expect(wallSectionForThickness(145)).toBe('45 x 145')
    expect(validateDesign(design)).toContain('Wall timber depth must match the selected wall thickness.')
    expect(validateDesign({
      ...design,
      stock: { ...design.stock, wall: { ...design.stock.wall, section: '45 x 145' } },
    })).toEqual([])
  })

  it('derives roof rise from an adjustable slope and permits rises below 100 mm', () => {
    const design = { ...DEFAULT_DESIGN, width: 1200, roofSlopePercent: 5 }

    expect(roofRiseForDesign(design)).toBe(60)
    expect(validateDesign(design)).toEqual([])
    expect(validateDesign({ ...design, roofSlopePercent: 0.05 })).toContain('Roof slope must be between 0.1% and 100%.')
  })
})

describe('local design storage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('exports and imports all design settings as versioned JSON', () => {
    const json = serializeDesignJson(DEFAULT_DESIGN)
    const exported = JSON.parse(json)

    expect(exported).toMatchObject({ format: 'frameplan-design', version: 3 })
    expect(exported.design).not.toHaveProperty('roofRise')
    expect(exported.design).not.toHaveProperty('wallThickness')
    expect(parseDesignJson(json)).toEqual(DEFAULT_DESIGN)
  })

  it('ignores legacy rise values when a slope percentage is present', () => {
    const legacyJson = JSON.stringify({
      format: 'frameplan-design',
      version: 2,
      design: { ...DEFAULT_DESIGN, roofRise: 50 },
    })

    expect(parseDesignJson(legacyJson).roofSlopePercent).toBe(DEFAULT_DESIGN.roofSlopePercent)
  })

  it('migrates version-one rise settings to a roof slope percentage', () => {
    const { roofSlopePercent: _slopePercent, ...legacyDesign } = DEFAULT_DESIGN
    const json = JSON.stringify({
      format: 'frameplan-design',
      version: 1,
      design: { ...legacyDesign, roofRise: 100, width: 8000 },
    })

    expect(parseDesignJson(json).roofSlopePercent).toBe(1.25)
  })

  it('rejects malformed or invalid settings JSON', () => {
    expect(() => parseDesignJson('{invalid')).toThrow('The selected file is not valid JSON.')
    const invalidDesign = { ...DEFAULT_DESIGN, wallThickness: 145 }
    expect(() => parseDesignJson(JSON.stringify({ design: invalidDesign }))).toThrow('Saved wall thickness does not match the wall timber section.')
  })

  it('saves and reloads a validated design', () => {
    let storedValue: string | null = null
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => storedValue,
        setItem: (_key: string, value: string) => { storedValue = value },
      },
    })

    saveDesign(DEFAULT_DESIGN)

    expect(loadDesign()).toEqual(DEFAULT_DESIGN)
  })

  it('surfaces malformed saved design data', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => '{not json',
        setItem: () => undefined,
      },
    })

    expect(() => loadDesign()).toThrow('Saved design data could not be read.')
  })

  it('migrates saved openings to the front wall when no wall was stored', () => {
    const oldDesign = {
      ...DEFAULT_DESIGN,
      wallThickness: undefined,
      roofSlopePercent: undefined,
      roofRise: 900,
      openings: DEFAULT_DESIGN.openings.map(({ wall: _wall, ...opening }) => opening),
    }
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => JSON.stringify({ design: oldDesign }),
        setItem: () => undefined,
      },
    })

    const loadedDesign = loadDesign()
    expect(loadedDesign.openings.every((opening) => opening.wall === 'front')).toBe(true)
    expect(loadedDesign.wallThickness).toBe(89)
  })
})
