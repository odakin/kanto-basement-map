/* Geographic coordinates for the national overlay, prepared from the sources
   listed under the map. The original Kanto study is already in local km. */
const TectonicLines=(()=>{
  const ky=Math.PI*6371.0088/180, kantoKx=ky*Math.cos(35.8*Math.PI/180);
  const originalToGeo=([x,y])=>[139.94+x/kantoKx,35.8+y/ky];
  const regional=kantoModel.fault.map(line=>({
    kind:'inferred',offset:0,coords:line.map(originalToGeo)
  }));
  const traces=[...mtlTraces,...regional].map(row=>({...row,line:'mtl'}))
    .concat(istlTraces.map(row=>({...row,line:'istl'})));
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
    for(const {line,kind,offset,coords} of traces){
      let along=offset, a=project(data,coords[0]);
      for(let i=1;i<coords.length;i++){
        const b=project(data,coords[i]),vx=b[0]-a[0],vy=b[1]-a[1],length=Math.hypot(vx,vy);
        if(length)segments.push({line,kind,x:a[0],y:a[1],vx,vy,length,invLength2:1/(length*length),along});
        along+=length;a=b;
      }
    }
    const cells=new Map();let band=0;
    function index(scale){
      // A minimum screen width keeps the line visible at the Japan overview.
      // Reuse the same buckets while panning or zooming within a scale band.
      const margin=2**Math.ceil(Math.log2(4/scale));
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
    }
    return {index,segments};
  }
  const red=[182,54,44],blue=[32,59,178],plum=[127,55,101],halo=[255,245,224];
  const styles={
    mapped:{core:2.2,edge:2.9,priority:4},
    inferred:{core:1.25,edge:1.95,priority:3},
    hypothesis:{core:1.15,edge:1.8,priority:2},
    generalized:{core:1.35,edge:2.05,priority:1}
  };
  function visible(s,layers){
    return layers[s.line] && (!layers.mappedOnly||s.kind==='mapped') && (s.kind!=='hypothesis'||layers.hypotheses);
  }
  function inkAt(kind,phase){
    if(kind==='inferred')return phase%14<8;
    if(kind==='hypothesis')return phase%8<3;
    if(kind==='generalized'){const p=phase%21;return p<10||(p>=14&&p<16.5);}
    return true;
  }
  function color(s){return s.line==='istl'?blue:s.kind==='hypothesis'?plum:red;}
  function mark(segments,x,y,scale,layers){
    let best=Infinity,priority=0,ink=null;
    for(const s of segments){
      if(!visible(s,layers))continue;
      const t=Math.min(1,Math.max(0,((x-s.x)*s.vx+(y-s.y)*s.vy)*s.invLength2));
      const rx=x-s.x-t*s.vx,ry=y-s.y-t*s.vy,dist=(rx*rx+ry*ry)*scale*scale;
      const style=styles[s.kind];
      if(dist>style.edge**2||!inkAt(s.kind,(s.along+t*s.length)*scale))continue;
      const core=dist<=style.core**2,rank=core?style.priority:0;
      if(rank<priority||(rank===priority&&dist>=best))continue;
      priority=rank;best=dist;
      ink=core?color(s):halo;
    }
    return ink;
  }
  // Each stop is a geographic bounding box; the view fits both desktop and phone.
  const stops=[
    ['mtl','中央構造線の全体',[131.72,33.18,140.06,36.45]],
    ['mtl:shikoku-west','豊予海峡・伊予・砥部',[131.79,33.23,133.17,33.94]],
    ['mtl:shikoku-east','新居浜・阿波池田・徳島',[133.10,33.83,134.78,34.29]],
    ['mtl:kii','紀の川・吉野・高見峠',[135.12,34.16,136.19,34.58]],
    ['mtl:ise','月出・伊勢・三河湾',[136.13,34.32,137.46,34.95]],
    ['mtl:akaishi','新城・水窪・大鹿・諏訪',[137.36,34.78,138.24,36.18]],
    ['mtl:kanto','下仁田・比企・岩槻・松伏',[138.70,35.77,140.04,36.37]],
    ['istl','糸魚川―静岡構造線の全体',[137.67,34.88,138.62,37.13]],
    ['istl:itoigawa','糸魚川・根知・小谷',[137.75,36.79,138.02,37.09]],
    ['istl:matsumoto','白馬・大町・安曇野',[137.69,36.13,138.12,36.86]],
    ['istl:suwa','塩尻・諏訪・白州',[137.88,35.76,138.42,36.25]],
    ['istl:hayakawa','白州・早川・南部',[138.19,35.23,138.57,35.87]],
    ['istl:shizuoka','十枚山・竜爪山・静岡',[138.25,34.93,138.53,35.34]]
  ].map(([key,label,box])=>({key,label,box,line:key.split(':')[0]}));
  function locations(line,hypotheses){
    return traces.filter(s=>s.line===line&&(hypotheses||s.kind!=='hypothesis')).flatMap(s=>s.coords);
  }
  return {forGrid,mark,visible,inkAt,color,projectWells,stops,locations};
})();
