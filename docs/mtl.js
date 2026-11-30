/* Geographic coordinates for the national overlay, prepared from the sources
   listed under the map. The original Kanto study is already in local km. */
const MedianTectonicLine=(()=>{
  const ky=Math.PI*6371.0088/180, kantoKx=ky*Math.cos(35.8*Math.PI/180);
  const originalToGeo=([x,y])=>[139.94+x/kantoKx,35.8+y/ky];
  const regional=kantoModel.fault.map(line=>({
    kind:'inferred',offset:0,coords:line.map(originalToGeo)
  }));
  const traces=[...mtlTraces,...regional];
  const wells=kantoModel.wells.map(([name,x,y])=>[name,...originalToGeo([x,y])]);
  const project=(data,[lon,lat])=>[
    (lon-(data.center?.[0]??139.94))*(data.kx??kantoKx),
    (lat-(data.center?.[1]??35.8))*ky
  ];
  function projectWells(data){
    return wells.map(([name,x,y])=>[name,...project(data,[x,y])]);
  }
  function forGrid(data){
    const {sw,ne,w,h}=data,dx=(ne[0]-sw[0])/(w-1),dy=(ne[1]-sw[1])/(h-1);
    const segments=[];
    for(const {kind,offset,coords} of traces){
      let along=offset, a=project(data,coords[0]);
      for(let i=1;i<coords.length;i++){
        const b=project(data,coords[i]),vx=b[0]-a[0],vy=b[1]-a[1],length=Math.hypot(vx,vy);
        if(length)segments.push({kind,x:a[0],y:a[1],vx,vy,length,invLength2:1/(length*length),along});
        along+=length;a=b;
      }
    }
    const cells=new Map();let band=0;
    return function index(scale){
      // A minimum screen width keeps the line visible at the Japan overview.
      // Reuse the same buckets while panning or zooming within a scale band.
      const margin=2**Math.ceil(Math.log2(2.5/scale));
      if(band===margin)return cells;
      band=margin;cells.clear();
      for(const s of segments){
        const x0=Math.max(0,Math.floor((Math.min(s.x,s.x+s.vx)-margin-sw[0])/dx));
        const x1=Math.min(w-2,Math.floor((Math.max(s.x,s.x+s.vx)+margin-sw[0])/dx));
        const y0=Math.max(0,Math.floor((Math.min(s.y,s.y+s.vy)-margin-sw[1])/dy));
        const y1=Math.min(h-2,Math.floor((Math.max(s.y,s.y+s.vy)+margin-sw[1])/dy));
        for(let i=x0;i<=x1;i++)for(let j=y0;j<=y1;j++){
          const key=j*w+i;
          if(!cells.has(key))cells.set(key,[]);
          cells.get(key).push(s);
        }
      }
      return cells;
    };
  }
  const red=[182,54,44],plum=[127,55,101],halo=[252,230,207];
  function mark(segments,x,y,scale,hypotheses){
    let best=2.35**2/(scale*scale),nearest,along=0;
    for(const s of segments){
      if(s.kind==='hypothesis'&&!hypotheses)continue;
      const t=Math.min(1,Math.max(0,((x-s.x)*s.vx+(y-s.y)*s.vy)*s.invLength2));
      const rx=x-s.x-t*s.vx,ry=y-s.y-t*s.vy,dist=rx*rx+ry*ry;
      if(dist<=best){best=dist;nearest=s;along=s.along+t*s.length;}
    }
    if(!nearest)return null;
    const d=Math.sqrt(best)*scale,phase=along*scale;
    if(nearest.kind==='inferred'&&phase%14>=8)return null;
    if(nearest.kind==='hypothesis'&&phase%8>=3)return null;
    return d>1.55?halo:nearest.kind==='hypothesis'?plum:red;
  }
  // Each stop is a geographic bounding box; the view fits both desktop and phone.
  const stops=[
    ['mtl','中央構造線の全体',[131.72,33.18,140.06,36.45]],
    ['mtl:shikoku-west','豊予海峡・伊予・砥部',[131.79,33.23,133.17,33.94]],
    ['mtl:shikoku-east','新居浜・阿波池田・徳島',[133.10,33.83,134.78,34.29]],
    ['mtl:kii','紀の川・吉野・高見峠',[135.12,34.16,136.19,34.58]],
    ['mtl:ise','月出・伊勢・三河湾',[136.13,34.32,137.46,34.95]],
    ['mtl:akaishi','新城・水窪・大鹿・諏訪',[137.36,34.78,138.24,36.18]],
    ['mtl:kanto','下仁田・比企・岩槻・松伏',[138.70,35.77,140.04,36.37]]
  ].map(([key,label,box])=>({key,label,box}));
  return {forGrid,mark,projectWells,stops};
})();
