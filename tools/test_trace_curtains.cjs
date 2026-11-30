// Run with node tools/test_trace_curtains.cjs; no browser or downloads needed.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const ctx=vm.createContext({mtlTraces:[],istlTraces:[],kantoModel:{fault:[],wells:[]}});
for(const name of ['tectonic-lines','trace-curtains']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs',name+'.js'),'utf8'),ctx);
}
const {TraceCurtains,TectonicLines}=vm.runInContext('({TraceCurtains,TectonicLines})',ctx);
const data={sw:[0,0],ne:[2,1],w:3,h:2};
const ground=[100,200,300,300,400,500], base=[100,110,120,120,130,140];
const flags=[0,0,0,0,0,0], missing=-32768;
const segment={x:-1,y:.5,vx:4,vy:0,length:4,along:0,line:'istl',kind:'inferred'};
const panels=(heights=ground,depths=base,sources=flags,marine=flags)=>
  TraceCurtains.panels(data,[segment],heights,depths,missing,sources,marine);

const parts=panels();
assert.equal(parts.length,4); // Two triangles per cell; the line is clipped at the grid edges.
for(const p of parts)for(const v of [p.a,p.b]){
  assert.ok(v.x>=0&&v.x<=2);
  assert.ok(Math.abs(v.top-(.2+.1*v.x))<1e-8);
  assert.ok(Math.abs(v.bottom-(-1.1-.1*v.x))<1e-8);
}
assert.ok(panels(ground,[...base.slice(0,2),missing,...base.slice(3,5),missing]).every(p=>p.b.x<=1));
assert.ok(panels(ground,base,[0,0,1,0,0,1]).every(p=>p.b.x<=1));
const patchy=[100,110,missing,120,130,missing], seismic=[-500,-700,-900,-500,-700,-900];
const supplemented=TraceCurtains.panels(data,[segment],ground,patchy,missing,flags,flags,seismic);
assert.equal(supplemented.length,4);
for(const p of supplemented){
  assert.equal(p.seismic,p.a.x>=1);
  for(const v of [p.a,p.b]){
    const expected=p.seismic?-.5-.2*v.x:-1.1-.1*v.x;
    assert.ok(Math.abs(v.bottom-expected)<1e-8);
  }
}
const gaps=TraceCurtains.panels(data,[segment],ground,patchy,missing,flags,flags,seismic.map(()=>-32768));
assert.ok(gaps.every(p=>p.b.x<=1));
const width=46,height=36;
const screen=(p,z)=>[3+p.x*18,9-z*13,z*.1,p.phase];
const ocean=[1,1,1,1,1,1],seaParts=panels(ground,base,flags,ocean);
function render(list,layers={istl:true},sea=true,front=-Infinity){
  return TraceCurtains.rasterize(list,layers,sea,screen,width,height,18,new Float32Array(width*height).fill(front));
}
// Confidence classes affect surface strokes, while all visible panels of a
// given fault share one continuous material, including seismic lower edges.
for(const [line,rgb] of [['mtl',[182,54,44]],['istl',[32,59,178]]]){
  const layers={[line]:true,hypotheses:true};
  const panelsOf=kind=>supplemented.map(p=>({...p,line,kind}));
  const mappedWall=render(panelsOf('mapped'),layers);
  const pos=mappedWall.ink.findIndex(Boolean);
  assert.ok(pos>=0&&new Set(mappedWall.ink.filter(Boolean)).size===1);
  for(const kind of ['mapped','inferred','generalized','hypothesis']){
    const wall=render(panelsOf(kind),layers);
    assert.deepEqual(wall.ink,mappedWall.ink);
    assert.deepEqual(wall.depth,mappedWall.depth);
    const pixels=new Uint8ClampedArray(4*width*height);
    TraceCurtains.put(pixels,wall,pos);
    assert.deepEqual(Array.from(pixels.slice(4*pos,4*pos+4)),[...rgb,Math.round(255*.42)]);
    assert.ok(Math.abs(TraceCurtains.transmission(wall,pos,-Infinity)-.58)<1e-9);
  }
  assert.ok(render(panelsOf('hypothesis'),{[line]:true}).ink.every(v=>v===0));
}
assert.deepEqual(render(parts,{mtl:true}).ink.filter(Boolean).length,0);
assert.equal(render(seaParts,{istl:true},false).ink.filter(Boolean).length,0);
assert.equal(render(parts,{istl:true},true,100).ink.filter(Boolean).length,0);
assert.equal(TectonicLines.visible({line:'mtl',kind:'hypothesis'},{mtl:true,hypotheses:false}),false);
const route={...segment,x:0,y:0,vx:30,vy:0,length:30,invLength2:1/900,along:0};
const mapped={...route,kind:'mapped'},generalized={...route,kind:'generalized'};
const only={istl:true,mappedOnly:true};
for(let x=1;x<30;x++){
  const solid=TectonicLines.mark([mapped],x,0,1,only);
  assert.deepEqual(Array.from(solid),[32,59,178]);
  assert.deepEqual(TectonicLines.mark([mapped,route,generalized],x,0,1,{istl:true}),solid);
}
assert.equal(TectonicLines.mark([route],10,0,1,{istl:true}),null);
for(const x of [3,14.5])assert.deepEqual(Array.from(TectonicLines.mark([generalized],x,0,1,{istl:true})),[32,59,178]);
for(const x of [11,18])assert.equal(TectonicLines.mark([generalized],x,0,1,{istl:true}),null);
assert.equal(TectonicLines.mark([generalized,route],4,0,1,only),null);
assert.ok(render(parts.map(p=>({...p,kind:'generalized'})),only).ink.every(v=>v===0));
// Shoreline rings are disjoint, start at sea level even without a DEM, and
// end at the same primary or fallback triangle as the visible basement.
const rings=[[[0,.5],[0,.5],[1,.5]],[[1.5,.5],[2,.5]]];
const shore=(depths,other=null)=>TraceCurtains.panels(data,TraceCurtains.coastSegments(rings),
  ground.map(()=>missing),depths,missing,null,flags,other);
const shoreParts=shore(patchy,seismic);
assert.ok(shoreParts.some(p=>p.seismic)&&shoreParts.some(p=>!p.seismic));
for(const p of shoreParts)for(const v of [p.a,p.b]){
  assert.equal(v.top,0);assert.ok(v.x<=1||v.x>=1.5);
  assert.ok(Math.abs(v.bottom-(p.seismic?-.5-.2*v.x:-1.1-.1*v.x))<1e-8);
}
const coastInk=render(shoreParts,{coast:true,exterior:true}).ink;
assert.ok(coastInk.includes(3)&&coastInk.includes(4)&&coastInk.every(v=>v===0||v===3||v===4||v===5));
assert.ok(render(shoreParts,{coast:true,exterior:false}).ink.filter(Boolean).length<coastInk.filter(Boolean).length);
assert.ok(render(shoreParts,{coast:true},true,100).ink.every(v=>v===0));
assert.equal(shore(base.map(()=>-20)).length,0);
assert.equal(shore(base.map(()=>missing)).length,0);
const shoreCrossing=shore([-50,50,100,-50,50,100]);
assert.ok(shoreCrossing.some(p=>p.a.x===.5&&p.a.bottom===0));
console.log('Both triangle surfaces, model gaps, occlusion, layer switches and line patterns verified.');
