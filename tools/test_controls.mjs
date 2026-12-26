// Optional integration test for the HTML input handlers and the built game.
// A deterministic frame clock lets press and release happen between ticks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const read = name => readFileSync(new URL('../' + name, import.meta.url));
const script = read('index.html').toString().split('<script>')[1].split('</script>')[0];

class Surface extends EventTarget {
  style = {};
  classList = { toggle() {} };
  setAttribute() {}
  setPointerCapture() {}
  getContext() { return { putImageData() {} }; }
  emit(type, data) { this.dispatchEvent(Object.assign(new Event(type), data)); }
}

for (const [width, height, touch] of [[1366, 1024, false], [390, 844, true], [844, 390, true]]) {
  test(`results input at ${width} × ${height}`, async () => {
    const window = new Surface(), document = new Surface(), canvas = new Surface();
    canvas.getBoundingClientRect = () => ({ width, height, left: 0, top: 0 });
    document.getElementById = id => id === 'c' ? canvas : new Surface();
    let frame, state, input, time = 0;
    const game = new WebAssembly.Instance(new WebAssembly.Module(read('game.wasm'))).exports;
    const exports = {
      ...game,
      bh_init(...args) {
        state = new Float32Array(game.memory.buffer, args[0], args[1]);
        return game.bh_init(...args);
      },
      bh_tick(...args) {
        input = args.slice(4, 7);
        return game.bh_tick(...args);
      },
    };
    await runInNewContext(script, {
      document, window, ImageData: class {}, navigator: { maxTouchPoints: touch ? 5 : 0 },
      matchMedia: () => ({ matches: false }), performance: { now: () => time },
      requestAnimationFrame: fn => { frame = fn; },
      fetch: async name => ({ arrayBuffer: async () => read(name) }),
      WebAssembly: { instantiate: async () => ({ instance: { exports } }) },
    });
    const step = () => frame(time += 50);
    const key = key => window.emit('keydown', { key });
    const scale = Math.min(width / 960, height / 540);
    function pointer(event, x, y, id = 1) {
      canvas.emit('pointer' + event, {
        button: 0, pointerId: id, pointerType: touch ? 'touch' : 'mouse',
        clientX: width / 2 + (x - 480) * scale, clientY: height / 2 + (y - 270) * scale,
      });
    }
    function tap(x, y, id) {
      pointer('down', x, y, id);
      pointer('up', x, y, id);
    }
    function check(mask, x, y) {
      step();
      assert.equal(state[20], 5);
      assert.equal(input[0], mask);
      assert.ok(Math.abs(input[1] - x) < 0.001 && Math.abs(input[2] - y) < 0.001);
    }

    key('m');
    step();
    for (let i = 0; i < 4; i++) { key('F8'); step(); }
    assert.equal(state[20], 2);
    assert.ok(state[11] > 800);
    for (let i = 0; state[20] !== 5 && i < 240; i++) step();
    assert.equal(state[20], 5);
    const elapsed = state[15];
    tap(480, 499); // The button hasn't appeared yet.
    check(1024, 480, 499);
    for (let i = 0; i < 40; i++) step();

    tap(-12, 280);
    tap(200, -8);
    check(0, 0, 0);
    tap(235, 198);
    tap(610, 255, 2);
    check(1024, 235, 198);
    check(1024, 610, 255);
    pointer('down', 400, 320);
    check(1024, 400, 320);
    pointer('move', 480, 499);
    check(2048, 480, 499);
    pointer('up', 480, 499); // Dragging over the button mustn't restart.
    check(0, 0, 0);
    pointer('down', 480, 499);
    pointer('cancel', 480, 499);
    check(0, 0, 0);
    assert.equal(state[15], elapsed);
    tap(480, 499);
    step();
    assert.equal(state[20], 1);
    assert.equal(state[25], 0);
    assert.equal(state[41], 1); // Retain mute on replay.
  });
}
