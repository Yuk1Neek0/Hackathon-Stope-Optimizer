import { useState } from 'react'

const GROUPS = [
  {
    items: [
      { id: 'intro',    title: 'Welcome to OreVista' },
      { id: 'workflow', title: 'Typical Workflow' },
    ],
  },
  {
    label: 'USING THE APP',
    items: [
      { id: 'viewer',    title: '3D Viewer Controls',     hint: 'rotate · pan · zoom · click' },
      { id: 'cutoff',   title: 'Cutoff Grade Methods',   hint: 'WAG / NSV filter' },
      { id: 'algorithm',title: 'Optimization Algorithm', hint: 'DP + Rust/Rayon' },
      { id: 'results',  title: 'Reading the Results',    hint: 'metrics · stope table · export' },
    ],
  },
  {
    label: 'PARAMETERS',
    items: [
      { id: 'params',  title: 'Economic Parameters',   hint: '$50/t mining · 92% rec.' },
      { id: 'csv',     title: 'CSV Block Model Format' },
      { id: 'compare', title: 'Compare Scenarios',     hint: 'side-by-side cutoff runs' },
    ],
  },
  {
    label: 'BACKGROUND',
    items: [
      { id: 'mining',   title: 'Mining Background',      hint: 'stopes · cutoff · NSR' },
      { id: 'parallel', title: 'Parallel Computing',     hint: 'why many cores = faster' },
      { id: 'tech',     title: 'Technology Stack',       hint: 'React · FastAPI · Rust' },
      { id: 'perf',     title: 'Performance Journey',    hint: 'v1 18s → v6 88ms' },
      { id: 'about',    title: 'About OreVista' },
    ],
  },
]

const S = { marginTop: 14 }  // shorthand for section spacing

