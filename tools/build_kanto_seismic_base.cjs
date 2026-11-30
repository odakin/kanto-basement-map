// Sample the full regional grid from the same detailed S0/E29 tiles as the national view.
// Both source horizons are elevations in metres; -32768 denotes missing data.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const docs = path.resolve(__dirname, '../docs');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(docs,'model.js'),'utf8'),context);
const model=vm.runInContext('kantoModel',context);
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
const samples = new Int16Array(model.w*model.h).fill(-32768);
const surfaceSamples=new Int16Array(samples.length).fill(-32768);
for (let k=0; k<samples.length; k++) {
  const x = model.sw[0] + (k%model.w)*(model.ne[0]-model.sw[0])/(model.w-1);
  const y = model.sw[1] + Math.floor(k/model.w)*(model.ne[1]-model.sw[1])/(model.h-1);
  const gx = Math.floor((39.94+x/kx)*80), gy = Math.floor((35.8+y/ky)*120);
  const tile = tileAt(Math.floor(gx/80), Math.floor(gy/80));
  if (!tile) continue;
  const offset = 4*((gy%80)*80 + gx%80);
  const bedrock = tile.readInt16LE(offset+2);
  samples[k]=bedrock;
  surfaceSamples[k]=tile.readInt16LE(offset);
}
fs.writeFileSync(path.join(docs,'kanto-seismic-base.js'),
  '// J-SHIS V4 E29 on the Kanto grid. Metres above sea level; -32768 = no data.\n'+
  'const kantoSeismicBase = '+JSON.stringify(Array.from(samples))+';\n'+
  '// J-SHIS V4 S0 on the same grid, in metres above sea level.\n'+
  'const kantoSeismicSurface = '+JSON.stringify(Array.from(surfaceSamples))+';\n');
console.log(samples.filter(v=>v!==-32768).length+'/'+samples.length+' regional J-SHIS elevations');
console.log(surfaceSamples.filter(v=>v!==-32768).length+'/'+samples.length+' regional S0 elevations');
