# Frameplan

Frameplan is a browser-based planner for small, single-slope timber sheds. The length and width inputs are the exterior wall-face dimensions; the roof overhang is added beyond the walls. Set wall thickness by choosing a supported timber depth; the wall stud section updates to match, and the end walls are sized to fit between the long walls. Configure wall height, roof slope as a percentage, framing spacing, other timber stock, and door/window openings on the front, back, left, or right wall. The roof rise is calculated from the slope and wall width; the planner's recommended minimum is 5% (check the selected roof covering's manufacturer requirements). Switch among roof and floor plans and all four wall elevations. Numbered marks on the drawings match the grouped timber list and board-by-board cutting instructions.

Designs are automatically saved in the current browser's local storage. Use **Export files → Cut list · CSV** to download a CSV, **Settings · JSON** to back up all project settings, or **Import settings · JSON** to load a Frameplan JSON file and replace the current design. Imported settings are validated and saved in the current browser. Use **Restore sample project** to return to the example shed.

## Export

Use **Export files** to print all six numbered drawings and the timber/cutting tables, then choose **Save as PDF** in the browser print dialog. **AutoCAD · DXF** exports the roof and floor plans and all wall elevations in millimetres. **SketchUp Pro · DAE** exports a grouped 3D timber-frame model; import it in SketchUp Pro using **File → Import → COLLADA**. The versioned JSON settings file can be imported in Frameplan to restore a project; roof rise is derived from the slope percentage, and wall thickness from the wall timber section. DXF and DAE are exchange formats, not native DWG or SKP files.

## Development

```sh
npm install
npm run dev
```

Run checks with:

```sh
npm test
npm run lint
npm run build
```

## Deploy to GitHub Pages

The `main` branch deploys automatically to [GitHub Pages](https://lbastiaens.github.io/frameplan/) after the GitHub Actions workflow completes. The workflow can also be started manually from the repository's **Actions** tab.

## Important

The cut optimizer uses the selected stock lengths to minimize the stock-board count and then the remaining offcuts. For very complex layouts its bounded search may return the best layout found without proving it is minimal; the app marks this case. Neither the optimization nor the framing drawing verifies structural capacity, connections, loads, foundations, or local building-code requirements. Treat the results as planning aids and have the design reviewed by a qualified professional before construction.
