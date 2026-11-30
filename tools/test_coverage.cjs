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

// Each triangle is drawn exactly once using a single horizon. At shared XY
// vertices the fallback uses its own elevation, not the geological value.
const elevations=[-1300,-1310,-1320,-1330];
const {primaryFaces,seismicFaces}=edge.partition(2,2,[150,150,150,-1],-1,elevations);
assert.deepEqual(Array.from(primaryFaces),[0,1,2]);
assert.deepEqual(Array.from(seismicFaces),[1,3,2]);
assert.equal(edge.partition(2,2,[150,150,150,-1],-1,[-1300,-1310,-1320,-32768]).seismicFaces.length,0);
assert.equal(edge.partition(2,2,[-1,-1,-1,-1],-1,null).primaryFaces.length,0);

// A shoreline through one terrain cell and a small island wholly inside another.
const mask=edge.shoreline({w:4,h:3,sw:[0,0],ne:[3,2]},[
  [[0,0],[1.25,0],[1.75,2],[0,2]],
  [[2.3,.2],[2.7,.2],[2.7,.6],[2.3,.6]]
]);
assert.equal(mask.cells[1],2);
assert.equal(mask.cells[2],2);
assert.equal(mask.isSea(1.4,.4,0),true);
assert.equal(mask.isSea(1.4,1.6,1),false);
assert.equal(mask.isSea(2.5,.4,0),false);
assert.equal(mask.isSea(2.1,.4,0),true);
assert.equal(mask.cells[6],1);
