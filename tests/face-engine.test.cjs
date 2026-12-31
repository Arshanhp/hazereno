const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../frontend/face-engine.js'), 'utf8');

class Canvas {
  constructor() { this.width = 112; this.height = 112; }
  getContext() {
    return {
      setTransform() {}, drawImage() {},
      getImageData: () => {
        const data = new Uint8ClampedArray(this.width * this.height * 4);
        for (let i = 0; i < data.length / 4; i++) {
          const shade = ((i % this.width + Math.floor(i / this.width)) % 2) ? 150 : 100;
          data.set([shade, shade, shade, 255], i * 4);
        }
        return { data };
      }
    };
  }
}

for (const [id, dimensions, normalization] of [
  ['arcface-mobilefacenet-w600k-v1', 512, 'arcface'],
  ['sface-2021dec-int8-v1', 128, 'rgb255'],
  ['edgeface-xs-gamma06-v1', 512, 'arcface'],
  ['edgeface-xxs-v1', 512, 'arcface']
]) {
  test('extracts a normalized embedding for ' + id, async () => {
    let tensor;
    const window = { ort: {
      env: { wasm: {} },
      Tensor: class { constructor(type, data, shape) { tensor = { type, data, shape }; } },
      InferenceSession: { create: async () => ({
        inputNames: ['input'], outputNames: ['output'],
        run: async () => ({ output: { data: Float32Array.from({ length: dimensions }, () => 1) } })
      }) }
    } };
    const context = vm.createContext({
      window, HTMLCanvasElement: Canvas,
      document: { createElement: () => new Canvas() },
      fetch: async url => url === '/api/face-model'
        ? { ok: true, json: async () => ({ id, dimensions, normalization, url: '/models/face/test.onnx' }) }
        : { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }
    });
    vm.runInContext(source, context);
    const mesh = Array.from({ length: 468 }, (_, i) => [i % 25 + 35, Math.floor(i / 25) + 40]);
    const human = { detect: async () => ({ face: [{
      mesh, box: [0, 0, 112, 112], faceScore: 0.99, rotation: { angle: {} }
    }] }) };
    const result = await window.FaceEngine.extract(new Canvas(), human);
    assert.equal(result.model_name, id);
    assert.equal(result.embedding.length, dimensions);
    assert.deepEqual(Array.from(tensor.shape), [1, 3, 112, 112]);
    assert.ok(Math.abs(result.embedding[0] - 1 / Math.sqrt(dimensions)) < 1e-6);
  });
}