const CONTENT = {
  intro: {
    title: 'Welcome to OreVista',
    body: (
      <>
        <p>OreVista is a <strong>3D stope shape optimizer</strong> for underground gold mining. Think of it as a very fast "best placement" engine: given a 3D map of how much gold is in the ground, it figures out exactly where to dig — and where not to — so that you pull out the most gold for the least cost.</p>

        <h4 style={S}>What is a block model?</h4>
        <p>A block model is a 3D grid that divides the entire ore deposit into small cubes (called <em>blocks</em>). Each block has two key values:</p>
        <ul style={{ marginTop: 6 }}>
          <li><strong>Gold grade (AU)</strong> — how much gold is in that cube, in grams per tonne (g/t)</li>
          <li><strong>Density</strong> — how heavy the rock is, in tonnes per cubic metre (t/m³)</li>
        </ul>
        <p style={{ marginTop: 8 }}>The hackathon block model has <strong>85 × 152 × 86 = ~1.1 million blocks</strong>, each 5 × 5 × 5 metres.</p>

        <h4 style={S}>Hackathon Specification</h4>
        <table className="help-table">
          <tbody>
            <tr><td>Stope Length (X)</td><td>20 m — spans 4 blocks side by side</td></tr>
            <tr><td>Stope Thickness (Y)</td><td>5 m — exactly 1 block thick</td></tr>
            <tr><td>Stope Height (Z)</td><td>30 m — spans 6 blocks tall</td></tr>
            <tr><td>Block size</td><td>5 × 5 × 5 m each</td></tr>
            <tr><td>Minimum cutoff grade</td><td>10 g/t Au (WAG method)</td></tr>
            <tr><td>Constraint</td><td>No two stopes may overlap</td></tr>
          </tbody>
        </table>

        <h4 style={S}>What problem does OreVista solve?</h4>
        <p>With ~370,000 possible stope positions, choosing which ones to mine is not trivial — you cannot just pick the top N by grade, because many will overlap each other. OreVista finds the <strong>non-overlapping subset</strong> with maximum total gold value, in under 100 milliseconds.</p>

        <div className="help-callout help-tip" style={{ marginTop: 12 }}>
          <strong>Key insight:</strong> The non-overlapping constraint makes this a classic 1D weighted interval scheduling problem on each row of blocks — solvable optimally in linear time using dynamic programming, not brute force.
        </div>
      </>
    ),
  },

  workflow: {
    title: 'Typical Workflow',
    body: (
      <>
        <p style={{ marginBottom: 12, color: '#9ca3af' }}>From loading data to exporting results — here is the full step-by-step flow:</p>
        <ol className="help-steps">
          {[
            ['Load block model', 'The hackathon dataset loads automatically on startup. You can also click ↑ Upload Dataset in the top bar to load a different block model CSV file.'],
            ['Set cutoff grade', 'In the left sidebar, drag the WAG Mode slider. The default is 10 g/t — the official hackathon minimum. Raising it selects fewer, higher-grade stopes. Lowering it selects more stopes but at lower average grade.'],
            ['Adjust economics (optional)', 'Click "Economic Parameters" in the sidebar to expand cost inputs. The live gold price is auto-fetched from a public exchange rate API every 60 seconds.'],
            ['Run optimization', 'Click ▶ Run Optimization. The Rust engine evaluates all 370,000 candidate positions and returns the optimal stope set in under 100 ms. Results appear in the right panel.'],
            ['Explore the 3D view', 'The main panel shows your stopes as coloured boxes. Rotate with left-drag, pan with right-drag, zoom with scroll. Click any stope to see its individual grade, tonnage, and net value.'],
            ['Compare scenarios', 'Switch to the Compare tab. Enter two different cutoff grades (e.g. 10 g/t vs 3 g/t) to see a side-by-side comparison of how the mine plan changes.'],
            ['Check the Grade–Tonnage curve', 'The GT Curve tab plots how total tonnes and average grade change as cutoff varies from 0 to 30 g/t. This is a standard mine planning sensitivity tool.'],
            ['Export results', 'Use ↓ DXF inside the 3D viewer to download CAD-ready stope outlines. Use ↓ Export CSV in the report panel to get a spreadsheet of all stope metrics.'],
          ].map(([title, desc], i) => (
            <li key={i}>
              <span className="step-num">{i + 1}</span>
              <div><strong>{title}</strong><br />{desc}</div>
            </li>
          ))}
        </ol>
      </>
    ),
  },

  viewer: {
    title: '3D Viewer Controls',
    body: (
      <>
        <p style={{ color: '#9ca3af', marginBottom: 10 }}>The 3D viewer uses WebGL (the same technology as browser games) to render up to 370,000 stope boxes and 1+ million ore blocks at interactive frame rates.</p>

        <h4>Mouse controls</h4>
        <table className="help-table">
          <thead><tr><th>Action</th><th>Control</th></tr></thead>
          <tbody>
            <tr><td>Rotate view</td><td>Left-click and drag</td></tr>
            <tr><td>Pan (slide sideways)</td><td>Right-click and drag</td></tr>
            <tr><td>Zoom in / out</td><td>Scroll wheel</td></tr>
            <tr><td>Select a stope</td><td>Left-click on a box</td></tr>
            <tr><td>Snip / filter visible area</td><td>✂ Snip → drag a rectangle over the 3D view</td></tr>
            <tr><td>Screenshot full view</td><td>Screenshot button (top-right toolbar)</td></tr>
            <tr><td>Screenshot cropped area</td><td>✂ Crop → drag selection rectangle</td></tr>
          </tbody>
        </table>

        <h4 style={S}>Camera presets</h4>
        <p>These buttons instantly jump the camera to standard mining section views:</p>
        <table className="help-table">
          <tbody>
            <tr><td><kbd>3D</kbd></td><td>Free perspective — rotate to any angle</td></tr>
            <tr><td><kbd>Long Section</kbd></td><td>Looking north — shows length (X) vs elevation (Z)</td></tr>
            <tr><td><kbd>Plan View</kbd></td><td>Looking straight down — shows a map view (X–Y)</td></tr>
            <tr><td><kbd>Cross Section</kbd></td><td>Looking east — shows width (Y) vs elevation (Z)</td></tr>
          </tbody>
        </table>

        <h4 style={S}>Overlay toggles</h4>
        <table className="help-table">
          <tbody>
            <tr><td><strong>Stopes</strong></td><td>Show/hide the optimized stope boxes</td></tr>
            <tr><td><strong>Ore Body</strong></td><td>Show/hide the background heatmap of ore grades (blue = low, red = high)</td></tr>
            <tr><td><strong>DXF</strong></td><td>Show/hide any uploaded DXF constraint geometry (e.g. existing workings)</td></tr>
          </tbody>
        </table>

        <h4 style={S}>Coordinate system</h4>
        <p>Mining uses a different axis naming convention from standard 3D graphics. Here is how they map:</p>
        <table className="help-table">
          <thead><tr><th>Mining term</th><th>Meaning</th><th>3D viewer axis</th></tr></thead>
          <tbody>
            <tr><td>Easting (X)</td><td>East–west position</td><td>X → (left–right)</td></tr>
            <tr><td>Northing (Y)</td><td>North–south position</td><td>Z (horizontal depth into screen)</td></tr>
            <tr><td>Elevation / RL (Z)</td><td>Height above sea level</td><td>Y ↑ (up–down)</td></tr>
          </tbody>
        </table>
      </>
    ),
  },

  cutoff: {
    title: 'Cutoff Grade Methods',
    body: (
      <>
        <p>A <strong>cutoff grade</strong> is the minimum gold concentration a stope must have before it is worth mining. Stopes below cutoff are left in the ground — the cost of mining them would exceed the gold revenue.</p>

        <h4 style={S}>WAG Mode — Weighted Average Grade (official hackathon method)</h4>
        <p>WAG is the average gold grade of all blocks inside a stope, weighted by how heavy each block is (density). Denser rock contributes more mass, so it gets more weight in the average:</p>
        <pre className="help-code">WAG = Σ(density_i × grade_i) / Σ(density_i)</pre>
        <p>Example: if a stope has two halves — one at 2.7 t/m³ and 20 g/t, one at 2.5 t/m³ and 5 g/t:</p>
        <pre className="help-code">{`WAG = (2.7×20 + 2.5×5) / (2.7 + 2.5)
    = (54 + 12.5) / 5.2
    = 12.8 g/t  ✓ above 10 g/t cutoff → include`}</pre>
        <p>A plain (unweighted) average would give 12.5 g/t — density-weighting gives the more accurate number because more tonnes are at the denser end.</p>

        <h4 style={S}>NSV Filter — Net Smelter Value (economic method)</h4>
        <p>NSV goes beyond grade and asks: <em>"After paying all the bills, does this stope make money?"</em> It subtracts every cost from the gold revenue:</p>
        <pre className="help-code">{`contained_oz  = grade × density × volume / 31.1035
recovered_oz  = contained_oz × recovery% × (1 − dilution%)

revenue  = recovered_oz × gold_price × (1 − royalty%)
costs    = (mining + processing + G&A + capex) × tonnes
         + refining_cost × recovered_oz

NSV = revenue − costs`}</pre>
        <p>If NSV &lt; 0, the stope loses money — it is excluded even if its grade is above the WAG cutoff.</p>

        <h4 style={S}>Lane's Theory — breakeven cutoff grade</h4>
        <p>This is the theoretical lowest cutoff at which a mine breaks even. It is derived from costs and revenue per tonne:</p>
        <pre className="help-code">{`Breakeven cutoff (g/t) =
  total_cost_per_tonne
  ─────────────────────────────────────────────
  gold_price × recovery × (1−royalty) × (1−dilution)
  × density × (block_volume / 31.1035)`}</pre>

        <div className="help-callout help-tip" style={{ marginTop: 12 }}>
          <strong>For the hackathon:</strong> Use WAG mode at 10 g/t. NSV mode and breakeven grade are shown as real-world extensions — they demonstrate that the tool can be used for actual mine planning decisions, not just the competition spec.
        </div>
      </>
    ),
  },

  algorithm: {
    title: 'Optimization Algorithm',
    body: (
      <>
        <p style={{ color: '#9ca3af', marginBottom: 12 }}>The optimizer runs in four sequential stages. Each stage feeds its output into the next.</p>

        <div className="help-pipeline">
          {[
            ['Stage 0', 'CSV Parse — Polars reads the block model file and builds 3D arrays (grids) for grade and density in memory'],
            ['Stage 1', 'Prefix Sum Precompute — Rust calculates the WAG, gold oz, and tonnes for every possible stope position at once, using the 3D sliding window trick'],
            ['Stage 2', 'Z-Offset Search — try 6 different vertical alignments of the stope grid, pick the one that maximises total gold above cutoff'],
            ['Stage 3', '1D Dynamic Programming — for each horizontal row of blocks, find the best non-overlapping set of stopes using DP; all rows run in parallel'],
          ].map(([label, desc], i, arr) => (
            <div key={label}>
              <div className="pipe-stage"><span className="pipe-label">{label}</span><span className="pipe-desc">{desc}</span></div>
              {i < arr.length - 1 && <div className="pipe-arrow">↓</div>}
            </div>
          ))}
        </div>

        <h4 style={S}>The prefix sum trick — why Stage 1 is fast</h4>
        <p>Naively, computing the WAG for one stope means adding up 4×1×6 = 24 block values. For 370,000 stopes that is 8.9 million additions. And you need to redo it every time the cutoff changes.</p>
        <p style={{ marginTop: 8 }}>A <strong>3D prefix sum</strong> (also called a summed area table) precomputes running totals across the entire grid once. After that, the WAG of any rectangle — no matter how large — can be looked up in exactly 8 arithmetic operations using the inclusion-exclusion principle:</p>
        <pre className="help-code">{`# Any rectangular sum in O(1):
box_sum = P[x2,y2,z2] - P[x1,y2,z2] - P[x2,y1,z2]
        - P[x2,y2,z1] + P[x1,y1,z2] + P[x1,y2,z1]
        + P[x2,y1,z1] - P[x1,y1,z1]
# (P is the precomputed prefix sum array)`}</pre>
        <p>The result: Stage 1 precomputes once in ~30 ms, then every stope WAG lookup is instant.</p>

        <h4 style={S}>Dynamic programming — why Stage 3 is optimal</h4>
        <p>Think of one row of blocks along the X direction. You have N candidate stopes in that row, and you want to pick the highest-value non-overlapping subset. Brute force would try every possible combination — that is 2ᴺ possibilities, which is billions for N=30.</p>
        <p style={{ marginTop: 8 }}>Dynamic programming breaks the problem into a sequence of simple decisions: for each stope position i, you only need to decide <em>take it or skip it</em>:</p>
        <pre className="help-code">{`dp[i] = max(
  dp[i-1],                     // skip stope i, keep best so far
  value[i] + dp[i - stride]   // take stope i (can't overlap last)
)
# stride = stope_length in blocks = 4`}</pre>
        <p>This reduces 2ᴺ exponential work to <strong>O(N) — linear</strong>. For N=85 blocks it is 85 steps instead of 38 septillion.</p>

        <h4 style={S}>Why not brute force?</h4>
        <table className="help-table">
          <thead><tr><th>Approach</th><th>Work for N=85</th><th>Feasible?</th></tr></thead>
          <tbody>
            <tr><td>Brute force (try all subsets)</td><td>2⁸⁵ ≈ 38 septillion operations</td><td>No — heat death of universe</td></tr>
            <tr><td>Dynamic programming</td><td>85 operations</td><td>Yes — microseconds</td></tr>
          </tbody>
        </table>
      </>
    ),
  },

  results: {
    title: 'Reading the Results',
    body: (
      <>
        <h4>Summary metric grid</h4>
        <p style={{ color: '#9ca3af', marginBottom: 8 }}>The nine cards on the right panel give a quick summary of the entire mine plan:</p>
        <table className="help-table">
          <thead><tr><th>Metric</th><th>What it means</th><th>How it is calculated</th></tr></thead>
          <tbody>
            <tr><td>Stopes</td><td>How many stopes were selected</td><td>Count of DP-selected stopes</td></tr>
            <tr><td>Ore Tonnes</td><td>Total rock that will be mined</td><td>Σ(density × volume) per stope, including dilution</td></tr>
            <tr><td>Head Grade</td><td>Average gold concentration across all stopes</td><td>Weighted average WAG (g/t)</td></tr>
            <tr><td>Contained Au</td><td>Total in-situ gold — still in the ground</td><td>Σ(grade × density × volume / 31.1)</td></tr>
            <tr><td>Recovered Au</td><td>Gold you actually sell after losses</td><td>Contained Au × recovery% × (1−dilution%)</td></tr>
            <tr><td>Total NSR</td><td>Total money made after all costs</td><td>Σ(revenue − costs) per stope</td></tr>
            <tr><td>Total Mined</td><td>All rock moved including waste dilution</td><td>Ore tonnes / (1−dilution%)</td></tr>
            <tr><td>Dilution</td><td>How much waste mixed into ore</td><td>Fixed at 15% (configurable)</td></tr>
            <tr><td>Avg NSR/stope</td><td>Average net value per excavation</td><td>Total NSR ÷ stope count</td></tr>
          </tbody>
        </table>

        <h4 style={S}>Full stope table</h4>
        <p>Click <strong>View All Stopes ↗</strong> in the results panel to open a searchable table of every individual stope. Each row shows:</p>
        <ul style={{ marginTop: 6 }}>
          <li><strong>ID</strong> — unique stope identifier</li>
          <li><strong>X, Y, Z</strong> — centroid coordinates of the stope centre (metres)</li>
          <li><strong>WAG</strong> — weighted average gold grade (g/t)</li>
          <li><strong>Contained Au</strong> — in-situ gold in that stope (oz)</li>
          <li><strong>Recovered Au</strong> — saleable gold after recovery and dilution losses (oz)</li>
          <li><strong>Tonnes</strong> — rock mass of that stope</li>
          <li><strong>NSR</strong> — net value of that stope in dollars ($)</li>
        </ul>

        <h4 style={S}>Export options</h4>
        <table className="help-table">
          <tbody>
            <tr><td><strong>↓ DXF</strong></td><td>CAD drawing file — open in AutoCAD, MicroStation, or Leapfrog. Contains the 3D outline of every stope as a solid box entity.</td></tr>
            <tr><td><strong>↓ Export CSV</strong></td><td>Spreadsheet of all stope metrics — import into Excel, Datamine, or any mine planning software.</td></tr>
          </tbody>
        </table>
      </>
    ),
  },

  params: {
    title: 'Economic Parameters',
    body: (
      <>
        <p style={{ color: '#9ca3af', marginBottom: 10 }}>These values determine whether a stope is economically viable and how much it is worth. All are adjustable in the sidebar under "Economic Parameters".</p>

        <table className="help-table">
          <thead><tr><th>Parameter</th><th>Default</th><th>What it represents</th></tr></thead>
          <tbody>
            <tr><td>Gold Price</td><td>Live spot</td><td>Current market price of gold per troy oz, auto-fetched every 60 s</td></tr>
            <tr><td>Royalty</td><td>3%</td><td>% of revenue paid to government or a streaming agreement holder before costs</td></tr>
            <tr><td>Mining Cost</td><td>$50/t</td><td>Cost to drill, blast, load, and haul one tonne of rock to surface</td></tr>
            <tr><td>Processing Cost</td><td>$18/t</td><td>Cost to crush, grind, and leach one tonne through the processing plant (CIL/CIP)</td></tr>
            <tr><td>Refining Cost</td><td>$20/oz</td><td>Cost to smelt the concentrate into doré bars and ship to a refinery</td></tr>
            <tr><td>G&A Overhead</td><td>$5/t</td><td>General and administrative fixed costs (offices, management, IT) spread per tonne</td></tr>
            <tr><td>Sustaining CapEx</td><td>$5/t</td><td>Capital spent on underground development and equipment maintenance per tonne</td></tr>
            <tr><td>Dilution</td><td>15%</td><td>% of waste rock accidentally mixed with ore at stope walls during blasting</td></tr>
            <tr><td>Mining Recovery</td><td>90%</td><td>% of ore actually extracted — 10% left as pillars or inaccessible zones</td></tr>
          </tbody>
        </table>

        <h4 style={S}>Full NSR calculation (step by step)</h4>
        <pre className="help-code">{`Step 1 — how much gold is in the stope?
  contained_oz = WAG × density × volume / 31.1035
                 (31.1035 converts grams to troy ounces)

Step 2 — how much gold will we actually sell?
  recovered_oz = contained_oz × recovery% × (1 − dilution%)
                 (losses from pillars + waste dilution)

Step 3 — what is the revenue?
  revenue = recovered_oz × gold_price × (1 − royalty%)

Step 4 — what are the total costs?
  costs = (mining + processing + G&A + capex) × ore_tonnes
        + refining × recovered_oz

Step 5 — net value
  NSR = revenue − costs`}</pre>

        <div className="help-callout help-tip" style={{ marginTop: 10 }}>
          <strong>Sensitivity tip:</strong> Gold price has the biggest leverage. A 10% rise in gold price typically shifts the breakeven cutoff by 0.5–1.5 g/t — opening up many more viable stopes.
        </div>
      </>
    ),
  },

  csv: {
    title: 'CSV Block Model Format',
    body: (
      <>
        <p>A block model CSV is a table where each row represents one 5×5×5 m cube of rock. The file is exported from geological modelling software (Vulcan, Datamine, Leapfrog, Surpac) and imported into OreVista.</p>

        <h4 style={S}>Example file</h4>
        <pre className="help-code">{`Model Origin,4500,3600,-600
Cell Sizes,5,5,5
Number of Cells,300,60,200
IJK,XC,YC,ZC,XINC,YINC,ZINC,AU,DENSITY
1,4502.5,3602.5,-597.5,5,5,5,8.234,2.71
2,4502.5,3607.5,-597.5,5,5,5,3.112,2.69
3,4502.5,3612.5,-597.5,5,5,5,0.041,2.65
...`}</pre>

        <h4 style={S}>Required columns</h4>
        <table className="help-table">
          <thead><tr><th>Column</th><th>Meaning</th><th>Units</th></tr></thead>
          <tbody>
            <tr><td><code>XC</code></td><td>Block centre Easting (X coordinate)</td><td>metres</td></tr>
            <tr><td><code>YC</code></td><td>Block centre Northing (Y coordinate)</td><td>metres</td></tr>
            <tr><td><code>ZC</code></td><td>Block centre Elevation (Z / RL)</td><td>metres</td></tr>
            <tr><td><code>AU</code></td><td>Gold grade of this block</td><td>grams per tonne (g/t)</td></tr>
            <tr><td><code>DENSITY</code></td><td>Bulk density of this block</td><td>tonnes per cubic metre (t/m³)</td></tr>
          </tbody>
        </table>

        <h4 style={S}>How the parser works</h4>
        <ul style={{ marginTop: 6 }}>
          <li>Read with <strong>Polars</strong> — a fast DataFrame library written in Rust, handles 500 MB files in ~2 seconds</li>
          <li>Header rows are optional — the parser detects grid spacing automatically from XC/YC/ZC values</li>
          <li>After the first load, the computed WAG grid is saved as a <code>.gridcache</code> binary file — the next run skips re-parsing and loads in ~0.03 s</li>
          <li>Blocks with missing AU or DENSITY default to 0 (treated as barren waste)</li>
        </ul>

        <div className="help-callout help-tip" style={{ marginTop: 10 }}>
          <strong>File size guide:</strong> The hackathon model is ~85 MB (1.1M blocks). OreVista has been tested up to 500 MB / ~5M blocks.
        </div>
      </>
    ),
  },

  compare: {
    title: 'Compare Scenarios',
    body: (
      <>
        <p>The Compare tab runs the full optimizer <strong>twice in parallel</strong> — once for Scenario A and once for Scenario B — and shows a side-by-side results table so you can instantly see the trade-offs.</p>

        <h4 style={S}>What you can change per scenario</h4>
        <table className="help-table">
          <tbody>
            <tr><td><strong>Cutoff Grade</strong></td><td>Independent WAG threshold for each scenario (g/t)</td></tr>
            <tr><td><strong>Z Level Start</strong></td><td>Which vertical alignment offset to use (0–5 blocks = 0–25 m). "Auto" picks the best automatically.</td></tr>
            <tr><td><strong>Mining Cost</strong></td><td>Can model different mining methods (e.g. cut-and-fill vs longhole)</td></tr>
            <tr><td><strong>Processing Cost</strong></td><td>Different ore hardness or plant routes</td></tr>
            <tr><td><strong>Royalty, Refining, G&A, CapEx</strong></td><td>All independently adjustable per scenario</td></tr>
            <tr><td><strong>Gold Price</strong></td><td>Shared from live feed — both scenarios always use the same price</td></tr>
          </tbody>
        </table>

        <h4 style={S}>Result table columns</h4>
        <table className="help-table">
          <tbody>
            <tr><td>Stopes</td><td>Number of stopes selected in each scenario</td></tr>
            <tr><td>Ore Tonnes</td><td>Total tonnes of ore mined</td></tr>
            <tr><td>Head Grade</td><td>Weighted average Au grade (g/t)</td></tr>
            <tr><td>Contained Au</td><td>In-situ gold (oz)</td></tr>
            <tr><td>Recovered Au</td><td>Saleable gold after dilution and recovery losses (oz)</td></tr>
            <tr><td>Total NSR</td><td>Net Smelter Return — total profit ($)</td></tr>
            <tr><td><strong>Δ</strong></td><td>% difference of Scenario B versus Scenario A — green = B is better, red = B is worse</td></tr>
          </tbody>
        </table>

        <h4 style={S}>Classic use case: selective vs bulk mining</h4>
        <div className="help-callout help-tip">
          <strong>Scenario A</strong> = 10 g/t cutoff → high-grade selective mining. Fewer stopes, higher grade, lower processing cost per oz.<br /><br />
          <strong>Scenario B</strong> = 3 g/t cutoff → bulk mining. More stopes, lower grade, more tonnes processed. Often wins on total NSR despite lower grade because there are simply more ounces.
        </div>
      </>
    ),
  },

  mining: {
    title: 'Mining Background',
    body: (
      <>
        <h4>What is a stope?</h4>
        <p>A <strong>stope</strong> is an underground cavity left behind after ore has been extracted. In practice it works like this:</p>
        <ol style={{ marginTop: 8, paddingLeft: 20, lineHeight: 1.8 }}>
          <li>Geologists identify a zone of rock with enough gold to be worth mining</li>
          <li>Miners drill a grid of blast holes into the rock</li>
          <li>Explosives break the rock into fragments</li>
          <li>Mucking equipment loads the broken rock onto trucks or conveyor</li>
          <li>The void left behind is the stope</li>
        </ol>
        <p style={{ marginTop: 8 }}>OreVista uses a <strong>fixed stope shape of 20 × 5 × 30 m</strong> — a standard longhole open stope used in narrow-vein gold mining.</p>

        <h4 style={S}>What is cutoff grade?</h4>
        <p>The <strong>cutoff grade</strong> is the minimum gold concentration at which it is economically worthwhile to mine. Below this threshold, the cost of mining + processing exceeds the gold revenue — so you leave it in the ground.</p>
        <pre className="help-code">{`Rule of thumb:
  grade > cutoff  →  mine it (ore)
  grade < cutoff  →  leave it (waste)`}</pre>
        <p>The hackathon specifies a minimum cutoff of <strong>10 g/t</strong> — meaning each stope's weighted average grade must be at least 10 grams of gold per tonne of rock.</p>

        <h4 style={S}>What does g/t mean?</h4>
        <p>Grams per tonne (g/t). One tonne of rock = 1,000 kg. At 10 g/t, there are 10 grams (about the weight of two raisins) of gold dissolved through 1,000 kg of rock. That sounds tiny — but gold is worth ~$100,000/kg, so even 10 g/t can be highly profitable.</p>

        <h4 style={S}>What is NSR / NSV?</h4>
        <p><strong>Net Smelter Return (NSR)</strong> or <strong>Net Smelter Value (NSV)</strong> is the actual money a stope earns after every cost is subtracted. It is the bottom-line economic value of mining that particular block of ground.</p>

        <h4 style={S}>What is dilution?</h4>
        <p>When blasting, the explosion never breaks exactly along the intended boundary. Waste rock from the stope walls gets mixed in with the ore. This is <strong>dilution</strong>.</p>
        <pre className="help-code">{`At 15% dilution:
  Mine 100 t ore → actually haul 118 t mixed material
  Effective grade drops from 10 g/t to ~8.5 g/t
  Extra 18 t waste still costs money to process`}</pre>

        <h4 style={S}>What is mining recovery?</h4>
        <p>Even with good blasting, some ore is left behind — stuck in corners, left as pillars for roof support, or simply inaccessible. <strong>Mining recovery</strong> is the % of ore that actually gets extracted. At 90%, 10% of the gold stays in the ground.</p>

        <h4 style={S}>What is WAG?</h4>
        <p><strong>Weighted Average Grade</strong> — the average gold grade of all blocks in a stope, weighted by how heavy each block is. Denser blocks contribute more mass and therefore more weight to the average. This gives a more accurate picture than a simple average when rock density varies across the stope.</p>
        <pre className="help-code">WAG = Σ(density_i × grade_i) / Σ(density_i)</pre>

        <h4 style={S}>What is a troy ounce?</h4>
        <p>Gold is traded internationally in <strong>troy ounces</strong> (oz t), not grams. One troy ounce = 31.1035 grams. So when you see a gold price of "$3,200/oz", that is the price for 31.1 grams of pure gold.</p>
        <pre className="help-code">gold_oz = gold_grams / 31.1035</pre>
      </>
    ),
  },

  parallel: {
    title: 'Parallel Computing',
    body: (
      <>
        <p>Parallel computing is the idea of doing many calculations <strong>at the same time</strong> instead of one after another. It is the single biggest reason OreVista is fast.</p>

        <h4 style={S}>The supermarket analogy</h4>
        <p>Imagine a supermarket with 100 customers to serve:</p>
        <ul style={{ marginTop: 6 }}>
          <li><strong>Serial (one cashier):</strong> serve customer 1, then 2, then 3 ... takes 100 minutes</li>
          <li><strong>Parallel (10 cashiers):</strong> all 10 serve at once — done in ~10 minutes</li>
        </ul>
        <p style={{ marginTop: 8 }}>Parallel computing opens more "cashier lanes" on your CPU. A modern laptop has 8–16 cores — 8–16 independent calculation units that can all run at the same time.</p>

        <h4 style={S}>What is a CPU core?</h4>
        <p>A CPU (processor) contains multiple <strong>cores</strong> — each core is a complete independent calculation unit. A quad-core CPU can genuinely do 4 calculations simultaneously. Modern laptops typically have 8–16 cores.</p>
        <table className="help-table">
          <tbody>
            <tr><td>1 core × 1 task at a time</td><td>Serial computing</td></tr>
            <tr><td>N cores × N tasks at a time</td><td>Parallel computing</td></tr>
            <tr><td>OreVista on 8 cores</td><td>~8× faster than serial Python</td></tr>
          </tbody>
        </table>

        <h4 style={S}>Why Python alone can't use multiple cores — the GIL</h4>
        <p>Python has a built-in safety lock called the <strong>GIL (Global Interpreter Lock)</strong>. It prevents two Python threads from running simultaneously, even if you have 16 cores. This was a design decision made in 1991 to simplify Python's memory management — but it means Python is fundamentally single-threaded for CPU-heavy work.</p>
        <pre className="help-code">{`Python ThreadPool:  "run in parallel"
Reality:            GIL forces them to take turns
Effective speedup:  ~2–3× at best (not 16×)`}</pre>

        <h4 style={S}>How Rust bypasses the GIL</h4>
        <p>OreVista's core optimizer is written in <strong>Rust</strong>, which has no GIL. Rust compiles to native machine code and manages memory through its ownership system rather than locks. It can use every core simultaneously with zero overhead:</p>
        <pre className="help-code">{`Python (GIL):   1 thread truly active at a time
Rust (no GIL):  16 threads truly active at a time
→ 16× parallelism instead of 1×`}</pre>

        <h4 style={S}>Rayon — parallel iterators in Rust</h4>
        <p><strong>Rayon</strong> is a Rust library that makes parallelism as easy as adding two characters to your code. It automatically splits work across all available CPU cores using a <em>work-stealing</em> thread pool:</p>
        <pre className="help-code">{`// Serial: process one strip at a time
strips.iter().map(|s| optimize(s))

// Parallel: process ALL strips simultaneously
strips.par_iter().map(|s| optimize(s))
//    ^^^
//    That's it. Rayon handles the rest.`}</pre>
        <p>OreVista has ~22,500 independent DP strips. Rayon distributes these across all CPU cores. On an 8-core machine, all 22,500 strips are divided into 8 batches — each core processes its batch simultaneously.</p>

        <h4 style={S}>What is "embarrassingly parallel"?</h4>
        <p>A problem is <strong>embarrassingly parallel</strong> when it can be split into completely independent sub-problems — no communication or dependency between them. Stope optimization is perfect: each Y-strip at each Z-level is totally independent of every other strip. You can run them all at the same time with zero coordination cost.</p>

        <h4 style={S}>SIMD — doing 8 maths in 1 instruction</h4>
        <p><strong>SIMD (Single Instruction, Multiple Data)</strong> is a second form of parallelism — inside a single CPU core. Modern CPUs can process 4–8 numbers simultaneously in one clock cycle using special vector registers:</p>
        <pre className="help-code">{`Normal:  add(a1,b1), add(a2,b2), add(a3,b3), add(a4,b4)
         → 4 separate instructions

SIMD:    add([a1,a2,a3,a4], [b1,b2,b3,b4])
         → 1 instruction, 4 results
         → 4× throughput`}</pre>
        <p>OreVista uses <code>f32</code> (32-bit floats) instead of <code>f64</code> (64-bit) for all grid data. Because f32 values are half the size, the CPU can fit twice as many into its SIMD registers — giving another 2× speedup on the prefix sum computation.</p>

        <h4 style={S}>PyO3 — calling Rust from Python</h4>
        <p>The app is written in Python (FastAPI backend) and React (frontend), but the hot computation path calls into Rust via <strong>PyO3</strong>. PyO3 is a bridge that lets you compile Rust code into a Python extension module (<code>.pyd</code> file on Windows). From Python's perspective, it looks like a normal import:</p>
        <pre className="help-code">{`import rust_core  # loads the compiled Rust .pyd

# This call runs Rust code directly:
result = rust_core.optimize_all_rs(grid, cutoff, economics)`}</pre>
        <p>The Rust function runs, uses all CPU cores via Rayon, and returns the result to Python as a JSON string — taking about 88 ms instead of 18 seconds.</p>

        <h4 style={S}>Summary: where parallelism is used in OreVista</h4>
        <table className="help-table">
          <thead><tr><th>Stage</th><th>Type of parallelism</th><th>Effect</th></tr></thead>
          <tbody>
            <tr><td>Stage 1 — prefix sums</td><td>Rayon par_iter + SIMD f32</td><td>All 3 grid dimensions computed simultaneously</td></tr>
            <tr><td>Stage 2 — Z-offset search</td><td>Rayon — 6 candidates in parallel</td><td>Best Z alignment found in 1 pass</td></tr>
            <tr><td>Stage 3 — DP optimization</td><td>Rayon — 22,500 strips in parallel</td><td>All rows solved simultaneously across all cores</td></tr>
            <tr><td>JSON serialization</td><td>Rayon — each thread builds its own output string</td><td>Eliminated the bottleneck of building a single big response</td></tr>
            <tr><td>Compare scenarios</td><td>Python ThreadPoolExecutor — 2 Rust calls in parallel</td><td>Both scenarios compute simultaneously</td></tr>
          </tbody>
        </table>
      </>
    ),
  },

  tech: {
    title: 'Technology Stack',
    body: (
      <>
        <p style={{ color: '#9ca3af', marginBottom: 10 }}>OreVista is built as a local web application — a browser-based UI that talks to a local Python server. No cloud, no internet required after setup.</p>

        <table className="help-table">
          <thead><tr><th>Layer</th><th>Technology</th><th>Why this choice</th></tr></thead>
          <tbody>
            <tr><td>User Interface</td><td>React 18 + Vite</td><td>Component-based UI; Vite builds the production bundle in ~6 s</td></tr>
            <tr><td>3D rendering</td><td>Three.js / React Three Fiber</td><td>WebGL renders 1M+ ore blocks as instanced meshes at 60 fps</td></tr>
            <tr><td>Charts</td><td>Plotly.js</td><td>Interactive grade-tonnage curve with hover, zoom, and download</td></tr>
            <tr><td>Backend API</td><td>FastAPI (Python 3.11)</td><td>Async HTTP server; auto-generates OpenAPI docs; fast cold start</td></tr>
            <tr><td>CSV parsing</td><td>Polars</td><td>Written in Rust — 10× faster than Pandas for large files</td></tr>
            <tr><td>Core optimizer</td><td><strong>Rust + PyO3 + Rayon</strong></td><td>Native multi-core parallelism, no GIL, SIMD-friendly f32 arrays</td></tr>
            <tr><td>Python fallback</td><td>NumPy + ThreadPoolExecutor</td><td>Works even if Rust module fails to load; ~18 s instead of 88 ms</td></tr>
            <tr><td>DXF export</td><td>ezdxf</td><td>Industry-standard CAD format; AutoCAD-compatible</td></tr>
            <tr><td>Gold price feed</td><td>exchangerate.host API</td><td>Free public API; polled every 60 s; falls back to $3,200 if offline</td></tr>
            <tr><td>Portable runtime</td><td>Python 3.11 embeddable</td><td>Entire Python runtime bundled — no install needed on target machine</td></tr>
          </tbody>
        </table>

        <h4 style={S}>What is React?</h4>
        <p>React is a JavaScript library for building user interfaces. Instead of manually updating HTML when data changes, you describe <em>what the UI should look like</em> for any given data state — React figures out the minimum changes needed to update the screen. This makes complex interactive UIs like OreVista's 3D panel + live metric grid practical to build.</p>

        <h4 style={S}>What is FastAPI?</h4>
        <p>FastAPI is a Python web framework for building REST APIs. It automatically converts Python function parameters into HTTP endpoints, validates input data, and generates documentation. OreVista uses it to expose the optimizer and data endpoints that the React frontend calls (e.g. <code>POST /api/optimize</code>).</p>

        <h4 style={S}>What is WebGL / Three.js?</h4>
        <p>WebGL is a browser API that lets JavaScript talk directly to the GPU. Three.js is a library that wraps WebGL in a friendly 3D scene graph. React Three Fiber wraps Three.js further so you can describe 3D scenes using React components. The result: OreVista renders 370,000 semi-transparent stope boxes at 60 fps in a browser tab.</p>

        <h4 style={S}>Why a web app instead of a desktop app?</h4>
        <p>A browser-based frontend means zero installation friction for judges — any machine with a browser works. The Python backend runs locally and serves the frontend as static files, so nothing is sent to the internet. It feels like a website but runs entirely offline.</p>
      </>
    ),
  },

  perf: {
    title: 'Performance Journey',
    body: (
      <>
        <p style={{ color: '#9ca3af', marginBottom: 10 }}>The optimizer started at 18 seconds and reached 88 ms through six iterations. Here is every step and why it helped.</p>

        <table className="help-table">
          <thead><tr><th>Version</th><th>Approach</th><th>XL Model</th><th>Speedup</th></tr></thead>
          <tbody>
            <tr><td>v1</td><td>Serial Python loops — one strip at a time</td><td>~18 s</td><td>1×</td></tr>
            <tr><td>v2</td><td>Python ThreadPoolExecutor — fake parallelism (GIL limited)</td><td>~7.5 s</td><td>2.4×</td></tr>
            <tr><td>v3</td><td>Rust DP, single-threaded — compiled native code, no interpreter overhead</td><td>~2.0 s</td><td>9×</td></tr>
            <tr><td>v4</td><td>Fused Rust pass — DP + metrics + NSR in one loop, half the memory reads</td><td>~1.2 s</td><td>15×</td></tr>
            <tr><td>v5</td><td>Custom serializer (push_fixed / itoa) — integer printing 300 ns → 15 ns</td><td>~1.0 s</td><td>18×</td></tr>
            <tr><td><strong>v6</strong></td><td><strong>f32 grids + parallel JSON via Rayon — all cores, SIMD-width doubled</strong></td><td><strong>~88 ms</strong></td><td><strong>~200×</strong></td></tr>
          </tbody>
        </table>

        <h4 style={S}>v1 → v2: Python threading (+2.4×)</h4>
        <p>Python's <code>ThreadPoolExecutor</code> can run multiple threads, but the GIL prevents true parallelism for CPU work. The 2.4× gain came mainly from better cache utilisation across strips, not true concurrency.</p>

        <h4 style={S}>v2 → v3: Moving to Rust (+3.7×)</h4>
        <p>Rewriting the DP loop in Rust eliminated the Python interpreter overhead (bytecode dispatch, boxing every number as a Python object, garbage collection). Even single-threaded Rust is 3–4× faster than Python for tight numeric loops.</p>

        <h4 style={S}>v3 → v4: Fused single pass (+1.7×)</h4>
        <p>Previously, after the DP found which stopes to select, a second pass computed gold oz, tonnes, and NSR. Fusing both into one loop halved the number of times data was loaded from RAM — memory bandwidth was the bottleneck.</p>

        <h4 style={S}>v4 → v5: Custom integer serializer (+1.2×)</h4>
        <p>Rust's standard <code>to_string()</code> for floats calls a complex rounding algorithm (Grisu3/Dragon4) that takes ~300 ns per number. Since stope coordinates are always multiples of 5 m and grades have 2 decimal places, a custom fixed-point writer (<code>push_fixed</code>) reduced this to ~15 ns — 20× faster per field, with thousands of fields in the response.</p>

        <h4 style={S}>v5 → v6: f32 + parallel JSON (+11×) — the biggest jump</h4>
        <p>Two changes landed simultaneously:</p>
        <ul style={{ marginTop: 6 }}>
          <li><strong>f64 → f32</strong>: Changed all grid arrays from 64-bit to 32-bit floats. This halved memory usage (fewer cache misses) and doubled SIMD throughput — the CPU could process 8 values per instruction instead of 4.</li>
          <li><strong>Parallel JSON serialization</strong>: Previously, all 22,500 strips wrote into a single shared string (serialized). With Rayon, each thread builds its own string independently, then they are concatenated at the end. This eliminated the last serialization bottleneck.</li>
        </ul>

        <h4 style={S}>XL model benchmark specs</h4>
        <table className="help-table">
          <tbody>
            <tr><td>Grid dimensions</td><td>85 × 152 × 86 blocks</td></tr>
            <tr><td>Total blocks</td><td>~1.1 million</td></tr>
            <tr><td>Candidate stope positions</td><td>~370,000</td></tr>
            <tr><td>Independent DP strips</td><td>~22,500</td></tr>
            <tr><td>Final v6 runtime</td><td>88 ms (cold) / 3 ms (grid cached)</td></tr>
          </tbody>
        </table>
      </>
    ),
  },

  about: {
    title: 'About OreVista',
    body: (
      <>
        <p>OreVista was built for <strong>Hackathon 2026</strong> hosted by Laurentian University, School of Engineering.</p>

        <h4 style={S}>Problem statement</h4>
        <p><strong>Part 1 (mandatory):</strong> Given a gold mine block model CSV, find all non-overlapping 20×5×30 m stopes with WAG ≥ 10 g/t that maximise total recovered gold.</p>
        <p style={{ marginTop: 8 }}><strong>Part 2 (extension):</strong> Apply full economic filtering (NSR), multi-scenario comparison, grade-tonnage sensitivity analysis, and CAD export — making the tool genuinely useful for real mine planning.</p>

        <h4 style={S}>Design philosophy</h4>
        <table className="help-table">
          <tbody>
            <tr><td><strong>Speed first</strong></td><td>88 ms optimizer means users can try 20 different cutoffs in the time it used to take to run one. Iteration speed changes how mining engineers explore a deposit.</td></tr>
            <tr><td><strong>Portable</strong></td><td>Runs from a USB drive with no installation. Entire Python + Rust runtime bundled. Works on any Windows machine.</td></tr>
            <tr><td><strong>Transparent</strong></td><td>Every metric shown has a visible formula in this help panel. No black box — judges and engineers can verify every number.</td></tr>
            <tr><td><strong>Industry outputs</strong></td><td>DXF for AutoCAD, CSV for Datamine/Excel. Results drop directly into existing mine planning workflows.</td></tr>
          </tbody>
        </table>

        <h4 style={S}>Limitations and honest assumptions</h4>
        <table className="help-table">
          <tbody>
            <tr><td>Fixed stope geometry</td><td>20×5×30 m only — variable-shape stopes not yet supported</td></tr>
            <tr><td>No geomechanics</td><td>No crown pillar, span, or stability check — a geotechnical engineer would add those constraints</td></tr>
            <tr><td>Uniform dilution</td><td>15% applied to all stopes equally — real dilution varies with rock type and wall conditions</td></tr>
            <tr><td>Single mining method</td><td>Longhole open stoping assumed — cut-and-fill or sublevel caving would have different cost structures</td></tr>
            <tr><td>Single ore zone</td><td>Optimizes one contiguous ore body at a time — multi-lode or multi-seam deposits not yet handled</td></tr>
            <tr><td>Gold only</td><td>By-product silver, copper etc. not included in revenue — pure gold mine model</td></tr>
          </tbody>
        </table>

        <h4 style={S}>What a real mine planner would add next</h4>
        <ul style={{ marginTop: 6 }}>
          <li>Geotechnical constraints (minimum pillar widths, stope span limits)</li>
          <li>Scheduling — in what order to mine the stopes over time</li>
          <li>Variable stope size optimisation</li>
          <li>Multi-element economics (polymetallic deposits)</li>
          <li>Underground infrastructure routing (drives, ramps, ventilation)</li>
        </ul>

        <h4 style={S}>Technical Support</h4>
        <p>For technical questions about OreVista, contact:</p>
        <p style={{ marginTop: 6 }}>
          <a href="mailto:sikai.han@cambriancollege.ca" style={{ color: '#10b981', fontFamily: 'var(--mono)', fontSize: '0.85rem' }}>
            sikai.han@cambriancollege.ca
          </a>
        </p>
      </>
    ),
  },
}

