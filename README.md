# Blood Horizon

**Blood Horizon** is a 60+ FPS, software-rendered 3D black-hole city-devouring game written in **100% pure [Blood](https://github.com/anomalyco/blood)** (`7,428` lines across 11 modules, zero external packages, zero WebAssembly imports) that compiles to a freestanding **`99,828`-byte (`97.49 KiB` / `99.83 KB`)** WebAssembly binary (**`51,235` bytes gzipped**).

Everything—the 3D triangle rasterizer, inverse-Z buffer, analytical raycast city & Kerr black-hole gravitational lensing shader, 5-tap screen-space metaball blood fluid solver, 3,800-agent spatial-grid crowd AI, 640-vehicle lane traffic simulation, multi-stage destruction & spaghettification physics, analytical SDF vector font & HUD renderer, and 44.1 kHz procedural thrash-metal + SFX synthesizer—lives inside `game.wasm`.

---

## Playing the demo

An active run targets **2–3 minutes**. Start with people and benches in the park, move on to cars and buildings, then return to the city center once the radius reaches **125 m**. The size bar tracks each tier through the final approach to the core.

Each swallow adds area. The amount adjusts with elapsed play time and the current target radius to keep different routes close to the same pace. A 1.5-second cooldown keeps chains of impacts from locking the game in slow motion.

## Highlights & Verified Metrics

The file sizes reflect the current build. Timing measurements are from the original optimization run at `1ff6f7a`.

| Metric | Baseline (`c546014`) | Final Build | Improvement |
| :--- | ---: | ---: | ---: |
| **Raw `game.wasm` size** | `195,848 B` (`191.26 KiB`) | **`99,828 B`** (`97.49 KiB` / `99.83 KB`) | **-49.0%** |
| **Gzip `game.wasm` size** | `82,636 B` (`80.70 KiB`) | **`51,235 B`** (`50.03 KiB`) | **-38.0%** |
| **World generation (`bh_init`)** | `32.66 ms` | **`3.48 ms`** | **9.4× faster** |
| **WASM `bh_tick` (525-frame, 5-stage V8 benchmark)** | `51.75 ms` mean (`0.0% <= 16.67 ms`) | **`11.27–13.12 ms`** mean (`89.5–99.8% <= 16.67 ms`) | **4.0–4.6× faster** |
| **Live Browser Telemetry (Chrome)** | — | **99–101 FPS** (early play) / **72–83 FPS** (61.2m downtown, 30.7k tris, 5.6k pts) | **Sustained 60+ FPS** |
| **Audio synthesis (`bh_audio`, 1024 samples = 23.2 ms)** | — | **`0.045–0.050 ms`** mean (`< 0.25%` CPU) | Real-time |
| **External dependencies** | 3 Blood packages (`motion`, `noise`, `timeline`) | **`0`** (`deps: []`, `caps: []`) | Pure standalone |
| **WebAssembly imports** | `{}` | **`{}`** (zero host imports) | Freestanding |

---

## 100% Pure Blood Architecture

The entire game is pure Blood in `src/` with an empty dependency list in [`package.blood`](package.blood):

```text
Package {
    name: "blood_horizon"
    src: "src"
    entry: "blood_horizon.root"
    deps: []
    caps: []
    test_caps: []
    ffi: Ffi { symbols: ["bh_*"] }
}
```

[`index.html`](index.html) loads `game.wasm` with an empty import object, allocates the two memory arenas via `blood_alloc`, and forwards keyboard, pointer, and virtual joystick input to `bh_tick`. It displays the `960×540` RGBA framebuffer with `ctx.putImageData` and streams 1024-sample mono chunks from `bh_audio` to Web Audio. Pausing stops the browser's frame loop and suspends audio, preserving the current game state.

### Module Map (`7,428` LOC of Pure Blood)

| File | LOC | Role |
| :--- | ---: | :--- |
| [`src/main.blood`](src/main.blood) | 61 | Freestanding WASM exports: `bh_init`, `bh_tick`, `bh_audio`, `bh_root` |
| [`src/constants.blood`](src/constants.blood) | 396 | Unified 2-arena memory layout, entity strides, world/physics/audio constants |
| [`src/math.blood`](src/math.blood) | 296 | Branchless trig (`sin_fast`), SWAR integer RGBA `lerp_rgba`/`scale_rgba`/`pack_rgba`, `rgb_at`, damped springs, easing, 2D noise, 2D/3D curl noise, PRNG |
| [`src/world.blood`](src/world.blood) | 554 | Deterministic 15×15 masterplanned city generator (park, suburbs, midtown, skyline, 36 coastal cliffs, molten core, 640 vehicles, 3,800 crowd) |
| [`src/collision.blood`](src/collision.blood) | 426 | Uniform 32×32 spatial hash grid (`[i32; 6400]`), AABB/circle push-out, hole wall sliding, O(1) crowd steering & 2-pass separation |
| [`src/sim.blood`](src/sim.blood) | 1,413 | Core game loop: movement, slow-mo timeline & impact flash, multi-stage tearing (limbs/vehicles/buildings), 768 detached 3D chunks, blood grid advection, swap-remove particle pool, planetary spew finale |
| [`src/gfx3d.blood`](src/gfx3d.blood) | 1,230 | Exact scanline-span inverse-Z triangle rasterizer, 3D spaghettification vertex warp, flat+fog+horizon face shading, boxes/frustums/spheres/tubes/umbrellas/roofs/cliffs, articulated characters, vehicles, chunks |
| [`src/render.blood`](src/render.blood) | 1,819 | 10-pass software renderer: Early-Z buildings, analytical raycast ground & Kerr lensing, ground contact shadows, props/vehicles/crowd/chunks, 5-tap metaball fluid & reconstruction, fused depth outlines + vignette + grade |
| [`src/hud.blood`](src/hud.blood) | 576 | Analytical SDF rounded cream cards, drop shadows, progress bars, touch and desktop prompts, and bytecode-driven geometric sans-serif SDF vector font |
| [`src/audio.blood`](src/audio.blood) | 299 | 44.1 kHz procedural adaptive soundtrack (calm chimes -> thrash metal + lead solo + double kick + singularity drone) & 16-voice polyphonic SFX |
| [`src/game_tests.blood`](src/game_tests.blood) | 358 | Native `blood test` verification suite (city layout, collision, ragdoll physics and rendering, building opacity, audio transition, demo duration, spew finale) |

---

## Technical Deep Dive

### 1. Unified 2-Arena Linear Memory Layout

All persistent simulation state and scratch buffers are packed into exactly **two** flat slices allocated once at startup via `blood_alloc`:

- **Float Arena `f` (`F_MEM_LEN = 6,683,456` `f32`, ~25.5 MiB):**
  - `OFF_STATE` (`0..256`): simulation scalars, camera springs, audio event ring buffer, blood bounding box
  - `OFF_AUDIO` (`256..1,280`): synthesizer oscillators, filters, sequencer state, 16-voice SFX table
  - `OFF_PCM` (`1,280..2,304`): 1,024-sample mono 44.1 kHz output buffer
  - `OFF_PILE` (`2,304..3,264`): 960-column finale pile heightmap
  - `OFF_CHUNK` (`3,264..15,552`): 768 detached 3D tumbling chunks × 16 floats
  - `OFF_VEH` (`15,552..27,840`): 768 vehicles × 16 floats
  - `OFF_BLDG` (`27,840..44,224`): 1,024 buildings × 16 floats
  - `OFF_PROP` (`44,224..62,656`): 1,536 props × 12 floats
  - `OFF_BLOOD` (`62,656..99,520`): 192×192 ground blood puddle advection grid
  - `OFF_CROWD` (`99,520..165,056`): 4,096 crowd agents × 16 floats
  - `OFF_ZBUF` (`165,056..683,456`): `960×540` inverse-Z depth buffer (`1 / cz`)
  - `OFF_PX..OFF_VZ` (`683,456..6,683,456`): 1,000,000-slot SoA dynamic particle positions & velocities
- **Integer Arena `u` (`U_MEM_LEN = 3,037,312` `u32`, ~11.6 MB):**
  - `OFF_FB_RAW` (`0..518,400`): `960×540` pre-grade RGBA framebuffer
  - `OFF_FB` (`518,400..1,036,800`): `960×540` final graded RGBA framebuffer (also reused as a zero-alloc scratch metaball density field during Pass 6/6.5 before Pass 7+8+9 overwrites it!)
  - `OFF_LOG` (`1,036,800..1,037,312`): 512-entry swallowed-item log for the planetary spew finale
  - `OFF_PCOL`, `OFF_PMETA` (`1,037,312..3,037,312`): 1,000,000-slot particle colors & bit-packed metadata (`kind:4 | owner:16 | life:8 | flags:4`)

Unifying 17 separate buffers into 2 arenas eliminated 240+ FFI pointer-aliasing checks, shrank function signatures across the entire codebase, and allowed a single `0..OFF_ZBUF` zero loop in `bh_init` to reset all entities cleanly on restart.

### 2. Multi-Pass 960×540 Software 3D Renderer

Every frame runs a 10-pass pipeline in [`src/render.blood`](src/render.blood) and [`src/gfx3d.blood`](src/gfx3d.blood):

1. **Pass 1 — Early-Z Buildings First:** Renders houses, shops with striped awnings, 8 architectural midrise styles (stepped Art-Deco, glass curtain walls, water towers, twin antennas, helipads), shearing 3-tier towers, skyscrapers, coastal cliffs, and the planetary core *before* the ground. Writing `1 / cz` into `OFF_ZBUF` early-Z occludes 35–50% of expensive ground pixels in dense city views.
2. **Pass 2 — Analytical Raycast Ground & Kerr Black Hole Lensing:** Casts one camera ray per scanline to the ground plane `y = 0`. Pixels outside the event-horizon influence shade the analytical 15×15 island (cobblestone park plaza, flower beds, crosswalks, curbs, sidewalks, backyard pools & wooden decks, downtown plazas, coastal beach waves, ocean). Pixels near the singularity apply world-space gravitational swirl/bend, an asymmetric Kerr Doppler-beamed photon crescent, a volumetric dark absorption collar, and bilinearly sampled organic blood puddles.
3. **Pass 2.5 — Pure-Ground Contact Shadows:** Projects soft shadow ellipses onto pixels whose `OFF_ZBUF` matches the ground ray depth within tolerance (`abs(zbuf - inv_tg) <= iz_tol`), ensuring shadows never darken building walls or pit interiors.
4. **Pass 3–5.5 — Props, Traffic, Articulated Crowd & 3D Tumbling Chunks:** Renders fountains with animated 3-stage water arcs, cafes, hot-dog carts, cycling traffic lights, gravitationally leaning street lamps, blossom/fruit trees, 5 vehicle classes (with flashing police lightbars and progressive tearing), articulated humans/geese/pigeons/dogs with multi-stage limb tearing, and 768 detached tumbling 3D chunks (limbs, heads, torsos, wheels, glass panes, walls, roofs). After the first tear, released pedestrians fall backwards with spring-driven limb motion, and animals roll onto their sides. Gravity, bounce and ground friction bring them to rest. A later pull keeps the fallen pose and resumes tearing from the same stage.
5. **Pass 6 + 6.5 — Screen-Space Metaball Blood Ribbons & Dust Plumes:** Projects live blood-stream particles as 5-tap velocity-stretched splats into `OFF_FB` (reused as a density field), then reconstructs crisp glossy crimson surfaces inside the tight active bounding box `[f_min_x..f_max_x] × [f_min_y..f_max_y]` using screen-space density gradients for specular glints and horizon darkening. Seismic debris puffs render as faceted 3D low-poly domes/spheres.
6. **Foreground buildings.** When a building blocks the view of the hole, the renderer saves the scene in `OFF_FB` after the fluid pass and draws the obstruction with depth testing. The next pass blends the nearest surface at 25% opacity once per pixel, even where windows and walls overlap. Towers extending above the camera show their lower floors.
7. **Fused Pass 7 + 8 + 9 — Depth Outlines, Copy & Cinematic Grade:** A single `960×540` pass reads `OFF_FB_RAW`, detects inverse-Z silhouette discontinuities with zero divisions, multiplies outline darkening and radial vignette into one SWAR integer scale (`ki`), applies additive crimson impact flash when active, and writes directly to `OFF_FB`.
8. **Pass 10 — Analytical SDF Vector HUD:** Renders rounded cream cards with soft shadows, progress tracks, and anti-aliased geometric vector typography directly into `OFF_FB`.

### 3. Procedural 44.1 kHz Audio Synthesizer

[`src/audio.blood`](src/audio.blood) generates mono 44.1 kHz PCM in 1,024-sample blocks with zero samples or external DSP libraries. The title stays calm. Rhythm guitars enter about four seconds into play and reach full weight by eight seconds. The lead and final tempo increase follow the growth of the hole. The synthesizer ramps from `102` to `198` BPM while crossfading between pentatonic chimes + sine bass and palm-muted distorted power-chord guitars (`tanh_fast` waveshaping + dual cabinet low-pass filters), shredded lead arpeggios, double-kick/snare/hat/crash drums driven by 16-bit rhythm bitmasks, a radius-coupled sub-bass singularity drone, and a 16-voice polyphonic SFX engine (swallow gulps, tier-up booms, burps, thuds).

---

## How We Got Under 100 KB and to 60+ FPS (Without Reducing Visuals)

Starting from the polished feature-complete baseline (`195,848 B` raw WASM, `51.75 ms`/frame mean, `0.0%` at 60 FPS), we drove **both** binary size and frame time down systematically across 12 verified optimization waves while maintaining pixel-verified visual and effects parity across 5 deterministic game stages (`title`, `early_suburb`, `mid_grow`, `downtown_heavy`, `apocalypse_mega`).

### Getting to 60+ FPS (`51.75 ms -> 11.27 ms`, 4.6× Faster)

1. **Exact Scanline-Span Triangle Rasterizer (`src/gfx3d.blood`):**
   Replaced the bounding-box edge-function rasterizer in `raster_tri_2d` (which walked empty bounding-box pixels and evaluated 3 edge functions per pixel across 37,000+ triangles/frame) with a Y-sorted exact scanline-span rasterizer. The inner pixel loop shrank to a tight Z-compare + write (`if iz > f[OFF_ZBUF + idx] { ... } iz += diz_dx; idx += 1`), pushing 100% of frames under `16.67 ms` with `63–80 dB` PSNR parity.
2. **Uniform 32×32 Spatial Hash Grid (`src/collision.blood`):**
   Replaced O(N²) crowd-vs-obstacle and crowd-vs-crowd scans across 3,800 agents with a stack-allocated `[i32; 6400]` uniform grid (24m cells covering `[-384, +384]`), cutting `bh_init` from `32.66 ms -> 3.48 ms` and eliminating simulation bottlenecks during heavy city gameplay.
3. **Compact Swap-Remove Live Particle Pool (`src/sim.blood`, `src/render.blood`):**
   Instead of scanning all 1,000,000 particle slots every frame, active particles stay tightly packed in `[1200..active)` with O(1) swap-remove on death.
4. **Shared-Ring Vertex Reuse & Scanline Hoisting (`src/gfx3d.blood`, `src/render.blood`):**
   - Reused adjacent ring vertices in `draw_frustum_6`, `draw_sphere_6`, `draw_tube_4`, and `draw_umbrella_3d`, cutting `warp_spaghetti_st` calls in half.
   - Hoisted scanline-constant `wz` terms (including apocalypse lava-crack `sin_fast` calls, saving ~600,000 trig evaluations/frame) out of `shade_ground_px`.
   - Replaced float RGBA unpacking/packing in `lerp_rgba` and `scale_rgba` with SWAR 8-bit fixed-point integer math (`(a & 0x00FF_00FF) * it + ...`).
   - Fused depth outlines, framebuffer copy, vignette, and impact flash into a single pass (`apply_outlines_and_grade`) with pre-multiplied row vignette coefficients.
   - Eliminated per-pixel bounds-check waste in Pass 6 metaball splatting by skipping rows with `dy² >= r²` and incrementing `dx_f += 1.0`.

### Getting Under 100 KB (`195,848 B -> 99,828 B`, -49.0%)

Profiling the compiled WASM with custom section/function-size tooling revealed three primary size drivers: external dependencies, `f32.const` immediates (5 bytes each—over 4,500 in the binary!), and duplicated procedural code / aggressive LLVM inlining.

1. **Zero External Dependencies (`-28 KB`):**
   Replaced the external `motion`, `timeline`, and `noise` Blood packages with ~120 lines of compact, zero-allocation damped harmonic springs, easing curves, 2D value noise, and 2D/3D curl noise in [`src/math.blood`](src/math.blood), dropping `package.blood` to `deps: []`.
2. **Data-Driven `i8`/`u8` Geometry, Prop, Tear & RGB Palette Tables (`-25+ KB`):**
   In WebAssembly, a single procedural box/sphere call pushes 10–15 `f32.const` immediates (50–75+ bytes of bytecode per call). Converting repetitive architectural geometry, vehicle details, props, yard layouts, and limb/vehicle tear bursts into compact quantized `i8`/`u8` tables with tiny interpreter loops slashed code size dramatically with zero visual loss:
   - `BBOX_F: [i8; 420]` + `BBOX_M: [u8; 105]` (houses, shops, midrise rooftops)
   - `VEH_F: [i8; 126]` + `VEH_M: [u8; 63]` (bus, van, car, taxi details)
   - `PBOX_F: [i8; 48]`, `FTN_G: [u8; 52]`, `TREE_SP: [i8; 24]`, `SKY_T: [u8; 9]`, `SH_T: [u8; 18]`
   - `YARD_F: [i8; 124]`, `YARD_K: [u8; 31]`, `YARD_CI: [u8; 31]`, `LOT_D: [u8; 16]`
   - `VCHK_F: [i8; 63]`, `TEAR_F: [i8; 36]` (vehicle & 3-stage crowd tearing)
   - Packed all `[u32; N]` color palettes into flat `[u8; 3*N]` RGB byte arrays (`R_PAL`, `W_PAL`, `G_PAL`, `VCHK_PAL`) read via `rgb_at`, deduplicating repeated yard colors.
3. **Bytecode SDF Vector Font + 64-Bit Presence Mask (`-10+ KB`):**
   Replaced 43 hardcoded per-glyph SDF functions with a single 634-byte stroke/arc/stadium bytecode table (`GLYPH_OPS: [u8; 634]`) indexed by a 64-bit ASCII presence bitmask (`GLYPH_MASK: u64 = 0x03FFFFFF03FF7A01`, with `'0'` aliasing `'O'`). Resolving the glyph bytecode offset once per character in `draw_vec_char` eliminated the 116-byte `GLYPH_OFF` offset table *and* made HUD rendering faster.
4. **Control-Flow Deduplication & Inlining Discipline (`-18+ KB`):**
   - Removed unreachable legacy particle paths (`PK_GIB`, `PK_FOAM`, `PK_INTESTINE`, `PK_BLOOD_BURST`, `PK_ACCRETION`).
   - Merged `measure_vec_str`/`draw_vec_str` and `measure_vec_u32`/`draw_vec_u32` (`col == 0` = measure mode).
   - Unified `spawn_intestine_rope` into `spawn_blood_stream_chain` (`arch_h <= 0.0` mode), unified `step_crowd_steer` across Title/Flee/Wander, unified `VK_BUS`/`VK_VAN`, and collapsed `spawn_ring_parts` and `separate_crowd_near` parameter lists.
   - Merged repeated `add_bldg`, `add_prop`, and `add_crowd` call sites in `build_world` to stop LLVM from duplicating inlined entity-insertion bodies across `bh_init`.
   - Cached 36 audio state scalars in a local `[f32; 36]` array with `adv_osc`/`lpf_a` helpers and 16-bit drum bitmasks in [`src/audio.blood`](src/audio.blood).
5. **Compiler & Binaryen Pipeline (`build.sh`):**
   Compiles with `blood build --target wasm32-unknown-unknown --emit cdylib --opt z`, then runs `wasm-opt -Oz --flatten --rereloop -Oz --traps-never-happen --ignore-implicit-traps --converge --merge-similar-functions --reorder-functions --low-memory-unused --strip-debug --strip-producers` (with SIMD, bulk-memory, nontrapping float-to-int, sign-ext, mutable-globals, multivalue, and reference-types enabled). Adding `--traps-never-happen --ignore-implicit-traps` alone saved `1,744 B` with zero pixel diff by letting Binaryen fold provably-safe slice trap checks.

#### What *Didn't* Work (Measured Lessons)
- **Binaryen `--outlining`**: Increased `game.wasm` by `+7 KB` due to call-frame overhead.
- **Stripping mid-function `.len()` checks**: Removing `if f.len() < ...` guards inside loops *increased* size by `+6 B` because LLVM lost slice-length proof facts and emitted extra bounds checks.
- **High-arity thin wrapper helpers**: Adding a 16-argument helper for too few call sites (e.g., `draw_cparts` for only 9 parts) grew the binary (`+180 B`) until reverted—data tables only win when amortized across many call sites or when they collapse heavy `f32.const` clusters.

---

## Building, Testing & Playing Locally

### Prerequisites
- [Blood compiler](https://github.com/anomalyco/blood) (`v0.0.21+`, `blood` on `PATH` or `~/.blood/bin/blood`) with LLVM `clang` and `wasm-ld`
- [Binaryen](https://github.com/WebAssembly/binaryen) `wasm-opt` for the default size-checked build (tested with Binaryen 134)

### Build `game.wasm`
```bash
./build.sh
```

The default build checks the raw binary before replacing `game.wasm` and fails at 100,000 bytes or more. For local debugging, `USE_WASM_OPT=0 ./build.sh` skips optimization and the size check.

### Run Unit Tests
```bash
blood test
```

### Play in Browser
Serve the repository root with any static HTTP server and open `index.html`:
```bash
python3 -m http.server 8765
# Open http://localhost:8765/index.html
```

### Controls
- **Touch** — Tap to start or replay. Drag the lower-left joystick farther from the center to move faster. Release to stop.
- **Pause and resume** — Tap the upper-right pause button, then **Resume**. On a keyboard, use `P` or `Esc`. Switching away from the game also pauses active play.
- **Move** — Use `WASD`, the arrow keys, or drag on the game screen.
- **Start and restart** — Click or press any key on the title screen. Press `R` or click the finale to restart.
- **Telemetry** — Press `F` to toggle the `FPS / TRIS / CROWD / PTS` display.
- **Audio** — Press `M` to mute or unmute.
- **QA shortcuts** — Press `F8` to grow the black hole by 30 m or `F9` to warp between city zones.
