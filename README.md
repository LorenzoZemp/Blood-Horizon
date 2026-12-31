# Blood Horizon

Play as a black hole. Start small in a park, swallow pigeons and grow until the planet breaks apart around you. A full active run takes about **4–5 minutes**.

The 3D renderer, game logic, particle effects, HUD, music and sound effects run in one freestanding [Blood](https://github.com/anomalyco/blood) WebAssembly module. It has no host imports, asset downloads or external game packages.

## Current build size

The checked-in [game.wasm](game.wasm) is **96.29 KB**. The default build requires the raw module to stay below **100,000 bytes**.

| Output | Bytes |
| --- | ---: |
| Raw `game.wasm` | 96,286 |
| `game.wasm` compressed with `gzip -9 -n` | 53,410 |
| Local server files (`index.html` and `game.wasm`, uncompressed) | 111,566 |
| Standalone HTML with the compressed game embedded as Base64 | 86,586 |

Blood 0.0.21, LLVM 23.1.8 and Binaryen 134 produced this module. The exact archives and SHA-256 digests live in [toolchain.lock](toolchain.lock). To check the sizes without rebuilding, run these commands from the repository root.

```sh
wc -c game.wasm index.html
gzip -9 -n -c game.wasm | wc -c
python3 tools/standalone.py | wc -c
```

## Play locally

The repository includes a built copy of [game.wasm](game.wasm). To serve it with [index.html](index.html), run this command from the repository root and open [the game](http://127.0.0.1:8765/).

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

For an offline copy, run the following command and open the resulting file in a modern browser with gzip `DecompressionStream` support. The file contains its own compressed WebAssembly module.

```sh
python3 tools/standalone.py > Blood-Horizon.html
```

| Action | Controls |
| --- | --- |
| Start | Click, tap or press a key |
| Steer | WASD, arrows, drag on the game, or use the touch joystick |
| Scatter debris on the results screen | Click, tap or drag through the falling pieces or the pile. Tap the little Earth to bounce it. |
| Pause or resume | P, Escape or the touch pause button. Switching tabs pauses active play. |
| Mute or unmute | M |
| Restart | R, or select **Play Again** on the results screen |
| Toggle city telemetry | F shows FPS, triangles, crowd size and active particles. |
| Test shortcuts | During city play, F8 adds 30 m and F9 cycles through city locations. Press F8 four times to preview the ending. |

## How a run unfolds

1. **Grow in the park.** Start at 1.1 m and eat small objects. Larger obstacles block movement until the hole can swallow them. Swallow another object before the combo timer runs out to raise your multiplier, up to 99×. The music stays peaceful for the first 32 seconds of play, with rhythm guitars entering around 47 seconds and reaching full strength around 66 seconds.
2. **Clear the city.** As you grow past 3, 9, 28 and 75 m, the camera pulls back from the streets to reveal the curved coastline and the globe. At 100 m, the last buildings, traffic, props and crowd spiral into the hole from anywhere on the island.
3. **Swallow the planet.** As the streets spiral inward, the last objects disappear and glowing cracks spread from the hole. The crust breaks into pieces that tumble into the same opening. The picture and sound fade to black for about 0.7 seconds.
4. **Play with the debris.** The hole spits the colors of the last objects you ate back onto the results screen. Try scattering the stream or digging through the pile. Your score, highest combo, count and time stay fixed until you restart.

Timing depends on the route you take. Growth per swallow adjusts to elapsed play time and collected mass. On a dense route the hole continues digesting mass from earlier swallows.

## Build and test

Install the pinned toolchain, then build. [toolchain.lock](toolchain.lock) records Blood 0.0.21, LLVM 23.1.8 and Binaryen 134 (`version_134.a`), with SHA-256 digests for each archive. On Linux the installer unpacks the official LLVM binaries. On macOS it installs the same Blood and Binaryen archives and expects Homebrew `clang` and `wasm-ld` 23.1.8.

```sh
./tools/install-toolchain.sh
./build.sh
blood test
node tools/check_wasm.mjs game.wasm
node --test tools/test_controls.mjs
```

GitHub Actions runs that same rebuild on every pull request and push. The job fails if the rebuilt module is not byte-for-byte identical to the committed [game.wasm](game.wasm). The live Cloudflare deploy still copies the committed `index.html` and `game.wasm`; it does not rebuild from source.

After an intentional game change, run the default `./build.sh` with the pinned tools. Run `shasum -a 256 game.wasm` (or `sha256sum game.wasm` on Linux) and copy the first field into `GAME_WASM_SHA256` in [toolchain.lock](toolchain.lock). Commit the source changes, rebuilt `game.wasm` and updated lockfile together. CI also checks the rebuilt module against this digest.

[build.sh](build.sh) compiles for `wasm32-unknown-unknown` using `--opt z`. After Binaryen optimizes the module, [pool_floats.py](tools/pool_floats.py) moves frequent five-byte `f32.const` instructions into private immutable globals. Sharing the original literals across functions keeps their exact values and saves space. The assembler validates the result before the size check replaces `game.wasm`.

For debugging, `USE_WASM_OPT=0 ./build.sh` still compiles with Blood’s `--opt z` but skips Binaryen, float pooling and the size check. It replaces `game.wasm`, so run the default build again before packaging the game.

The [native tests](src/game_tests.blood) cover a movement-only run, the music transition, road placement, collisions, ragdolls, building transparency and globe projection. They also compare all 518,400 pixels at the start of the fracture, check for black frames and silence, and exercise particle impacts, the pile and restart state.

To check the results screen controls, run `node --test tools/test_controls.mjs` with Node.js. The tests use the built module to check taps, drags, replay and mute persistence in desktop, portrait and landscape layouts.

## How it works

### City and simulation

[world.blood](src/world.blood) clips a 15×15 grid of city blocks to the island. Sixteen roads run in each direction, with traffic lanes ending at the coast. The city includes 3,800 pedestrians and animals, 640 vehicles, 344 buildings and a seed-dependent set of props. [collision.blood](src/collision.blood) uses a 32×32 spatial grid for obstacle and crowd queries. [sim.blood](src/sim.blood) handles growth, combos, hit effects, stage-by-stage destruction, particle motion and a 192×192 blood grid. A person or animal released mid-pull falls to the ground and retains any injuries when caught again.

### Globe and renderer

[globe.blood](src/globe.blood) maps city coordinates onto a sphere by stereographic projection. The camera rotates the globe to follow the hole and gradually pitches toward an overhead view. Mesh vertices and terrain use matching forward and inverse transforms. [render.blood](src/render.blood) intersects each visible ground ray with the sphere and shades streets, coastline, ocean, clouds and atmosphere. Near the hole, gravity bends the surface sample and a rotating crescent lights the rim.

[gfx3d.blood](src/gfx3d.blood) rasterizes faceted geometry with scanline spans and an inverse-depth buffer. Buildings render first to skip hidden ground pixels. Contact shadows affect exposed ground. A building between the camera and the hole blends at 25% opacity once per pixel. The renderer reuses the output buffer for fluid density before applying outlines, vignette and impact flashes. [hud.blood](src/hud.blood) draws the interface and vector font directly into the final framebuffer.

### Planet breakup and results

[finale.blood](src/finale.blood) pulls every remaining object toward the hole and centers the camera. [fracture.blood](src/fracture.blood) uses the last intact frame and its depth buffer to recover the curved surface in 3D. Irregular Voronoi cells define the boundaries between pieces. Each piece has its own center of mass, angular velocity and fall time. The depth mask keeps fragments behind the lip of the original hole as they fall in.

[spew.blood](src/spew.blood) reuses the particle buffers for the results screen. A tap gives nearby pieces a radial impulse. Dragging applies a continuous force, and digging into the pile throws pieces back up. The browser converts pointer positions into game coordinates, including on letterboxed screens, and queues taps that end between frames.

### Browser, audio and memory

[main.blood](src/main.blood) exports `bh_init`, `bh_tick` and `bh_audio`. The browser allocates two arenas once, forwards controls, presents the 960×540 RGBA image and sends mono audio to Web Audio in 1,024-sample blocks. [audio.blood](src/audio.blood) synthesizes the soundtrack at 44.1 kHz. The lead and peak tempo follow the growth of the hole. A 16-voice effects mixer handles swallowing, impacts and the results screen.

[constants.blood](src/constants.blood) defines the memory layout. Offsets below are in elements, with exclusive upper bounds. The city, breakup and results share particle storage.

| Arena | Elements | Contents |
| --- | --- | --- |
| Float | 0–256 | Game, camera, ending and audio event state |
| Float | 256–2,304 | Synthesizer and PCM output |
| Float | 2,304–3,264 | Results pile heights |
| Float | 3,264–62,656 | Chunks, vehicles, buildings and props. The breakup reuses the chunk slots for moving plates. |
| Float | 62,656–165,056 | Blood grid and crowd |
| Float | 165,056–683,456 | Inverse depth |
| Float | 683,456–6,683,456 | One million particle positions and velocities |
| Unsigned integer | 0–1,036,800 | Raw and final framebuffers |
| Unsigned integer | 1,036,800–1,037,312 | Last 512 object colors |
| Unsigned integer | 1,037,312–3,037,312 | Particle colors and packed metadata |

### Earlier optimization work

The original benchmarks compared the city-only baseline (`c546014`) with the first build under 100 KB (`1ff6f7a`). Both predate the globe and interactive results screen. See [Current build size](#current-build-size) for the shipped files.

#### Frame time in the city

The 525-frame V8 benchmark covered five stages (`title`, `early_suburb`, `mid_grow`, `downtown_heavy`, `apocalypse_mega`). Mean frame time fell from 51.75 ms to 11.27–13.12 ms across runs. In the optimized build, 89.5–99.8% of frames took 16.67 ms or less.

1. **Exact Scanline-Span Triangle Rasterizer (`src/gfx3d.blood`):**
   The old `raster_tri_2d` checked every pixel in a triangle’s bounding box. Sorting vertices by Y let the renderer visit only the span covered by the triangle on each scanline. The inner loop now compares depth, writes visible pixels and advances to the next pixel. Image comparisons against the baseline measured 63–80 dB PSNR.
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

#### Getting under 100 KB

Twelve rounds of optimization reduced the raw module from 195,848 to 99,905 bytes (49.0%). The later mobile controls build (`7d9be45`) came in at 99,828 bytes. The globe finale build (`60c80d9`) cut another 3,542 bytes.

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
   The city build used Blood’s `--opt z` followed by Binaryen’s `wasm-opt`. Adding `--traps-never-happen --ignore-implicit-traps` saved 1,744 bytes with no pixel differences in the benchmark. The [current build](build.sh) also pools repeated floating-point constants after Binaryen runs.

#### What *Didn't* Work (Measured Lessons)
- **Binaryen `--outlining`**: Increased `game.wasm` by `+7 KB` due to call-frame overhead.
- **Stripping mid-function `.len()` checks**: Removing `if f.len() < ...` guards inside loops *increased* size by `+6 B` because LLVM lost slice-length proof facts and emitted extra bounds checks.
- **High-arity thin wrapper helpers**: Adding a 16-argument helper for too few call sites (e.g., `draw_cparts` for only 9 parts) grew the binary (`+180 B`) until reverted—data tables only win when amortized across many call sites or when they collapse heavy `f32.const` clusters.
