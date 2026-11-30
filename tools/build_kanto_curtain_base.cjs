// Rebuild the additional curtain endpoints from the J-SHIS V4 detailed tiles
// already distributed with the atlas. Decode only tiles intersecting a trace.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const docs = path.resolve(__dirname, '../docs');
const context = vm.createContext({});
for (const name of ['model', 'mtl-traces', 'istl-traces', 'tectonic-lines']) {
  vm.runInContext(fs.readFileSync(path.join(docs, name+'.js'), 'utf8'), context);
}
const {model, cells} = vm.runInContext(
  '({ model:kantoModel, cells:TectonicLines.forGrid(kantoModel).index(1) })', context);
const vertices = new Set();
for (const cell of cells.keys()) {
  for (const delta of [0, 1, model.w, model.w+1]) vertices.add(cell+delta);
}
const cache = new Map();
function tileAt(tx, ty) {
  const group = Math.floor(tx/4)+'-'+Math.floor(ty/4);
  if (!cache.has(group)) {
    const filename = path.join(docs, 'mesh', group+'.js');
    const tiles = new Map();
    if (fs.existsSync(filename)) {
      const data = fs.readFileSync(filename, 'utf8');
      const encoded = JSON.parse(data.slice(data.indexOf('=')+1).trim().replace(/;$/, ''));
      const bytes = zlib.gunzipSync(Buffer.from(encoded, 'base64'));
      const recordSize = 2 + 80*80*4 + 80*80/8;
      if (bytes.length % recordSize) throw Error('Invalid J-SHIS detail group '+group);
      for (let offset=0; offset<bytes.length; offset+=recordSize) {
        const tileId = bytes[offset] + 100*bytes[offset+1];
        tiles.set(tileId, bytes.subarray(offset+2, offset+2+80*80*4));
      }
    }
    cache.set(group, tiles);
  }
  return cache.get(group).get(tx+100*ty);
}
const ky = Math.PI*6371.0088/180, kx = ky*Math.cos(35.8*Math.PI/180);
const samples = [];
for (const k of [...vertices].sort((a,b)=>a-b)) {
  const x = model.sw[0] + (k%model.w)*(model.ne[0]-model.sw[0])/(model.w-1);
  const y = model.sw[1] + Math.floor(k/model.w)*(model.ne[1]-model.sw[1])/(model.h-1);
  const gx = Math.floor((39.94+x/kx)*80), gy = Math.floor((35.8+y/ky)*120);
  const tile = tileAt(Math.floor(gx/80), Math.floor(gy/80));
  if (!tile) continue;
  const offset = 4*((gy%80)*80 + gx%80);
  const bedrock = tile.readInt16LE(offset+2);
  if (bedrock !== -32768) samples.push(k, bedrock);
}
fs.writeFileSync(path.join(docs,'kanto-curtain-base.js'),
  '// Grid index and seismic basement elevation (J-SHIS V4 E29, metres). Curtain endpoints only.\n'+
  'const kantoCurtainBase = '+JSON.stringify(samples)+';\n');
console.log(samples.length/2+' J-SHIS values along the regional traces');
