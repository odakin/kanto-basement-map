
(()=>{
 const root=document.getElementById('kanto-buried-map');
 let activeData=kantoModel, requestSequence=0;
 let camera=null, fittedCamera=null,lastCamera=null, pickPoint=null;
 let inspectSequence=0,movingUntil=0,settleTimer,activeKey='kanto';
 const kmDegree=Math.PI*6371.0088/180;
 const kantoOrigin=[139.94,35.8];
 const summitsByName=new Map(atlasSummits.map(row=>[row[0],row]));
 const nationalAnchors=['東京','札幌','福岡','大阪','仙台','那覇','名古屋','広島','石垣','新潟','高松','鹿児島','釧路','金沢'];
 const minPitch=-85, maxPitch=90;
 const regionalZoom=1.15,kantoHomeVertical=5,overviewVertical=10;
 const basinCamera={lon:139.80162,lat:35.70523,alt:-1,span:84};
 const narrowBasinCamera={lon:139.69,lat:35.726,alt:-.2,span:94};
 const dragChoices=[...root.querySelectorAll('[name=drag-action]')];
 const compass=root.querySelector('.compass-needle'),pivotMark=root.querySelector('.orbit-pivot');
 const tiltReadout=root.querySelector('.tilt-readout');
 const touchHelp=matchMedia('(pointer:coarse)');
 const dragActionByMap={kanto:'orbit',japan:'pan'};
 function activeMapKey(){return national?'japan':'kanto';}
 function syncDragAction(){
   const dragAction=dragActionByMap[activeMapKey()];
   for(const choice of dragChoices)choice.checked=choice.value===dragAction;
   const primary=dragAction==='orbit'?'回転':'移動',alternate=dragAction==='orbit'?'移動':'回転';
   root.querySelector('.map-tip').textContent=touchHelp.matches
     ? '1本指で'+primary+' · 2本指で移動・ズーム · タップで深さ'
     : 'ドラッグで'+primary+' · 右ドラッグで'+alternate+' · ホイールでズーム · クリックで深さ';
 }
 for(const choice of dragChoices)choice.addEventListener('change',()=>{
   dragActionByMap[activeMapKey()]=choice.value;
   syncDragAction();
 });
 touchHelp.addEventListener('change',syncDragAction);
 function wrappedYaw(value){return ((value+180)%360+360)%360-180;}

 const kantoKx=kmDegree*Math.cos(kantoOrigin[1]*Math.PI/180);
 const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d');
 const guideScratch=document.createElement('canvas').getContext('2d');
 const view=root.querySelector('.km-view'), vertical=root.querySelector('.km-vertical'), coast=root.querySelector('.km-coast');
 const coastCurtain=root.querySelector('.km-coast-curtain');
 const exterior=root.querySelector('.km-exterior');
 const sea=root.querySelector('.km-sea'),inspect=root.querySelector('.inspect-info');
 const mappedOnly=root.querySelector('.km-mapped-only');
 const alternatives=root.querySelector('.km-hypotheses'),traceKey=root.querySelector('.mtl-map-key'),hypothesisKey=root.querySelector('.hypothesis-key');
 const istl=root.querySelector('.km-istl'),curtain=root.querySelector('.km-curtain');
 const curtainSourceKey=root.querySelector('.curtain-source-key');
 const curtainCaption=root.querySelector('.curtain-caption'),curtainHint=root.querySelector('#curtain-hint');
 const mtlColorKey=root.querySelector('.key-mtl'),istlColorKey=root.querySelector('.key-istl');
 const fault=root.querySelector('.km-mtl'), faultKey=root.querySelector('.tect-key');
 const mode=root.querySelector('form').elements.namedItem('plane'), faultLegend=root.querySelector('.fault-legend'), wellLegend=root.querySelector('.well-legend');
 const deg=Math.PI/180;
 const presets={south:[24,52],east:[78,38],west:[-96,40],north:[168,40],top:[0,90],plain:[40,36],boso:[0,72],wells:[4,78]};
 const openingAngles={kanto:[35,32],all:[22,69],mtl:[-8,60],istl:[30,58]};
 function recommendedAngles(key){return openingAngles[key.split(':')[0]]??[18,52];}
 let [yaw,pitch]=openingAngles.kanto;
 let scheduled=false;
 const clamp=(a,b,c)=>Math.min(c,Math.max(b,a));
 const mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
 const cssColor=a=>'rgb('+a.map(Math.round).join(',')+')';
 function colorTable(stops){
   const result=[stops[0][1]];
   for(let i=1;i<stops.length;i++){
     const [lo,a]=stops[i-1],[hi,b]=stops[i];
     for(let d=lo+1;d<=hi;d++)result.push(mix(a,b,(d-lo)/(hi-lo)));
   }
   return result;
 }
 const probe=document.createElement('i');root.appendChild(probe);
 const testContext=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
 function readColor(token){
   probe.style.color='var('+token+')';testContext.fillStyle=getComputedStyle(probe).color;
   testContext.fillRect(0,0,1,1);
   return Array.from(testContext.getImageData(0,0,1,1).data).slice(0,3);
 }
 const hatchColor=[124,100,147],exteriorTint=[248,249,246],exteriorWash=.80;
 // Shallow bays need more colour resolution than the open ocean. The
 // lookup is indexed by S0 depth in metres, independent of exaggeration.
 const seabedStops=[[0,[213,239,243]],[50,[143,209,227]],[200,[116,189,217]],
   [1000,[97,163,200]],[3500,[79,140,185]],[6000,[64,121,168]]];
 const seabedColors=colorTable(seabedStops);
 let colors,fg,bg,muted,coastInk,table;
 let focused=false,plainView=true,bosoView=false;
 function palette(){
   bg=readColor('--background');fg=readColor('--foreground');muted=readColor('--muted-foreground');
   const yellow=readColor('--yellow'),green=readColor('--green'),blue=readColor('--blue');
   colors=[mix(yellow,[236,225,188],.74),mix(green,[117,174,142],.83),mix(blue,[45,136,140],.90),mix(blue,[33,91,132],.88),mix(blue,[31,45,82],.91)];
   coastInk=mix(blue,[36,104,148],.65);
   table=colorTable(colors.map((color,i)=>[100*i,color]));
   root.style.setProperty('--seabed-ramp','linear-gradient(to right,'+seabedStops.map(([,c])=>cssColor(c)).join(',')+')');
   root.querySelector('.km-ramp').style.background='linear-gradient(to right,'+colors.map(cssColor).join(',')+')';
   const outsideStops=colors.map(c=>cssColor(mix(c,exteriorTint,exteriorWash)));
   root.style.setProperty('--outer-depth-ramp','linear-gradient(to right,'+outsideStops.join(',')+')');
 }
 // Fit all local views to the same reference geometry. Using the actual
 // Kanto silhouette keeps margins tight without rescaling each new locality.
 function referencePoints(bounds,geologyOnly=false){
   const [lo,hi]=bounds;
   const {sw,ne,w,h,depth}=kantoModel,points=[];
   const step=geologyOnly?1:2;
   for(let j=0;j<h;j+=step)for(let i=0;i<w;i+=step){
     const k=j*w+i,x=sw[0]+i*(ne[0]-sw[0])/(w-1),y=sw[1]+j*(ne[1]-sw[1])/(h-1);
     if(geologyOnly?depth[k]<0:(x<lo[0]||x>hi[0]||y<lo[1]||y>hi[1]))continue;
     const rx=x-(lo[0]+hi[0])/2,ry=y-(lo[1]+hi[1])/2;
     const height=geologyOnly&&kantoElevation[k]===-32768?kantoSeismicSurface[k]:kantoElevation[k];
     if(height!==-32768)points.push([rx,ry,height/1000]);
     if(depth[k]>=0)points.push([rx,ry,-depth[k]/100]);
   }
   return points;
 }
 const wideReference=referencePoints([kantoModel.sw,kantoModel.ne]);
 const geologyReference=referencePoints(kantoModel.plainBounds,true);
 const bosoReference=referencePoints(kantoModel.bosoBounds);
 function createRenderer(data,heights){
 const {w,h,sw,ne,depth}=data;
 const dx=(ne[0]-sw[0])/(w-1),dy=(ne[1]-sw[1])/(h-1);
 const zone=data.national?depth:new Int16Array(depth),xpos=new Float32Array(w*h),ypos=new Float32Array(w*h);
 const missing=data.missing??-1;
 const elevation=Int16Array.from(heights),marine=data.marine??new Uint8Array(w*h);
 const shore=data.national?null:CoverageEdge.shoreline(data,kantoLandRings);
 if(!data.national){
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
     const k=j*w+i,x=clamp(sw[0]+i*dx,sw[0]+1e-6,ne[0]-1e-6),y=clamp(sw[1]+j*dy,sw[1]+1e-6,ne[1]-1e-6);
     marine[k]=Number(shore.isSea(x,y,Math.min(j,h-2)));
     const surface=kantoSeismicSurface[k];
     if(surface!==-32768&&(marine[k]||elevation[k]===-32768))elevation[k]=surface;
   }
 }
 const fallback=data.national?null:kantoSeismicBase;
 const seismicDepth=fallback?Float32Array.from(fallback,v=>v===-32768?NaN:-v/10):null;
 const {primaryFaces:faces,seismicFaces}=CoverageEdge.partition(w,h,zone,missing,fallback);
 const valid=[],seismicNodes=seismicFaces.length?[...new Set(seismicFaces)]:[];
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const k=j*w+i;xpos[k]=sw[0]+i*dx;ypos[k]=sw[1]+j*dy;
   if(zone[k]!==missing)valid.push(k);
 }
 let places=data.places.filter(([name])=>!summitsByName.has(name));
 if(!data.national){
   const original=new Set(places.map(([name])=>name));
   const preferred=['熊谷','東京','横浜','千葉','東京湾','房総半島','さいたま','川崎','船橋','八王子','相模原','つくば','川口','柏','木更津','水戸','宇都宮','前橋','川越'];
   const order=new Map(preferred.map((name,i)=>[name,i]));
   const additions=[];
   for(const [name,lon,lat,tier] of JapanAtlas.cities){
     const x=(lon-kantoOrigin[0])*kantoKx,y=(lat-kantoOrigin[1])*kmDegree;
     if(!original.has(name)&&x>=sw[0]&&x<=ne[0]&&y>=sw[1]&&y<=ne[1])additions.push([name,x,y,order.has(name)?0:tier]);
   }
   const priority=([name,,,tier])=>order.get(name)??(tier===undefined?30:50+tier);
   const cityTiers=new Map(JapanAtlas.cities.map(([name,,,tier])=>[name,tier]));
   places=[...places,...additions].sort((a,b)=>priority(a)-priority(b)).map(([name,x,y,tier])=>
     [name,x,y,tier??(cityTiers.has(name)?(order.has(name)?0:cityTiers.get(name)):undefined)]);
 }
 const [lon0,lat0]=data.center??kantoOrigin;
 const summits=atlasSummits.map(([name,lon,lat,metres,tier])=>[name,(lon-lon0)*(data.kx??kantoKx),(lat-lat0)*kmDegree,tier,metres])
   .filter(([,x,y])=>x>=sw[0]&&x<=ne[0]&&y>=sw[1]&&y<=ne[1]);
 const anchors=data.national?nationalAnchors:['熊谷','東京','東京湾','横浜','千葉'];
 const byName=new Map(places.map(point=>[point[0],point]));
 places=[...summits.filter(p=>p[0]==='富士山'),...anchors.filter(n=>byName.has(n)).map(n=>byName.get(n)),
   ...summits.filter(p=>p[0]!=='富士山'),...places.filter(p=>!anchors.includes(p[0]))];
 const geologicalEdges=data.national?null:CoverageEdge.segments(faces,null,xpos,ypos);
 const joins=geologicalEdges?CoverageEdge.sharedEdges(geologicalEdges,seismicFaces,w*h):[];
 const meshNodes=geologicalEdges?new Set(faces):null;
 const isolated=meshNodes?valid.filter(k=>!meshNodes.has(k)):[];
 // Map samples and well symbols share the same two triangles as the terrain.
 function sampleGrid(x,y,grid,missing){
   const u=(x-sw[0])/dx, v=(y-sw[1])/dy;
   const i=Math.floor(u), j=Math.floor(v);
   if(i<0||j<0||i>=w-1||j>=h-1)return null;
   const a=j*w+i, tx=u-i, ty=v-j;
   const corners=tx+ty<=1 ? [a,a+1,a+w] : [a+w+1,a+w,a+1];
   const weights=tx+ty<=1 ? [1-tx-ty,tx,ty] : [tx+ty-1,1-tx,1-ty];
   let value=0;
   for(let n=0;n<3;n++){
     if(weights[n]<=1e-9)continue;
     const k=corners[n];
     if(grid[k]===missing)return null;
     value+=grid[k]*weights[n];
   }
   return value;
 }
 function shownDepth(x,y){
   const local=sampleGrid(x,y,zone,missing);
   if(local!==null||!fallback||!exterior.checked)return local;
   const alt=sampleGrid(x,y,fallback,-32768);
   return alt===null?null:-alt/10;
 }
 const groundZ=(x,y)=>(sampleGrid(x,y,elevation,-32768)??0)/1000;
 const wells=TectonicLines.projectWells(data).map(([name,x,y])=>{
   const dep=sampleGrid(x,y,zone,missing);
   return {name,x,y,km:dep===null?null:dep*.01,ground:groundZ(x,y)};
 });
 const groundFaces=[],landVertices=[];
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const a=j*w+i,b=a+1,c=a+w,d=c+1;
   if(elevation[a]!==-32768)landVertices.push(a);
   if(i+1>=w||j+1>=h)continue;
   if([a,b,c].every(k=>elevation[k]!==-32768))groundFaces.push(a,b,c);
   if([b,d,c].every(k=>elevation[k]!==-32768))groundFaces.push(b,d,c);
 }
 const earth=Float32Array.from(elevation,v=>v===-32768?NaN:-v/10);
 function gradients(values,nodes,noData){
   const direction=new Float32Array(w*h),squared=new Float32Array(w*h);
   for(const k of nodes){
     const x=k%w,y=Math.floor(k/w),center=values[k];
     const neighbor=(i,j)=>{
       const v=values[clamp(j,0,h-1)*w+clamp(i,0,w-1)];
       return !Number.isFinite(v)||v===noData?center:v;
     };
     const gx=(neighbor(x+1,y)-neighbor(x-1,y))*.01/(2*dx);
     const gy=(neighbor(x,y+1)-neighbor(x,y-1))*.01/(2*dy);
     direction[k]=-.45*gx+.4*gy;squared[k]=gx*gx+gy*gy;
   }
   return {direction,squared};
 }
 const groundNormal=gradients(earth,landVertices,NaN),baseNormal=gradients(zone,valid,missing);
 const outerNormal=seismicDepth?gradients(seismicDepth,seismicNodes,NaN):null;
 // Sample the overlay inside terrain triangles so it follows relief and occlusion.
 const traceGeometry=TectonicLines.forGrid(data);
 let curtainPanels=null,coastPanels=null;
 const screenX=new Float32Array(w*h),screenY=new Float32Array(w*h),screenZ=new Float32Array(w*h),light=new Float32Array(w*h);
 return function frame(){
  scheduled=false;
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(!width||!height)return;
  const dpr=performance.now()<movingUntil?Math.min(1,window.devicePixelRatio||1)*.72:Math.min(window.devicePixelRatio||1,1.65);
  const W=Math.round(width*dpr),H=Math.round(height*dpr);
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
  ctx.setTransform(1,0,0,1,0,0);
  const yawR=yaw*deg,pitchR=pitch*deg,ca=Math.cos(yawR),sa=Math.sin(yawR),ct=Math.cos(pitchR),st=Math.sin(pitchR);
  const ex=Number(vertical.value);
  const groundVisible=mode.value!=='bottom',basementVisible=mode.value!=='land',both=groundVisible&&basementVisible;
  root.querySelector('.surface-label').hidden=!groundVisible;
  root.querySelector('.guide-key').hidden=!both;
  const fillExterior=!!fallback&&exterior.checked;
  const bottomName=data.national?'地震基盤':fillExterior?'基盤面':'地質基盤';
  const topName=sea.checked?'地表・海底':'地表';
  root.querySelector('.seabed-key').hidden=!sea.checked||!groundVisible;
  root.querySelector('.seismic-key').hidden=!fillExterior||!basementVisible;
  root.querySelector('.map-head h2').textContent=both?topName+'と'+bottomName:groundVisible?topName:bottomName;
  root.querySelector('.contour-key').hidden=!basementVisible;
  root.querySelector('.coverage-key').hidden=!geologicalEdges||!basementVisible;
  const showJoins=fillExterior&&basementVisible&&Math.abs(ct)>.0001;
  root.querySelector('.join-key').hidden=!showJoins;
  root.querySelector('.depth-legend').hidden=!basementVisible;
  faultLegend.textContent=groundVisible?'線は地表・海底に表示':'線の平面位置を基盤に投影';
  wellLegend.textContent='関東の丸印は坑井位置。';
  const origin=data.center??kantoOrigin,gridKx=data.kx??kantoKx;
  const cameraKx=data.national?kmDegree*Math.cos(camera.lat*deg):kantoKx;
  const stretch=cameraKx/gridKx;
  function project(x,y,alt){
   x*=stretch;
   const far=-x*sa+y*ca;
   return [x*ca+y*sa,-far*st-alt*ct,-far*ct+alt*st];
  }
  let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
  function extent(x,y){xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);}
  let scale,ox,oy;
  const frameCamera=camera??(!data.national&&view.value==='auto'?(width<450?narrowBasinCamera:basinCamera):null);
  if(frameCamera){
   scale=Math.min(width,height)/frameCamera.span;
   const center=project((frameCamera.lon-origin[0])*gridKx,(frameCamera.lat-origin[1])*kmDegree,(frameCamera.alt??0)*ex);
   ox=width/2-center[0]*scale;oy=height/2-center[1]*scale;
  }else{
   const [frameSW,frameNE]=bosoView?kantoModel.bosoBounds:plainView?kantoModel.plainBounds:[sw,ne];
   const cx=(frameSW[0]+frameNE[0])/2,cy=(frameSW[1]+frameNE[1])/2;
   for(const [x,y,z] of (bosoView?bosoReference:plainView?geologyReference:wideReference)){
    const pt=project(cx+x,cy+y,z*ex);extent(pt[0],pt[1]);
   }
   const pad=width<450?18:30,topPad=29,bottomPad=31;
   scale=Math.min((width-2*pad)/(xmax-xmin),(height-topPad-bottomPad)/(ymax-ymin));
   if(!plainView&&!bosoView&&!focused)scale*=regionalZoom;
   ox=(width-scale*(xmin+xmax))/2;oy=(height+topPad-bottomPad-scale*(ymin+ymax))/2;
   if(focused){
    const center=project((data.wells[0][1]+data.wells[1][1])/2,(data.wells[0][2]+data.wells[1][2])/2,(basementVisible?-ex*(wells[0].km+wells[1].km)/2:0)*(both?.5:1));
    scale=Math.min(width/74,height/(45+ex*1.7));ox=width/2-scale*center[0];oy=height/2-scale*center[1];
   }
  }
  if(frameCamera)lastCamera={...frameCamera};
  else{
   const u=(width/2-ox)/scale,v=(height/2-oy)/scale;
   const nearHorizon=Math.abs(st)<.18;
   const far=nearHorizon?-v*st:-v/st;
   lastCamera={lon:origin[0]+(u*ca-far*sa)/cameraKx,lat:origin[1]+(u*sa+far*ca)/kmDegree,span:Math.min(width,height)/scale};
   if(nearHorizon)lastCamera.alt=-v*ct/ex;
  }
  const scopeControl=root.querySelector('.scope-control');
  scopeControl.hidden=data.national&&!(activeKey==='all'&&returnPoint);
  scopeControl.textContent=data.national?'← '+locationName(returnPoint)+'に戻る':(plainView||bosoView||focused||camera?'関東広域を見る':'地質基盤を拡大');
  updateLocator(lastCamera, width/scale,height/scale/Math.max(.1,Math.abs(st)));
  const lineLayers={mtl:fault.checked,istl:istl.checked,hypotheses:alternatives.checked,mappedOnly:mappedOnly.checked};
  const hasLines=lineLayers.mtl||lineLayers.istl;
  const showCurtain=curtain.checked&&hasLines&&basementVisible;
  coastCurtain.disabled=!coast.checked||!basementVisible;
  const showCoastCurtain=coastCurtain.checked&&!coastCurtain.disabled;
  root.querySelector('.coast-curtain-key').hidden=!showCoastCurtain||Math.abs(ct)<=.0001;
  const faultCells=hasLines?traceGeometry.index(scale):null;
  curtainCaption.hidden=!showCurtain;curtainSourceKey.hidden=data.national;
  curtain.disabled=!hasLines;
  curtainHint.textContent=!hasLines?'構造線を選ぶと使えます。':curtain.checked&&!basementVisible?'「重ねる」か「底だけ」でカーテンが見えます。':'地表・海底と基盤がそろう区間を鉛直につなぎます。';
  const img=ctx.createImageData(W,H),pixels=img.data;
  const baseZ=new Float32Array(W*H).fill(-Infinity);
  const landZ=new Float32Array(W*H).fill(-Infinity);
  const exteriorPixel=fillExterior?new Uint8Array(W*H):null;
  const gridKm=[5,10,25,50,100,250,500,1000].find(k=>k*scale*Math.max(.2,Math.abs(st))>=26)??1000;
  function drawMesh(isLand,values,nodes,triangles,zbuffer,output,outer=false){
   const normal=isLand?groundNormal:outer?outerNormal:baseNormal;
   for(const k of nodes){
    const pt=project(xpos[k],ypos[k],-values[k]*.01*ex);
    screenX[k]=(ox+pt[0]*scale)*dpr;screenY[k]=(oy+pt[1]*scale)*dpr;screenZ[k]=pt[2];
    light[k]=(isLand?.68:.82)+(isLand?.44:.24)*(normal.direction[k]*ex+.80)/Math.sqrt(1+normal.squared[k]*ex*ex);
   }
   for(let f=0;f<triangles.length;f+=3){
   const a=triangles[f],b=triangles[f+1],c=triangles[f+2];
   const cell=b===a+1?a:a-1,row=Math.floor(cell/w);
   const waterClass=shore?shore.cells[cell]:Number(marine[a]+marine[b]+marine[c]>=2);
   if(waterClass===1&&!sea.checked)continue;
   const ax=screenX[a],ay=screenY[a],ux=screenX[b]-ax,uy=screenY[b]-ay,vx=screenX[c]-ax,vy=screenY[c]-ay;
   if((ax<0&&screenX[b]<0&&screenX[c]<0)||(ax>W&&screenX[b]>W&&screenX[c]>W)||
      (ay<0&&screenY[b]<0&&screenY[c]<0)||(ay>H&&screenY[b]>H&&screenY[c]>H))continue;
   const den=ux*vy-uy*vx;if(Math.abs(den)<.01)continue;
   const x0=clamp(Math.floor(Math.min(ax,ax+ux,ax+vx)),0,W-1),x1=clamp(Math.ceil(Math.max(ax,ax+ux,ax+vx)),0,W-1);
   const y0=clamp(Math.floor(Math.min(ay,ay+uy,ay+vy)),0,H-1),y1=clamp(Math.ceil(Math.max(ay,ay+uy,ay+vy)),0,H-1);
   const kd1=values[b]-values[a],kd2=values[c]-values[a],dz1=screenZ[b]-screenZ[a],dz2=screenZ[c]-screenZ[a],l1=light[b]-light[a],l2=light[c]-light[a];
   const gradient=Math.min(4, Math.hypot((kd1*vy-kd2*uy)/den,(kd2*ux-kd1*vx)/den)*dpr);
   const nearby=hasLines&&(isLand||!groundVisible)?faultCells.get(cell):null;
   for(let py=y0;py<=y1;py++)for(let px=x0;px<=x1;px++){
    const rx=px+.5-ax,ry=py+.5-ay,pu=(rx*vy-ry*vx)/den,pv=(ux*ry-uy*rx)/den;
    if(pu<-.00001||pv<-.00001||pu+pv>1.00001)continue;
    const pos=py*W+px,z=screenZ[a]+pu*dz1+pv*dz2;if(z<=zbuffer[pos])continue;
    const mapX=xpos[a]+pu*(xpos[b]-xpos[a])+pv*(xpos[c]-xpos[a]);
    const mapY=ypos[a]+pu*(ypos[b]-ypos[a])+pv*(ypos[c]-ypos[a]);
    const offshore=waterClass===1||(waterClass===2&&(isLand||!sea.checked)&&shore.isSea(mapX,mapY,row));
    if(offshore&&!sea.checked)continue;
    zbuffer[pos]=z;
    if(exteriorPixel&&!isLand)exteriorPixel[pos]=outer?1:0;
    const dep=values[a]+pu*kd1+pv*kd2,rem=Math.abs(dep-50*Math.round(dep/50));
    let lit=light[a]+pu*l1+pv*l2;
    const idx=4*pos;
    let rgb,opacity=1,hatching=0;
    if(isLand){
     const elev=-dep*10;
     rgb=offshore?seabedColors[clamp(Math.round(-elev),0,seabedColors.length-1)]:elev<100?[218,192,138]:elev<350?[191,179,128]:[157,159,113];
     const dist=Math.min(Math.abs(mapX-gridKm*Math.round(mapX/gridKm)),Math.abs(mapY-gridKm*Math.round(mapY/gridKm)));
     const grid=Math.max(0,1-dist*scale/0.85);
     lit*=1-(offshore?.26:.20)*grid;
     // Ground opacity is independent of the subsurface survey footprint.
     opacity=both?(offshore?.38+.12*grid:.27+.13*grid):1;
    }else{
     if(dep>4&&gradient>.045)lit*=1-.26*clamp(1-rem/(gradient*.68+.01),0,1);
     rgb=table[clamp(Math.round(dep),0,400)];
     if(outer){
       const phase=(mapX+mapY)*scale*.7071;
       const distance=Math.abs(phase-9*Math.round(phase/9));
       hatching=.35*Math.max(0,1-distance/.95);
     }
    }
    const ink=nearby?TectonicLines.mark(nearby,mapX,mapY,scale,lineLayers):null;
    for(let i=0;i<3;i++){
     let channel=rgb[i]*lit;
     if(outer){
      // Keep the surface opaque and its height unchanged. Lightness encodes
      // source independently of hill shading, face visibility and depth tests.
      channel=channel*(1-exteriorWash)+exteriorTint[i]*exteriorWash;
      channel=channel*(1-hatching)+hatchColor[i]*hatching;
     }
     output[idx+i]=ink?ink[i]:channel;
    }
    output[idx+3]=ink?255:Math.round(255*opacity);
   }
   }
  }
  const sampleHits=new Map();
  let joinHits=null;
  if(basementVisible){
    if(fillExterior)drawMesh(false,seismicDepth,seismicNodes,seismicFaces,baseZ,pixels,true);
    drawMesh(false,zone,valid,faces,baseZ,pixels);
    if(showJoins){
      const seamPoint=(x,y,z)=>{const v=project(x,y,z*ex);return [(ox+v[0]*scale)*dpr,(oy+v[1]*scale)*dpr,v[2]];};
      const visible=sea.checked?null:({a,b},t)=>{
        const y=ypos[a]+t*(ypos[b]-ypos[a]);
        return !shore.isSea(xpos[a]+t*(xpos[b]-xpos[a]),y,clamp(Math.floor((y-sw[1])/dy),0,h-2));
      };
      joinHits=CoverageEdge.drawJoins(joins,xpos,ypos,zone,fallback,seamPoint,pixels,baseZ,W,H,visible);
    }
    if(geologicalEdges)CoverageEdge.render(geologicalEdges,screenX,screenY,screenZ,pixels,baseZ,W,H,dpr,scale);
    // A valid contour sample without a complete adjacent triangle is a
    // point, not a reason to drop it or grow a surface into a gap.
    const radius=2*dpr;
    for(const k of isolated){
      if(marine[k]&&!sea.checked)continue;
      const x=screenX[k],y=screenY[k],z=screenZ[k];
      for(let py=Math.max(0,Math.floor(y-radius));py<Math.min(H,y+radius);py++)
       for(let px=Math.max(0,Math.floor(x-radius));px<Math.min(W,x+radius);px++){
        const pos=py*W+px,dist=Math.hypot(px+.5-x,py+.5-y);
        if(dist>radius||z<baseZ[pos])continue;
        const rgb=dist>1.25*dpr?fg:table[clamp(Math.round(zone[k]),0,400)];
        pixels.set(rgb,4*pos);pixels[4*pos+3]=255;baseZ[pos]=z;sampleHits.set(pos,k);
        if(exteriorPixel)exteriorPixel[pos]=0;
      }
    }
  }
  const landPixels=both?new Uint8ClampedArray(pixels.length):pixels;
  if(groundVisible)drawMesh(true,earth,landVertices,groundFaces,landZ,landPixels);
  let wall=null,coastWall=null;
  if((showCurtain||showCoastCurtain)&&Math.abs(ct)>.0001){
    const wallPoint=(p,alt)=>{
      const v=project(p.x,p.y,alt*ex);
      return [(ox+v[0]*scale)*dpr,(oy+v[1]*scale)*dpr,v[2],p.phase];
    };
    if(showCurtain){
      curtainPanels??=TraceCurtains.panels(data,traceGeometry.segments,elevation,zone,missing,null,marine,fallback);
      wall=TraceCurtains.rasterize(curtainPanels,lineLayers,sea.checked,wallPoint,W,H,scale,baseZ,dpr);
    }
    if(showCoastCurtain){
      coastPanels??=TraceCurtains.panels(data,TraceCurtains.coastSegments(data.coast),elevation,zone,missing,null,marine,fallback);
      if(coastPanels.length)coastWall=TraceCurtains.rasterize(coastPanels,{coast:true,exterior:fillExterior},sea.checked,wallPoint,W,H,scale,baseZ,dpr);
    }
  }
  if(both||wall||coastWall)for(let pos=0;pos<baseZ.length;pos++){
    const i=4*pos,hasWall=wall&&wall.ink[pos];
    let alpha=both&&landZ[pos]>=baseZ[pos]?landPixels[i+3]/255:0;
    // Keep the projection legible beneath translucent terrain, including the
    // mountain margin where no regional geological surface is available.
    if(hasWall&&alpha>0&&alpha<1&&wall.depth[pos]<landZ[pos])alpha=Math.min(alpha,.37);
    // Composite both translucent walls and the ground from back to front.
    let first=hasWall?wall:null,second=null;
    if(coastWall&&coastWall.ink[pos]){
      if(!first||coastWall.depth[pos]<=first.depth[pos]){second=first;first=coastWall;}
      else second=coastWall;
    }
    const groundDepth=alpha?landZ[pos]:-Infinity;
    if(first&&first.depth[pos]<=groundDepth)TraceCurtains.put(pixels,first,pos);
    if(second&&second.depth[pos]<=groundDepth)TraceCurtains.put(pixels,second,pos);
    if(alpha){
      if(!pixels[i+3])for(let k=0;k<4;k++)pixels[i+k]=landPixels[i+k];
      else if(pixels[i+3]===255)for(let k=0;k<3;k++)pixels[i+k]=landPixels[i+k]*alpha+pixels[i+k]*(1-alpha);
      else TraceCurtains.blend(pixels,i,landPixels.subarray(i,i+3),alpha);
    }
    if(first&&first.depth[pos]>groundDepth)TraceCurtains.put(pixels,first,pos);
    if(second&&second.depth[pos]>groundDepth)TraceCurtains.put(pixels,second,pos);
  }
  ctx.putImageData(img,0,0);ctx.setTransform(dpr,0,0,dpr,0,0);
  const P=(x,y,z)=>{const a=project(x,y,z);return [ox+a[0]*scale,oy+a[1]*scale];};
  pickPoint=(screenX,screenY)=>{
   const ix=clamp(Math.floor(screenX*dpr),0,W-1),iy=clamp(Math.floor(screenY*dpr),0,H-1);
   const z=Math.max(landZ[iy*W+ix],baseZ[iy*W+ix]);
   const u=(screenX-ox)/scale,v=(screenY-oy)/scale;
   const hit=Number.isFinite(z);
   // An empty basement pixel has no 3D pick. Only a vertical (map) view
   // identifies its geographic location unambiguously without a surface.
   if(!hit&&(data.national||groundVisible||st<.99999))return null;
   const far=hit?-v*st-z*ct:-v/st;
   const pixel=iy*W+ix,point=baseZ[pixel]>=landZ[pixel]?sampleHits.get(pixel):undefined;
   const x=point===undefined?(u*ca-far*sa)/stretch:xpos[point],y=point===undefined?u*sa+far*ca:ypos[point];
   if(!hit&&(x<sw[0]||x>ne[0]||y<sw[1]||y>ne[1]))return null;
   const nearest=clamp(Math.round((y-sw[1])/dy),0,h-1)*w+clamp(Math.round((x-sw[0])/dx),0,w-1);
   const edge=point===undefined&&baseZ[pixel]>landZ[pixel]?joinHits?.get(pixel):null;
   let join=null;
   if(edge){
     const {a,b}=edge,ex=xpos[b]-xpos[a],ey=ypos[b]-ypos[a];
     const t=clamp(((x-xpos[a])*ex+(y-ypos[a])*ey)/(ex*ex+ey*ey),0,1);
     join={primary:-10*(zone[a]+t*(zone[b]-zone[a])),seismic:fallback[a]+t*(fallback[b]-fallback[a])};
   }
   const local=point===undefined?sampleGrid(x,y,zone,missing):zone[point];
   const pickBase=hit&&baseZ[iy*W+ix]>landZ[iy*W+ix];
   const usingExterior=fillExterior&&(pickBase?!!exteriorPixel[iy*W+ix]:local===null&&shownDepth(x,y)!==null);
   const behind=both&&!pickBase&&!sampleHits.has(pixel)?(joinHits?.has(pixel)?'join':exteriorPixel?.[pixel]===1?'seismic':null):null;
   return {behind,lon:origin[0]+x/gridKx,lat:origin[1]+y/kmDegree,altitude:hit?-v*ct+z*st:0,
     hit,join,emptyBasement:!hit,marine:shore?shore.isSea(x,y,clamp(Math.floor((y-sw[1])/dy),0,h-2)):!!marine[nearest],seismic:data.national||usingExterior,usingExterior,
     surface:sampleGrid(x,y,elevation,-32768),local,base:local??shownDepth(x,y)};
  };
  function path(points){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.stroke();}
  const depthTolerance=1/(scale*dpr);
  function guideVisibility(pos,z){
   if(z<baseZ[pos]-depthTolerance)return 0;
   const ground=landZ[pos]>z+depthTolerance?1-landPixels[4*pos+3]/255:1;
   return ground*TraceCurtains.transmission(wall,pos,z+depthTolerance)*TraceCurtains.transmission(coastWall,pos,z+depthTolerance);
  }
  function onVisibleSurface(point,z,buffer){
   const u=point[0]*dpr-.5,v=point[1]*dpr-.5,i=Math.floor(u),j=Math.floor(v);
   if(i<0||j<0||i+1>=W||j+1>=H)return false;
   const a=j*W+i,fx=u-i,fy=v-j;
   const depths=[buffer[a],buffer[a+1],buffer[a+W],buffer[a+W+1]];
   const front=depths.every(Number.isFinite)?(1-fy)*((1-fx)*depths[0]+fx*depths[1])+fy*((1-fx)*depths[2]+fx*depths[3]):buffer[Math.round(v)*W+Math.round(u)];
   return z>=front-depthTolerance;
  }
  function depthGuide(x,y,top,bottom,ground,base,highlight=false){
   return DepthGuides.draw(ctx,guideScratch,[...top,project(x,y,ground*ex)[2]],[...bottom,project(x,y,base*ex)[2]],W,H,dpr,guideVisibility,highlight);
  }
  if(coast.checked){
   for(const line of data.coast){
    const pts=line.map(([x,y])=>P(x,y,0));
    ctx.strokeStyle=cssColor(bg);ctx.globalAlpha=.8;ctx.lineWidth=2.6;path(pts);
    ctx.strokeStyle=cssColor(coastInk);ctx.globalAlpha=1;ctx.lineWidth=1.25;path(pts);
   }
  }
  const fs=width<450?11:13;
  const boxes=[],centers=[];
  {
   const origin=canvas.getBoundingClientRect();
   for(const control of [root.querySelector('.camera-controls'),locator,root.querySelector('.map-zoom')]){
    if(control.hidden)continue;
    const r=control.getBoundingClientRect();
    boxes.push([r.left-origin.left-2,r.top-origin.top-2,r.right-origin.left+2,r.bottom-origin.top+2]);
   }
  }
  function reserveLabel(x,y,tw,size,below=0){
   const rect=[x-3,y-size-1,x+tw+3,y+below+3];
   if(rect[0]<1||rect[2]>width-1||rect[1]<1||rect[3]>height-1||boxes.some(b=>b[2]>rect[0]&&b[0]<rect[2]&&b[3]>rect[1]&&b[1]<rect[3]))return false;
   boxes.push(rect);return true;
  }
  faultKey.hidden=!fault.checked;root.querySelector('.trace-options').hidden=!fault.checked;traceKey.hidden=!hasLines;
  mtlColorKey.hidden=!fault.checked;istlColorKey.hidden=!istl.checked;
  hypothesisKey.hidden=!fault.checked||!alternatives.checked||mappedOnly.checked;
  root.querySelector('.inferred-key').hidden=mappedOnly.checked;
  root.querySelector('.generalized-key').hidden=mappedOnly.checked;
  mappedOnly.disabled=!hasLines;
  alternatives.disabled=mappedOnly.checked;
  if(!data.national||(fault.checked&&scale>=1.25)){
   ctx.font='600 '+fs+'px system-ui,sans-serif';ctx.lineJoin='round';
   const positions=wells.map(well=>P(well.x,well.y,(groundVisible?well.ground:-well.km)*ex));
   wells.forEach(({name,x:mapX,y:mapY,km,ground},i)=>{
    if(km===null)return;
    const [x,y]=positions[i],other=positions[1-i];
    const ix=Math.floor(x*dpr),iy=Math.floor(y*dpr);
    if(ix<0||iy<0||ix>=W||iy>=H)return;
    const cameraDepth=project(mapX,mapY,(groundVisible?ground:-km)*ex)[2];
    if(cameraDepth<(groundVisible?landZ:baseZ)[iy*W+ix]-1.5/scale)return;
    if(both)depthGuide(mapX,mapY,[x,y],P(mapX,mapY,-km*ex),ground,-km);
    const side=x<other[0]?-1:1,tw=ctx.measureText(name).width;
    const near=side<0?-9-tw:9,far=side<0?9:-9-tw;
    const offsets=[[near,-10],[near,18],[far,-10],[far,18],[-tw/2,33],[-tw/2,50]];
    const label=offsets.map(([dx,dy])=>[x+dx,y+dy]).find(([tx,ty])=>reserveLabel(tx,ty,tw,fs));
    if(label){ctx.lineWidth=1;ctx.strokeStyle='#8d302a';path([[x,y],[clamp(x,label[0],label[0]+tw),label[1]-3]]);}
    ctx.fillStyle=cssColor(bg);ctx.beginPath();ctx.arc(x,y,3.1,0,Math.PI*2);ctx.fill();
    ctx.lineWidth=1.8;ctx.stroke();
    if(!label)return;
    const [tx,ty]=label;
    ctx.lineWidth=3.6;ctx.strokeStyle=cssColor(bg);ctx.strokeText(name,tx,ty);
    ctx.fillStyle='#842c26';ctx.fillText(name,tx,ty);
   });
  }
  const cityFont=data.national&&scale<.9?Math.min(fs,11):fs;
  ctx.font='500 '+cityFont+'px system-ui,sans-serif';ctx.lineJoin='round';
  const span=Math.min(width,height)/scale;
  const detail=data.national?clamp(Math.log2(1800/span)/5.5,0,1):clamp(Math.log2(120/span)/2.5,0,1);
  const spacing=(data.national?(width<450?24:32):(width<450?70:100))*(1-.35*detail);
  const areaPerCity=data.national?(width<450?14500:28500):(width<450?12500:22500);
  const cityBudget=Math.max(5,Math.round(width*height/(areaPerCity*(1-.45*detail))));
  const peakBudget=span>700?(width<450?3:5):8;
  let cityCount=0,peakCount=0;
  const chosenPlace=/^(city|peak):/.test(activeKey)?activeKey.slice(5):'';
  const placeOrder=chosenPlace?[...places].sort((a,b)=>Number(b[0]===chosenPlace)-Number(a[0]===chosenPlace)):places;
  for(const [name,x,y,tier,summitHeight] of placeOrder){
   const isPeak=summitHeight!==undefined,isCity=tier!==undefined&&!isPeak;
   if(isPeak&&name!==chosenPlace&&(peakCount>=peakBudget||(tier>0&&span>650)))continue;
   if(isCity&&cityCount>=cityBudget)continue;
   if(isCity&&tier===2&&name!==chosenPlace&&(data.national?span>400:span>=90)&&cityCount>=Math.ceil(cityBudget*.55))continue;
   const water=name==='東京湾',region=name==='房総半島',area=water||region;
   if(water&&!coast.checked)continue;
   const dep=shownDepth(x,y);
   const surface=sampleGrid(x,y,elevation,-32768);
   if(groundVisible&&surface===null)continue;
   const ground=surface/1000,top=P(x,y,ground*ex);
   const bottom=dep===null?null:P(x,y,-dep*.01*ex);
   if(!groundVisible&&!bottom)continue;
   const anchor=groundVisible?top:bottom;
   if(anchor[0]<0||anchor[0]>=width||anchor[1]<0||anchor[1]>=height)continue;
   const anchorZ=project(x,y,(groundVisible?ground:-dep*.01)*ex)[2];
   if(!onVisibleSurface(anchor,anchorZ,groundVisible?landZ:baseZ))continue;
   if(groundVisible&&basementVisible&&!onVisibleSurface(anchor,anchorZ,baseZ))continue;
   const minGap=!data.national&&tier===0?spacing*.63:spacing;
   if(isCity&&name!==chosenPlace&&centers.some(([ax,ay])=>Math.hypot(ax-anchor[0],ay-anchor[1])<minGap))continue;
   const text=isPeak&&name===chosenPlace?name+' 山頂'+summitHeight.toLocaleString('ja-JP')+' m':name;
   const tokyo=!data.national&&name==='東京'&&basementVisible&&dep!==null;
   const reportDepth=tokyo||(!data.national&&name==='熊谷'&&basementVisible&&dep!==null);
   const metres=reportDepth?'海面下'+(dep*.01).toFixed(1)+' km':'';
   let footLabel=null;
   const footText='東京直下　'+metres;
   const footVisible=tokyo&&both&&depthGuide(x,y,top,bottom,ground,-dep*.01,true);
   if(footVisible&&Math.abs(top[1]-bottom[1])>3*cityFont){
    const tw=ctx.measureText(footText).width;
    for(const [dx,dy] of [[9,-7],[-tw-9,-7],[9,cityFont+3],[-tw-9,cityFont+3]]){
     const tx=bottom[0]+dx,ty=bottom[1]+dy;
     if(reserveLabel(tx,ty,tw,cityFont)){footLabel=[tx,ty];break;}
    }
   }
   const depthNote=reportDepth&&!footLabel?'基盤 '+metres:'';
   const tw=Math.max(ctx.measureText(text).width,depthNote?ctx.measureText(depthNote).width:0);
   const offsets=isPeak?[[-tw-7,-6],[6,-8],[6,cityFont+3],[-tw-6,cityFont+3]]:region?[[8,-6],[-tw-7,-8],[4,15]]:water?[[2,8],[-tw-4,6],[0,18]]:[[6,-5],[6,cityFont+3],[-tw-6,-5],[-tw-6,cityFont+3]];
   if(depthNote)offsets.push([-tw*.3,cityFont+7],[-tw-8,cityFont+26],[8,cityFont+26],[-tw/2,cityFont+47]);
   let label=null;
   for(const [sx,sy] of offsets){
    const tx=anchor[0]+sx,ty=anchor[1]+sy;
    if(reserveLabel(tx,ty,tw,cityFont,depthNote?cityFont+2:0)){label=[tx,ty];break;}
   }
   if((isCity||isPeak)&&!label&&!footLabel)continue;
   if(isCity)cityCount++;
   if(isPeak)peakCount++;
   if(label&&!isPeak)centers.push(anchor);
   if(both&&bottom&&!tokyo)depthGuide(x,y,top,bottom,ground,-dep*.01);
   ctx.strokeStyle=cssColor(bg);ctx.lineWidth=1.6;ctx.beginPath();
   if(isPeak){
    const [px,py]=anchor;
    ctx.moveTo(px,py-5);ctx.lineTo(px+4.6,py+3.3);ctx.lineTo(px-4.6,py+3.3);ctx.closePath();
    ctx.fillStyle='#844518';
   }else{ctx.arc(...anchor,area||data.national&&scale<.9?2.1:2.65,0,Math.PI*2);ctx.fillStyle=cssColor(fg);}
   ctx.fill();ctx.stroke();
   if(label){
    if(depthNote&&label[1]-anchor[1]>cityFont+12){
     ctx.strokeStyle=cssColor(muted);ctx.lineWidth=.8;
     path([anchor,[clamp(anchor[0],label[0],label[0]+tw),label[1]-cityFont]]);
    }
    ctx.strokeStyle=cssColor(bg);ctx.lineWidth=3.5;ctx.strokeText(text,...label);
    ctx.fillStyle=isPeak?'#713c17':cssColor(water?coastInk:fg);ctx.fillText(text,...label);
   }
   if(footLabel){
    ctx.strokeStyle=cssColor(bg);ctx.lineWidth=3.2;ctx.strokeText(footText,...footLabel);
    ctx.fillStyle='#783e35';ctx.fillText(footText,...footLabel);
   }
   if(label&&depthNote){
    const tx=label[0],ty=label[1]+cityFont+2;
    ctx.strokeStyle=cssColor(bg);ctx.lineWidth=3.2;ctx.strokeText(depthNote,tx,ty);
    ctx.fillStyle=cssColor(fg);ctx.fillText(depthNote,tx,ty);
   }
  }
  const deep=P(12.5,-42.2,-4*ex);
  if(!data.national && basementVisible && onVisibleSurface(deep,project(12.5,-42.2,-4*ex)[2],baseZ) && deep[0]>0 && deep[0]<width && deep[1]>0 && deep[1]<height){
  const deepText='海面下 4 km', deepWidth=ctx.measureText(deepText).width;
  const offset=width<450?18:30;
  const choices=[[offset,-16],[-deepWidth-offset,-16],[offset,22],[-deepWidth-offset,22],[-deepWidth/2,-32]];
  const label=choices.map(([dx,dy])=>[clamp(deep[0]+dx,4,width-deepWidth-5),clamp(deep[1]+dy,fs+3,height-8)])
    .find(([x,y])=>reserveLabel(x,y,deepWidth,fs));
  if(label){
   const end=[clamp(deep[0],label[0],label[0]+deepWidth),label[1]-5];
   ctx.lineWidth=2.4;ctx.strokeStyle=cssColor(bg);path([deep,end]);
   ctx.lineWidth=.85;ctx.strokeStyle=cssColor(fg);path([deep,end]);
   ctx.strokeStyle=cssColor(bg);ctx.lineWidth=3.5;ctx.strokeText(deepText,...label);ctx.fillStyle=cssColor(fg);ctx.fillText(deepText,...label);
  }
  ctx.beginPath();ctx.arc(deep[0],deep[1],2.4,0,Math.PI*2);ctx.fillStyle=cssColor(bg);ctx.fill();ctx.stroke();
  }
  ctx.font='500 11px system-ui,sans-serif';ctx.fillStyle=cssColor(fg);ctx.strokeStyle=cssColor(muted);ctx.lineWidth=1;
  tiltReadout.hidden=view.value!=='free';
  const tilt=Math.round(Math.abs(pitch));
  tiltReadout.textContent=tilt===0?'水平':(pitch>0?'上から ':'下から ')+tilt+'°';
  // The compass follows projected north, including when seen from below.
  if(Math.hypot(sa,ca*st)>.001)compass.style.transform='rotate('+Math.atan2(sa,ca*st)+'rad)';
  const rulerKm=[.5,1,2,5,10,25,50,100,250,500,1000].filter(v=>v*scale<=Math.min(92,width*.22)).pop()??.5,bar=rulerKm*scale,bx=12,by=height-8;path([[bx,by-4],[bx,by],[bx+bar,by],[bx+bar,by-4]]);ctx.fillText(rulerKm+' km',bx,by-7);
 }
 } // createRenderer
 const kantoDraw=createRenderer(kantoModel,kantoElevation);
 let regionDraw=kantoDraw,renderedGrid=null,national=false,navIndex=0,returnPoint=null;
 const memo={kanto:null,japan:null};
 const regionChoice=root.querySelector('#region-choice'),notice=root.querySelector('#load-notice');
 const backButton=root.querySelector('.back-map'),compareButton=root.querySelector('.compare-here');
 const locator=root.querySelector('.locator'),locatorBox=locator.querySelector('i');
 const placeName=root.querySelector('h1'),intro=root.querySelector('#intro-text'),kantoIntro=intro.textContent;
 const cityByName=new Map(JapanAtlas.cities.map(([name,lon,lat])=>[name,[lon,lat]]));
 cityByName.set('房総半島',[140.27,35.45]);
 cityByName.set('宇都宮南方',[139.86756,36.495]);
 cityByName.set('東京湾中央',[139.85,35.45]);cityByName.set('九十九里浜沖',[140.6,35.45]);
 regionChoice.add(new Option('日本全図','all'));
 const regionalOptions=document.createElement('optgroup');regionalOptions.label='関東の注目地点';
 for(const name of ['房総半島','宇都宮南方','東京湾中央','九十九里浜沖'])regionalOptions.append(new Option(name+'周辺','city:'+name));
 regionChoice.append(regionalOptions);
 const mountainOptions=document.createElement('optgroup');mountainOptions.label='主な山';
 for(const [name] of atlasSummits)mountainOptions.append(new Option(name+'周辺','peak:'+name));
 regionChoice.append(mountainOptions);
 const customOption=new Option('現在の表示地点','custom');customOption.disabled=true;regionChoice.add(customOption);
 const scaleButtons=[...root.querySelectorAll('[data-scale]')];
 const minSpan=12,maxSpan=6500;
 const traceStops=TectonicLines.stops;
 let tourStop=null;
 const tours={
   mtl:{name:'中央構造線',stops:traceStops.filter(s=>s.line==='mtl')},
   istl:{name:'糸魚川―静岡構造線',stops:traceStops.filter(s=>s.line==='istl')}
 };
 for(const [id,tour] of Object.entries(tours)){
   const group=document.createElement('optgroup');group.label=tour.name+(id==='mtl'?'を西から東へ':'を北から南へ');
   for(const stop of tour.stops)group.append(new Option(stop.label,stop.key));
   regionChoice.append(group);
 }
 const cityGroups=new Map();
 for(const city of JapanAtlas.cities){
   const name=city[0],pref=city[4];
   if(!cityGroups.has(pref)){
     const group=document.createElement('optgroup');group.label=pref;regionChoice.append(group);cityGroups.set(pref,group);
   }
   cityGroups.get(pref).append(new Option(name+'周辺','city:'+name));
 }
 function currentTour(){
   const id=tourStop?.split(':')[0];
   return tours[id]?.stops??[];
 }
 const kantoNames={boso:'房総半島',plain:'関東平野',wells:'岩槻・松伏',wide:'関東広域'};

 function dimensions(){return [Math.max(1,canvas.clientWidth),Math.max(1,canvas.clientHeight)];}
 function gridProjection(lat){return kmDegree*Math.cos(lat*deg);}
 function frameName(){return focused?'wells':bosoView?'boso':plainView?'plain':'wide';}
 function locationName(state){
   if(!state)return '前の地点';
   if(!state.national)return kantoNames[state.frame]??'関東';
   if(state.key==='all')return '日本全図';
   const traceStop=traceStops.find(s=>s.key===state.key);
   if(traceStop)return traceStop.label;
   if(/^(city|peak):/.test(state.key))return state.key.slice(5);
   if(state.key.startsWith('match:'))return kantoNames[state.key.slice(6)]??'関東';
   return '選択地点';
 }
 function updateLocator(cam,visibleWidth,visibleHeight){
   locator.hidden=national&&activeKey==='all';
   locatorBox.style.left=clamp((cam.lon-120)/30*100,0,100)+'%';
   locatorBox.style.top=clamp((47-cam.lat)/24*100,0,100)+'%';
   locatorBox.style.width=Math.min(100,visibleWidth/gridProjection(cam.lat)/30*100)+'%';
   locatorBox.style.height=Math.min(100,visibleHeight/kmDegree/24*100)+'%';
 }
 function neededWindow(){
   const [w,h]=dimensions(),sc=Math.min(w,h)/camera.span;
   const sin=Math.sin(pitch*deg),cos=Math.cos(pitch*deg),ac=Math.abs(Math.cos(yaw*deg)),as=Math.abs(Math.sin(yaw*deg));
   const altitudeRange=(14+Math.abs(camera.alt??0))*Number(vertical.value);
   const halfX=w/(2*sc),halfY=(h/(2*sc)+cos*altitudeRange)/Math.max(.045,Math.abs(sin));
   const lonRadius=(ac*halfX+as*halfY)/gridProjection(camera.lat),latRadius=(as*halfX+ac*halfY)/kmDegree;
   return JapanAtlas.windowFor([camera.lon-lonRadius,camera.lat-latRadius,camera.lon+lonRadius,camera.lat+latRadius],
     Math.max(1,(performance.now()<movingUntil?3.9:1.9)/sc),renderedGrid);
 }
 window.addEventListener('atlas-detail',()=>{if(national)redraw();});
 function paint(){
   scheduled=false;
   if(national){
     const grid=neededWindow();
     if(grid!==renderedGrid){renderedGrid=grid;regionDraw=createRenderer(grid,grid.elevation);}
     activeData=grid;
     regionDraw();
   }else{kantoDraw();}
 }
 function redraw(){if(!scheduled){scheduled=true;requestAnimationFrame(paint);}}
 function interacting(){
   movingUntil=performance.now()+130;clearTimeout(settleTimer);settleTimer=setTimeout(redraw,145);
 }
 function wideSpan(){
   const [w,h]=dimensions(),ca=Math.cos(yaw*deg),sa=Math.sin(yaw*deg),st=Math.sin(pitch*deg),ct=Math.cos(pitch*deg);
   let lo=Infinity,hi=-Infinity,top=Infinity,bottom=-Infinity;
   for(const [x,y,z] of wideReference){
     const u=x*ca+y*sa,v=(x*sa-y*ca)*st-z*Number(vertical.value)*ct;
     lo=Math.min(lo,u);hi=Math.max(hi,u);top=Math.min(top,v);bottom=Math.max(bottom,v);
   }
   return Math.min(w,h)/(regionalZoom*Math.min((w-2*(w<450?18:30))/(hi-lo),(h-60)/(bottom-top)));
 }
 function fitNationalCamera(key,heading,tilt,exaggeration,variants){
   const stop=traceStops.find(item=>item.key===key);
   let points=JapanAtlas.outline;
   if(stop){
     const [west,south,east,north]=stop.box;
     points=stop.key===stop.line?TectonicLines.locations(stop.line,variants):[[west,south],[west,north],[east,south],[east,north]];
   }
   const [w,h]=dimensions(),side=w<450?14:24,top=stop?(w<450?66:95):26,bottom=stop?31:24;
   const ca=Math.cos(heading*deg),sa=Math.sin(heading*deg),st=Math.sin(tilt*deg),ct=Math.cos(tilt*deg);
   const [west,south,east,north]=stop?stop.box:JapanAtlas.bounds;
   const lon0=(west+east)/2,lat0=(south+north)/2;
   const samples=points.map(([lon,lat])=>[lon,lat,...JapanAtlas.coarseHeights(lon,lat)]);
   let lat=lat0,lon=lon0,span,alt;
   // The national renderer uses the camera latitude for longitude distances.
   // Refit after recentering to account for that change in map scale.
   for(let pass=0;pass<2;pass++){
     const kx=gridProjection(lat);
     let left=Infinity,right=-Infinity,up=Infinity,down=-Infinity;
     for(const [lo,la,ground,base] of samples){
       const x=(lo-lon0)*kx,y=(la-lat0)*kmDegree,u=x*ca+y*sa,v=(x*sa-y*ca)*st;
       left=Math.min(left,u);right=Math.max(right,u);
       up=Math.min(up,v-Math.max(0,ground)*exaggeration*ct);
       down=Math.max(down,v-Math.min(0,base)*exaggeration*ct);
     }
     const scale=Math.min(Math.max(1,w-2*side)/Math.max(1,right-left),Math.max(1,h-top-bottom)/Math.max(1,down-up));
     span=clamp(Math.min(w,h)/scale,minSpan,maxSpan);
     const u=(left+right)/2,v=(up+down)/2-(top-bottom)*span/(2*Math.min(w,h));
     const far=Math.abs(st)<.18?-v*st:-v/st;
     lon=lon0+(u*ca-far*sa)/kx;lat=lat0+(u*sa+far*ca)/kmDegree;
     if(Math.abs(st)<.18)alt=-v*ct/exaggeration;
   }
   return alt===undefined?{lon,lat,span}:{lon,lat,span,alt};
 }
 function fitCurrentPlace(){
   camera=fittedCamera=fitNationalCamera(activeKey,yaw,pitch,Number(vertical.value),alternatives.checked&&!mappedOnly.checked);
 }
 function getCamera(){
   if(camera)return {...camera};
   if(!lastCamera)paint();
   return {...lastCamera};
 }
 function snapshot(){
   return {national,key:activeKey,view:view.value,frame:frameName(),yaw,pitch,autoFit:national&&!!camera&&camera===fittedCamera,cam:camera?{...camera}:null,
     scale:vertical.value,plane:mode.value,coast:coast.checked,coastCurtain:coastCurtain.checked,sea:sea.checked,exterior:exterior.checked,fault:fault.checked,istl:istl.checked,curtain:curtain.checked,hypotheses:alternatives.checked,mappedOnly:mappedOnly.checked,tour:tourStop};
 }
 function isKantoOpening(isJapan,v,cam){return !isJapan&&v==='auto'&&!cam;}
 // Keep the historical 10× interpretation of existing non-home links that omit z.
 function urlDefaultVertical(isJapan,v,cam){return isKantoOpening(isJapan,v,cam)?kantoHomeVertical:overviewVertical;}
 function locationURL(s){
   const url=new URL(location.href);
   for(const k of ['area','place','lon','lat','span','alt','view','z','yaw','pitch','frame','face','coast','coastCurtain','sea','outer','mtl','istl','curtain','variants','mappedOnly','tour'])url.searchParams.delete(k);
   if(s.national)url.searchParams.set('area','japan');
   if(s.national&&(s.key!=='all'||s.cam&&!s.autoFit))url.searchParams.set('place',s.key);
   if(s.cam&&!s.autoFit){
     url.searchParams.set('lon',s.cam.lon.toFixed(5));url.searchParams.set('lat',s.cam.lat.toFixed(5));url.searchParams.set('span',s.cam.span.toFixed(3));
     if(s.cam.alt)url.searchParams.set('alt',s.cam.alt.toFixed(5));
   }
   const sharedView=s.view==='auto'&&s.cam&&!s.autoFit?'free':s.view;
   if(sharedView!=='auto')url.searchParams.set('view',sharedView);
   if(sharedView==='free'){
     url.searchParams.set('yaw',s.yaw.toFixed(2));url.searchParams.set('pitch',s.pitch.toFixed(2));
     if(s.frame!=='wide')url.searchParams.set('frame',s.frame);
   }
   if(Number(s.scale)!==urlDefaultVertical(s.national,sharedView,s.cam))url.searchParams.set('z',s.scale);
   if(s.plane!=='both')url.searchParams.set('face',s.plane);
   if(!s.coast)url.searchParams.set('coast','0');
   if(s.coastCurtain===false)url.searchParams.set('coastCurtain','0');
   if(s.sea===false)url.searchParams.set('sea','0');
   if(!s.national&&s.exterior===false)url.searchParams.set('outer','0');
   const defaultFault=!isKantoOpening(s.national,sharedView,s.cam);
   if(s.fault!==defaultFault)url.searchParams.set('mtl',s.fault?'1':'0');
   if(s.istl===false)url.searchParams.set('istl','0');
   const defaultCurtain=!s.national;
   if(s.curtain!==defaultCurtain)url.searchParams.set('curtain',s.curtain?'1':'0');
   if(s.hypotheses)url.searchParams.set('variants','1');
   if(s.mappedOnly)url.searchParams.set('mappedOnly','1');
   if(s.tour&&s.tour!==s.key)url.searchParams.set('tour',s.tour);
   return url;
 }
 function storeEntry(push=false,state=snapshot()){
   if(push)navIndex++;
   const payload={atlasNavigation:1,openingVersion:6,index:navIndex,scene:state,memo:{...memo},returnPoint};
   const method=push?'pushState':'replaceState';
   try{history[method](payload,'',locationURL(state));}catch{history[method](payload,'');}
   backButton.disabled=navIndex===0;
 }
 function remember(s){memo[s.national?'japan':'kanto']=s;}
 function applyView(value){
   view.value=value;[yaw,pitch]=value==='auto'?recommendedAngles(national?activeKey:'kanto'):presets[value];
   focused=value==='wells';plainView=!national&&(value==='plain'||value==='auto');bosoView=value==='boso';
   if(focused)fault.checked=true;
   if(!national)camera=null;
   else if(activeKey==='all'||traceStops.some(stop=>stop.key===activeKey)){
     if(value==='auto'||camera===fittedCamera)fitCurrentPlace();
   }
 }
 function scaleUI(){
   const homeButton=root.querySelector('.kanto-home');
   if(atKantoHome())homeButton.setAttribute('aria-current','location');else homeButton.removeAttribute('aria-current');
   const label=Number(vertical.value)+'倍';
   root.querySelector('output').value=label;root.querySelector('.map-multiplier').textContent=vertical.value==='1'?'実寸比 1:1':'鉛直 '+label;
   vertical.setAttribute('aria-valuetext',vertical.value==='1'?'実寸比、1倍':label);
   scaleButtons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scale===vertical.value)));
 }
 function syncUI(){
   root.querySelector('.place-tools').hidden=!national;
   root.querySelector('.exterior-option').hidden=national;
   root.querySelector('.move-tools').hidden=!national||activeKey==='all';
   const steps=currentTour(),step=steps.findIndex(s=>s.key===tourStop);
   const stopName=root.querySelector('.trace-stop-name');
   const progress=step<0?'':step===0?steps[0].label+'（全'+(steps.length-1)+'区間）':step+' / '+(steps.length-1)+'　'+steps[step].label;
   if(stopName.textContent!==progress)stopName.textContent=progress;
   root.querySelector('.trace-steps').hidden=step<0;
   for(const button of root.querySelectorAll('[data-trace-step]')){
     const direction=Number(button.dataset.traceStep),next=step>=0&&steps[step+direction];
     if(!next&&step>=0&&document.activeElement===button)stopName.focus({preventScroll:true});
     button.disabled=!next;
     if(next)button.setAttribute('aria-label',(direction<0?'前の区間':'次の区間')+'　'+next.label);
     else button.removeAttribute('aria-label');
   }
   for(const button of root.querySelectorAll('[data-follow]')){
     if(activeKey===button.dataset.follow)button.setAttribute('aria-current','location');
     else button.removeAttribute('aria-current');
   }
   for(const b of root.querySelectorAll('[data-model]'))b.setAttribute('aria-pressed',String((b.dataset.model==='japan')===national));
   for(const opt of view.querySelectorAll('[value=wells],[value=plain],[value=boso]'))opt.disabled=national;
   const current=snapshot(),name=locationName(current);
   if(national){
     regionChoice.value=activeKey==='all'||/^(city|peak):/.test(activeKey)||traceStops.some(s=>s.key===activeKey)?activeKey:'custom';
     customOption.textContent=activeKey.startsWith('match:')?name:camera.lon.toFixed(2)+'°E / '+camera.lat.toFixed(2)+'°N';
     placeName.textContent=traceStops.some(s=>s.key===activeKey)?(activeKey.includes(':')?tours[activeKey.split(':')[0]].name+' ― '+name:name):activeKey==='all'?'日本列島の地震基盤':activeKey==='custom'?'全国の地震基盤':name+'周辺の地震基盤';
     intro.textContent=step>=0?(steps[0].line==='mtl'?'西から東へ':'北から南へ')+'、'+(steps.length-1)+'区間に分けて構造線をたどれます。':'見たい場所を拡大して、地表・海底とその下の地震基盤を見比べられます。';
   }else{
     placeName.textContent='関東平野の堆積層の底';intro.textContent=kantoIntro;
   }
   syncDragAction();
   const cam=camera??lastCamera;
   const withinKanto=cam&&cam.lon>=138.3&&cam.lon<=140.99&&cam.lat>=34.49&&cam.lat<=37.27&&cam.span<650;
   compareButton.hidden=national&&!withinKanto;
   compareButton.textContent=national?'同じ視点で関東の地質基盤を比較':'同じ視点で J-SHIS の基盤を比較';
   scaleUI();
 }
 function install(s){
   national=s.national;activeKey=s.key;
   tourStop=national?(traceStops.find(stop=>stop.key===activeKey||(activeKey==='custom'&&stop.key===s.tour))?.key??null):null;
   camera=s.cam?{...s.cam}:null;
   fittedCamera=null;
   activeData=national?(renderedGrid??{national:true}):kantoModel;
   yaw=s.yaw;pitch=s.pitch;view.value=s.view;
   focused=!national&&s.frame==='wells';bosoView=!national&&s.frame==='boso';plainView=!national&&s.frame==='plain';
   vertical.value=s.scale;mode.value=s.plane;coast.checked=s.coast;sea.checked=s.sea!==false;exterior.checked=s.exterior!==false;fault.checked=s.fault;istl.checked=s.istl!==false;curtain.checked=s.curtain??!s.national;alternatives.checked=!!s.hypotheses;inspectSequence++;inspect.hidden=true;
   coastCurtain.checked=s.coastCurtain!==false;mappedOnly.checked=!!s.mappedOnly;
   if(national&&(s.autoFit||!camera))fitCurrentPlace();
   lastCamera=null;pickPoint=null;syncUI();redraw();
 }
 let pendingAuto=false;
 async function go(target,kind='push'){
   const id=++requestSequence;pendingAuto=false;notice.hidden=true;
   if(target.national){
     if(!JapanAtlas.bounds){notice.textContent='全国データを読み込み中…';notice.hidden=false;}
     try{await JapanAtlas.load();}
     catch{if(id===requestSequence){notice.textContent='全国データを取得できませんでした。「全国の地震基盤図」で再試行できます。';notice.hidden=false;}return;}
     if(id!==requestSequence)return;
   }
   notice.hidden=true;
   if(kind==='push'){
     const prev=snapshot();remember(prev);storeEntry(false,prev);
     if(target.key==='all'&&prev.key!=='all')returnPoint=prev;
   }
   install(target);storeEntry(kind==='push');
 }
 function matchNational(){
   const s=snapshot();
   return {...s,national:true,key:'match:'+s.frame,autoFit:false,cam:getCamera(),frame:'wide',
     view:['auto','plain','boso','wells'].includes(s.view)?'free':s.view};
 }
 const initialKanto=snapshot();
 function switchDataset(wantNational){
   if(national===wantNational){requestSequence++;pendingAuto=false;notice.hidden=true;return;}
   const target=wantNational?(memo.japan??nationalOverview()):(memo.kanto??initialKanto);
   const homeTransition=isKantoOpening(target.national,target.view,target.cam)||(isKantoOpening(national,view.value,camera)&&!fault.checked);
   const next={...target,curtain:curtain.checked,coast:coast.checked,coastCurtain:coastCurtain.checked,fault:homeTransition?target.fault:fault.checked,istl:istl.checked,hypotheses:alternatives.checked,mappedOnly:mappedOnly.checked};
   if(next.curtain&&(next.fault||next.istl)){
     if(next.plane==='land')next.plane='both';
     if(Math.abs(next.pitch)>85){next.pitch=Math.sign(next.pitch)*58;next.view='free';}
   }
   go(next);
 }
 function nationalOverview(){
   const [yaw,pitch]=openingAngles.all;
   return {...snapshot(),national:true,key:'all',scale:String(overviewVertical),fault:isKantoOpening(national,view.value,camera)||fault.checked,autoFit:true,cam:null,view:'auto',frame:'wide',yaw,pitch};
 }
 function openOverview(){if(!national||activeKey!=='all')go(nationalOverview());}
 function destinationCenter(key){
   const name=key.slice(5);
   if(key.startsWith('peak:'))return summitsByName.get(name)?.slice(1,3);
   if(key.startsWith('city:'))return cityByName.get(name);
 }
 function choosePlace(key){
   if(key==='all'){openOverview();return;}
   const stop=traceStops.find(s=>s.key===key);if(stop){visitTrace(stop);return;}
   const center=destinationCenter(key);if(!center)return;
   const scene=snapshot();
   const [yaw,pitch]=scene.view==='auto'?recommendedAngles(key):[scene.yaw,scene.pitch];
   const targetView=['plain','boso','wells'].includes(scene.view)?'free':scene.view;
   go({...scene,national:true,key,autoFit:false,view:targetView,frame:'wide',yaw,pitch,
       cam:{lon:center[0],lat:center[1],span:145}});
 }
 function visitTrace(stop,resetScale=false){
   if(matchMedia('(max-width:800px)').matches&&canvas.getBoundingClientRect().bottom<0)root.querySelector('.map-panel').scrollIntoView({block:'start'});
   const [yaw,pitch]=recommendedAngles(stop.key);
   const sameView=activeKey===stop.key&&camera===fittedCamera&&view.value==='auto'&&(!resetScale||Number(vertical.value)===overviewVertical);
   go({...snapshot(),scale:resetScale?String(overviewVertical):vertical.value,national:true,key:stop.key,view:'auto',frame:'wide',yaw,pitch,autoFit:true,
       cam:null,fault:stop.line==='mtl'||fault.checked,istl:stop.line==='istl'||istl.checked,sea:true},sameView?'replace':'push');
 }
 function atKantoHome(){return isKantoOpening(national,view.value,camera)&&Number(vertical.value)===kantoHomeVertical&&!fault.checked;}
 root.querySelector('.kanto-home').addEventListener('click',()=>{
   const [yaw,pitch]=openingAngles.kanto;
   go({...snapshot(),scale:String(kantoHomeVertical),national:false,key:'kanto',view:'auto',frame:'plain',cam:null,autoFit:false,yaw,pitch,tour:null,fault:false},
      atKantoHome()?'replace':'push');
 });
 for(const b of root.querySelectorAll('[data-follow]'))b.addEventListener('click',()=>visitTrace(tours[b.dataset.follow].stops[0],true));
 for(const button of root.querySelectorAll('[data-trace-step]'))button.addEventListener('click',()=>{
   const steps=currentTour(),i=steps.findIndex(s=>s.key===tourStop),next=steps[i+Number(button.dataset.traceStep)];
   if(i>=0&&next)visitTrace(next);
 });
 locator.addEventListener('click',openOverview);
 root.querySelectorAll('[data-model]').forEach(b=>b.addEventListener('click',()=>switchDataset(b.dataset.model==='japan')));
 compareButton.addEventListener('click',()=>{
   if(!national)return go(matchNational());
   go({...snapshot(),national:false,key:'kanto',view:view.value==='auto'?'free':view.value,frame:'wide',autoFit:false,cam:getCamera()});
 });
 regionChoice.addEventListener('change',()=>choosePlace(regionChoice.value));
 backButton.addEventListener('click',()=>{if(navIndex>0)history.back();});
 root.querySelector('.scope-control').addEventListener('click',()=>{
   if(national){if(returnPoint)go(returnPoint);return;}
   changePreset(plainView||bosoView||focused||camera?'south':'auto');
 });
 function changePreset(v){
   if(national&&v==='auto'&&activeKey==='custom'&&tourStop){visitTrace(traceStops.find(stop=>stop.key===tourStop),true);return;}
   if(!national){
     const prev=snapshot();prev.view=history.state?.scene?.view??prev.view;storeEntry(false,prev);
   }
   if(v==='auto'){vertical.value=String(national?overviewVertical:kantoHomeVertical);if(!national)fault.checked=false;}
   applyView(v);lastCamera=null;scaleUI();storeEntry(!national);redraw();
 }
 view.addEventListener('change',()=>changePreset(view.value));
 function adjustSettings(){
   if(national&&camera&&camera===fittedCamera)fitCurrentPlace();
   scaleUI();redraw();storeEntry();
 }
 function keepHorizontalFrame(){
   if(camera&&camera!==fittedCamera)return;
   camera=getCamera();fittedCamera=null;
 }
 for(const b of scaleButtons)b.addEventListener('click',()=>{
   if(vertical.value===b.dataset.scale)return;
   keepHorizontalFrame();vertical.value=b.dataset.scale;adjustSettings();
 });
 vertical.addEventListener('input',()=>{keepHorizontalFrame();interacting();scaleUI();redraw();});
 vertical.addEventListener('change',adjustSettings);
 exterior.addEventListener('change',()=>{inspectSequence++;inspect.hidden=true;adjustSettings();});
 sea.addEventListener('change',()=>{inspect.hidden=true;adjustSettings();});
 coast.addEventListener('change',adjustSettings);fault.addEventListener('change',adjustSettings);istl.addEventListener('change',adjustSettings);
 coastCurtain.addEventListener('change',adjustSettings);
 mappedOnly.addEventListener('change',adjustSettings);
 curtain.addEventListener('change',()=>{
   if(curtain.checked){
     if(mode.value==='land')mode.value='both';
     if(pitch>85){
       const c=getCamera();camera=c;yaw=wrappedYaw(yaw);pitch=58;view.value='free';
     }
   }
   adjustSettings();
 });
 alternatives.addEventListener('change',adjustSettings);
 root.querySelectorAll('[name=plane]').forEach(r=>r.addEventListener('change',adjustSettings));
 // Inverse orthographic projection. During orbit the anchor lies on a
 // camera-facing plane, which also works at an exactly edge-on view.
 function screenOffset(px,py,span,relativeAltitude,onViewPlane){
   const [w,h]=dimensions(),sc=Math.min(w,h)/span;
   const u=(px-w/2)/sc,v=(py-h/2)/sc;
   const st=Math.sin(pitch*deg),ct=Math.cos(pitch*deg),sa=Math.sin(yaw*deg),ca=Math.cos(yaw*deg);
   const far=onViewPlane?-v*st:(-v-relativeAltitude*ct)/st;
   return {east:u*ca-far*sa,north:u*sa+far*ca,alt:onViewPlane?-v*ct:relativeAltitude};
 }
 function groundPoint(px,py){
   const cam=getCamera(),baseAlt=(cam.alt??0)*Number(vertical.value);
   const sample=pickPoint?.(px,py),nearHorizon=Math.abs(Math.sin(pitch*deg))<.18;
   if(nearHorizon&&sample?.hit)return sample;
   const diff=(sample?.altitude??baseAlt)-baseAlt;
   const offset=screenOffset(px,py,cam.span,diff,nearHorizon);
   return {lon:cam.lon+offset.east/(national?gridProjection(cam.lat):kantoKx),
           lat:cam.lat+offset.north/kmDegree,altitude:baseAlt+offset.alt};
 }
 function positionAnchor(anchor,px,py,span,orbit=false){
   span=clamp(span,minSpan,maxSpan);
   const ex=Number(vertical.value),baseAlt=(getCamera().alt??0)*ex;
   const viewPlane=orbit||Math.abs(Math.sin(pitch*deg))<.18;
   const offset=screenOffset(px,py,span,anchor.altitude-baseAlt,viewPlane);
   const latitude=clamp(anchor.lat-offset.north/kmDegree,orbit?10:22,orbit?60:48);
   const kx=national?gridProjection(latitude):kantoKx;
   if(view.value==='auto')view.value='free';
   camera={lon:clamp(anchor.lon-offset.east/kx,orbit?100:120,orbit?170:150),lat:latitude,span};
   const height=(anchor.altitude-offset.alt)/ex;
   if(Math.abs(height)>1e-8)camera.alt=height;
   if(national&&activeKey!=='custom'&&(!orbit||activeKey==='all')){activeKey='custom';syncUI();}
   interacting();redraw();
   if(!orbit&&!national&&(span>wideSpan()*1.38||camera.lon<138.15||camera.lon>141.2||camera.lat<34.35||camera.lat>37.4))extendNational();
 }
 function orbitAt(anchor,px,py,span,newYaw,newPitch){
   yaw=wrappedYaw(newYaw);pitch=clamp(newPitch,minPitch,maxPitch);
   view.value='free';
   positionAnchor(anchor,px,py,span,true);
 }
 function centerOrbit(dir){
   const [w,h]=dimensions(),anchor=groundPoint(w/2,h/2),span=getCamera().span;
   beginGesture();
   if(dir==='top'){
     orbitAt(anchor,w/2,h/2,span,0,90);view.value='top';
   }else{
     orbitAt(anchor,w/2,h/2,span,yaw+(dir==='left'?-15:dir==='right'?15:0),pitch+(dir==='up'?8:dir==='down'?-8:0));
   }
   finishGesture();
 }
 root.querySelectorAll('[data-orbit]').forEach(b=>b.addEventListener('click',()=>centerOrbit(b.dataset.orbit)));
 root.querySelector('.top-view').addEventListener('click',()=>centerOrbit('top'));
 async function extendNational(){
   if(pendingAuto)return;
   pendingAuto=true;const id=++requestSequence;
   if(!JapanAtlas.bounds){notice.textContent='広域の地震基盤を読み込み中…';notice.hidden=false;}
   try{
     await JapanAtlas.load();
     if(id!==requestSequence||national||!camera)return;
     if(camera.span<=wideSpan()*1.38 && camera.lon>=138.15&&camera.lon<=141.2&&camera.lat>=34.35&&camera.lat<=37.4){notice.hidden=true;return;}
     const local=gestureOrigin?.national===false?gestureOrigin:(memo.kanto??initialKanto);
     remember(local);storeEntry(false,local);
     const next={...snapshot(),national:true,key:'custom',autoFit:false,view:'free',frame:'wide',cam:{...camera}};
     install(next);storeEntry(true);gestureOrigin=null;
   }catch{if(id===requestSequence){notice.textContent='全国データを取得できませんでした。全国ボタンで再試行できます。';notice.hidden=false;return;}}
   finally{if(id===requestSequence)pendingAuto=false;}
   if(id===requestSequence)notice.hidden=true;
 }
 let gestureOrigin=null,wheelEnd;
 function beginGesture(){
   inspectSequence++;inspect.hidden=true;
   if(!gestureOrigin){gestureOrigin=snapshot();storeEntry(false,gestureOrigin);}
 }
 function finishGesture(){
   if(!gestureOrigin)return;
   const before=gestureOrigin;gestureOrigin=null;
   const after=snapshot();
   if(before.national===after.national&&JSON.stringify(before)!==JSON.stringify(after)){
     if(before.key==='all'&&after.key==='custom')returnPoint=after;
     storeEntry(true,after);
   }
   syncUI();redraw();
 }
 function zoomAt(px,py,factor){
   const start=getCamera(),anchor=groundPoint(px,py);
   positionAnchor(anchor,px,py,start.span*factor);
 }
 canvas.addEventListener('wheel',e=>{
   e.preventDefault();beginGesture();
   const r=canvas.getBoundingClientRect(),units=e.deltaMode===1?16:e.deltaMode===2?r.height:1;
   const step=clamp(e.deltaY*units*(e.ctrlKey?.012:.0025),-1,1);
   zoomAt(e.clientX-r.left,e.clientY-r.top,Math.exp(step));
   clearTimeout(wheelEnd);wheelEnd=setTimeout(finishGesture,220);
 },{passive:false});
 for(const b of root.querySelectorAll('[data-zoom]'))b.addEventListener('click',()=>{
   const [w,h]=dimensions();beginGesture();zoomAt(w/2,h/2,b.dataset.zoom==='in'?1/1.6:1.6);finishGesture();
 });
 for(const b of root.querySelectorAll('[data-pan]'))b.addEventListener('click',()=>{
   const [w,h]=dimensions(),delta={w:[-1,0],e:[1,0],n:[0,1],s:[0,-1]}[b.dataset.pan];
   beginGesture();const c=getCamera();
   camera={...c,lon:clamp(c.lon+delta[0]*.25*c.span/gridProjection(c.lat),120,150),lat:clamp(c.lat+delta[1]*.25*c.span/kmDegree,22,48)};
   activeKey='custom';finishGesture();
 });
 const pointers=new Map();
 let gesture=null;
 function localPoint(e){const box=canvas.getBoundingClientRect();return {x:e.clientX-box.left,y:e.clientY-box.top};}
 function twoFingers(){
   const [a,b]=pointers.values();
   return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,length:Math.max(2,Math.hypot(a.x-b.x,a.y-b.y))};
 }
 function resetPointerGesture(alternate=false,continued=false){
   pivotMark.hidden=true;
   if(pointers.size>=2){
     const m=twoFingers();
     gesture={type:'pinch',x:m.x,y:m.y,length:m.length,anchor:groundPoint(m.x,m.y),span:getCamera().span,moved:true};
   }else{
     const pt=pointers.values().next().value;
     const orbit=(dragActionByMap[activeMapKey()]==='orbit')!==alternate;
     gesture={type:orbit?'rotate':'pan',x:pt.x,y:pt.y,anchor:groundPoint(pt.x,pt.y),
              span:getCamera().span,yaw,pitch,moved:continued,allowTap:!continued&&!alternate};
   }
 }
 canvas.addEventListener('pointerdown',e=>{
   if(e.button!==0&&e.button!==2)return;
   clearTimeout(wheelEnd);beginGesture();pointers.set(e.pointerId,localPoint(e));canvas.setPointerCapture(e.pointerId);
   if(pointers.size<=2)resetPointerGesture(e.shiftKey||e.ctrlKey||e.metaKey||e.button===2);
 });
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('pointermove',e=>{
   if(!pointers.has(e.pointerId)||!gesture)return;
   const p=localPoint(e);pointers.set(e.pointerId,p);
   if(pointers.size>=2){
     const m=twoFingers();positionAnchor(gesture.anchor,m.x,m.y,gesture.span*gesture.length/m.length);return;
   }
   const dx=p.x-gesture.x,dy=p.y-gesture.y;
   if(!gesture.moved&&Math.abs(dx)+Math.abs(dy)<3)return;
   gesture.moved=true;
   if(gesture.type==='rotate'){
     const [w,h]=dimensions();
     const speed=clamp(360/Math.min(w,h),.42,1.1);
     orbitAt(gesture.anchor,gesture.x,gesture.y,gesture.span,gesture.yaw-dx*speed,gesture.pitch+dy*speed*.68);
     pivotMark.style.left=gesture.x+'px';pivotMark.style.top=gesture.y+'px';pivotMark.hidden=false;
   }else positionAnchor(gesture.anchor,p.x,p.y,gesture.span);
 });
 function release(e){
   if(!pointers.delete(e.pointerId))return;
   if(pointers.size){resetPointerGesture(false,true);return;}
   pivotMark.hidden=true;
   const tap=gesture?.allowTap&&!gesture.moved&&e.type==='pointerup';
   gesture=null;finishGesture();
   if(tap&&pickPoint){
     const p=localPoint(e),sample=pickPoint(p.x,p.y);
     if(!sample||(!sample.hit&&!sample.emptyBasement)){inspect.hidden=true;return;}
     const height=v=>v==null?'データなし':(v<0?'海面下 ':'標高 ')+Math.abs(Math.round(v)).toLocaleString('ja-JP')+' m';
     if(sample.join){
       inspectSequence++;inspect.hidden=false;
       inspect.textContent='モデルの継ぎ目　地質基盤 '+height(sample.join.primary)+' ／ 地震基盤 '+height(sample.join.seismic);
       return;
     }
     const base=sample.base==null?null:-sample.base*10;
     const geological=!national;
     const localBase=sample.local===null?'復元範囲外':height(-sample.local*10);
     const surfaceName=sample.marine?(sample.surface>0?'地表・海底 ':'海底 '):'地表 ';
     const localReading=surfaceName+height(sample.surface)+' ／ 地質基盤 '+localBase;
     const backdrop=sample.behind==='join'?'〔奥の灰色面はモデルの継ぎ目〕':sample.behind==='seismic'?'〔奥の斜線面はJ-SHISの基盤〕':'';
     inspect.textContent=geological?localReading+backdrop:'表示面の概算　'+surfaceName+height(sample.surface)+' ／ 地震基盤 '+height(base);
     inspect.hidden=false;
     const seq=++inspectSequence;
     JapanAtlas.cellAt(sample.lon,sample.lat).then(cell=>{
       if(seq!==inspectSequence||inspect.hidden)return;
       if(geological)inspect.textContent=localReading+' ／ 地震基盤（J-SHIS） '+(cell?height(cell.basement):'データなし')+(sample.usingExterior?'〔補完面〕':'')+backdrop;
       else if(cell)inspect.textContent='約1 kmメッシュ（1 m丸め）　'+(cell.marine?'海底 ':'地表 ')+height(cell.surface)+' ／ 地震基盤 '+height(cell.basement);
     }).catch(()=>{ /* Keep the local reading if the comparison is unavailable. */ });
   }
 }
 canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);
 canvas.addEventListener('lostpointercapture',release);
 canvas.addEventListener('dblclick',e=>{
   const p=localPoint(e);beginGesture();zoomAt(p.x,p.y,.5);finishGesture();
 });
 function urlScene(){
   const q=new URLSearchParams(location.search),isJapan=q.get('area')==='japan';
   const validView=q.get('view'),hasRegion=q.has('lon')&&q.has('lat')&&q.has('span');
   const place=q.get('place')??'custom',stop=isJapan&&traceStops.find(s=>s.key===place);
   const city=isJapan&&destinationCenter(place);
   const key=stop?stop.key:isJapan?(city?place:hasRegion?(place==='all'||place.startsWith('match:')?place:'custom'):'all'):'kanto';
   let v=(validView==='auto'||validView==='free'||Object.hasOwn(presets,validView))?validView:(hasRegion?'south':'auto');
   if(isJapan&&['boso','wells','plain'].includes(v))v='south';
   const angles=v==='auto'?recommendedAngles(key):(presets[v]??[0,58]);
   const num=(k,d,min,max)=>q.has(k)&&Number.isFinite(Number(q.get(k)))?clamp(Number(q.get(k)),min,max):d;
   let cam=hasRegion?{lon:num('lon',139.9,100,170),lat:num('lat',35.8,10,60),span:num('span',300,minSpan,maxSpan)}:null;
   if(cam&&q.has('alt'))cam.alt=num('alt',0,-10000,10000);
   if(city&&!cam)cam={lon:city[0],lat:city[1],span:145};
   const f=v==='auto'&&!isJapan?'plain':v==='free'?q.get('frame'):v;
   return {...initialKanto,national:isJapan,key,cam,autoFit:isJapan&&!cam,view:v,frame:['boso','plain','wells'].includes(f)?f:'wide',
     coastCurtain:q.get('coastCurtain')!=='0',mappedOnly:q.get('mappedOnly')==='1',
     yaw:num('yaw',angles[0],-36000,36000),pitch:num('pitch',angles[1],minPitch,maxPitch),scale:String(num('z',urlDefaultVertical(isJapan,v,cam),1,30)),
     plane:['both','bottom','land'].includes(q.get('face'))?q.get('face'):'both',coast:q.get('coast')!=='0',sea:q.get('sea')!=='0',exterior:q.get('outer')!=='0',fault:q.has('mtl')?q.get('mtl')!=='0':!isKantoOpening(isJapan,v,cam),istl:q.get('istl')!=='0',curtain:q.has('curtain')?q.get('curtain')==='1':!isJapan,hypotheses:q.get('variants')==='1',tour:q.get('tour')};
 }
 function restoreEntry(entry,opening=false){
   clearTimeout(wheelEnd);gestureOrigin=null;pointers.clear();gesture=null;pivotMark.hidden=true;
   if(entry?.atlasNavigation===1){
     navIndex=entry.index;Object.assign(memo,entry.memo);returnPoint=entry.returnPoint;
     const scene={...entry.scene};
     if((entry.openingVersion??0)<6){
       const oldHome=s=>s&&isKantoOpening(s.national,s.view,s.cam)&&Number(s.scale)===overviewVertical;
       if(oldHome(memo.kanto))memo.kanto={...memo.kanto,scale:String(kantoHomeVertical)};
       if(oldHome(returnPoint))returnPoint={...returnPoint,scale:String(kantoHomeVertical)};
       if(oldHome(scene)&&!new URLSearchParams(location.search).has('z'))scene.scale=String(kantoHomeVertical);
     }
     if(opening&&!entry.openingVersion){
       const query=new URLSearchParams(location.search);
       if(!query.has('z')&&Number(scene.scale)===12)scene.scale=String(overviewVertical);
       if(!scene.national&&!query.has('curtain'))scene.curtain=true;
     }
     if(opening){
       const q=new URLSearchParams(location.search);
       const home=!q.has('area')&&!q.has('place');
       const legacy=(entry.openingVersion??0)<3&&entry.index===0;
       if((home||legacy)&&!['lon','lat','span','alt','view','frame','yaw','pitch'].some(key=>q.has(key))){
         const fresh=urlScene();
         Object.assign(scene,{national:fresh.national,key:fresh.key,tour:fresh.tour,view:fresh.view,frame:fresh.frame,yaw:fresh.yaw,pitch:fresh.pitch,cam:fresh.cam,autoFit:fresh.autoFit});
         if(home){scene.fault=fresh.fault;scene.scale=fresh.scale;}
       }
     }
     if(!opening&&(entry.openingVersion??0)<5&&isKantoOpening(scene.national,scene.view,scene.cam)&&!new URLSearchParams(location.search).has('mtl'))scene.fault=false;
     return go(scene,'restore');
   }
   navIndex=0;return go(urlScene(),'restore');
 }
 window.addEventListener('popstate',e=>restoreEntry(e.state));
 document.querySelector('.about-link').addEventListener('click',e=>{e.preventDefault();const d=root.querySelector('#sources');d.open=true;d.scrollIntoView();});
 document.querySelector('.brand').addEventListener('click',e=>{e.preventDefault();root.querySelector('#map').scrollIntoView();});
 new ResizeObserver(()=>{
   if(national&&camera&&camera===fittedCamera){fitCurrentPlace();storeEntry();}
   redraw();
 }).observe(canvas);
 palette();restoreEntry(history.state,true);
})();
