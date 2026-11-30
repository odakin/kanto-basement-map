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

const seam=edge.sharedEdges(edge.segments(primaryFaces,null,[0,1,0,1],[0,0,1,1]),seismicFaces,4);
assert.equal(seam.length,1);
assert.deepEqual([seam[0].a,seam[0].b].sort(),[1,2]);
assert.equal(edge.sharedEdges(seam,[],4).length,0);
function sideView(primary,seismic,front=-Infinity,visible=null){
  const width=24,height=32,depth=new Float32Array(width*height).fill(front);
  const pixels=new Uint8ClampedArray(width*height*4);
  return edge.drawJoins([{a:0,b:1}],[2,18],[0,0],primary,seismic,
    (x,y,z)=>[x,6-z*8,z],pixels,depth,width,height,visible);
}
const joined=sideView([200,200],[-1000,-1000]);
assert.equal(joined.size,16*8);
assert.equal(sideView([100,100],[-1000,-1000]).size,0);
assert.equal(sideView([200,200],[-1000,-1000],1).size,0);
assert.equal(sideView([200,200],[-1000,-1000],-Infinity,(_edge,t)=>t<.5).size,8*8);
const crossing=sideView([100,200],[-2000,-1000]);
assert.ok(crossing.size>0&&crossing.size<joined.size);
assert.ok(!crossing.has(14*24+10)); // no false full-height face where the two surfaces cross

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

// Fig. 11 places these nodes northeast of Ageo between the 3000 m contour
// and the western arm of a closed 3500 m contour. Switching datasets here
// used to produce a small hatched island in an otherwise continuous band.
vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs/model.js'),'utf8'),context);
const basin=vm.runInContext('kantoModel',context);
const kmPerDegree=Math.PI*6371.0088/180;
const kmLon=kmPerDegree*Math.cos(35.8*Math.PI/180);
for(const lat of [36.03477,36.04585]){
  const x=(139.59733-139.94)*kmLon,y=(lat-35.8)*kmPerDegree;
  const col=Math.round((x-basin.sw[0])*(basin.w-1)/(basin.ne[0]-basin.sw[0]));
  const row=Math.round((y-basin.sw[1])*(basin.h-1)/(basin.ne[1]-basin.sw[1]));
  const metres=10*basin.depth[row*basin.w+col];
  assert.ok(metres>3000&&metres<3500,`Ageo–Kuki contour band at ${lat}: ${metres} m`);
  for(let j=row-1;j<=row+1;j++)for(let i=col-1;i<=col+1;i++)assert.notEqual(basin.depth[j*basin.w+i],-1);
}