export default function HelpPanel({ initialSection = 'intro' }) {
  const [active, setActive] = useState(initialSection)
  const content = CONTENT[active]

  return (
    <div style={{ display: 'flex', height: '100%', fontFamily: 'Inter, sans-serif' }}>

      {/* ── Left nav — VS Code style ── */}
      <div style={{
        width: 240, flexShrink: 0,
        background: '#1e1e1e',
        borderRight: '1px solid #2d2d2d',
        overflowY: 'auto',
        display: 'flex', flexDirection: 'column',
        paddingTop: 4, paddingBottom: 4,
      }}>
        {GROUPS.map((group, gi) => (
          <div key={gi}>
            {gi > 0 && <div style={{ height: 1, background: '#2d2d2d', margin: '4px 0' }} />}
            {group.label && (
              <div style={{ fontSize: '0.6rem', color: '#5a5a5a', fontWeight: 700, letterSpacing: '0.08em', padding: '6px 20px 2px' }}>
                {group.label}
              </div>
            )}
            {group.items.map(({ id, title, hint }) => (
              <button
                key={id}
                onClick={() => setActive(id)}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
                  width: '100%', padding: '7px 20px',
                  background: active === id ? '#094771' : 'transparent',
                  border: 'none', cursor: 'pointer', textAlign: 'left',
                  borderLeft: `3px solid ${active === id ? '#007acc' : 'transparent'}`,
                  transition: 'background 0.1s',
                }}
                onMouseEnter={e => { if (active !== id) e.currentTarget.style.background = '#2a2d2e' }}
                onMouseLeave={e => { if (active !== id) e.currentTarget.style.background = 'transparent' }}
              >
                <span style={{ fontSize: '0.82rem', color: active === id ? '#ffffff' : '#cccccc', fontWeight: active === id ? 600 : 400 }}>
                  {title}
                </span>
                {hint && (
                  <span style={{ fontSize: '0.65rem', color: '#6b7280', marginTop: 1 }}>{hint}</span>
                )}
              </button>
            ))}
          </div>
        ))}
      </div>

      {/* ── Right content ── */}
      <div style={{
        flex: 1, overflowY: 'auto',
        background: '#252526',
        padding: '24px 28px',
      }}>
        <h2 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#e5e7eb', marginBottom: 16, fontFamily: 'Inter' }}>
          {content.title}
        </h2>
        <div className="help-body">
          {content.body}
        </div>
      </div>

    </div>
  )
}
