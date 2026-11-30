// Check the rendered footprint against triangles, not the rectangular grid box.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const context=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs/coverage.js'),'utf8'),context);
const edge=vm.runInContext('CoverageEdge',context);
const x=[0,1,0,1,2,2],y=[0,0,1,1,0,1];
const triangles=[0,1,2,1,3,2];
const source=[0,0,0,0,1,1];
const outline=edge.segments(triangles,source,x,y);
const pairs=outline.map(e=>[e.a,e.b].sort().join(':')).sort();
assert.deepEqual(Array.from(pairs),['0:1','0:2','1:3','2:3']);
assert.equal(outline.reduce((total,e)=>total+e.length,0),4);
assert.equal(edge.segments([0,1,2],[1,1,1],x,y).length,0);
