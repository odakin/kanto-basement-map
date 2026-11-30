
(()=>{
 const root=document.getElementById('kanto-buried-map');
 const data=kantoModel;
 const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d');
 const view=root.querySelector('.km-view'), vertical=root.querySelector('.km-vertical'), coast=root.querySelector('.km-coast');
 const fault=root.querySelector('.km-mtl'), faultKey=root.querySelector('.tect-key');
 const mode=root.querySelector('.km-mode'), faultLegend=root.querySelector('.fault-legend'), wellLegend=root.querySelector('.well-legend');
 const {w,h,sw,ne,depth}=data;
 const dx=(ne[0]-sw[0])/(w-1),dy=(ne[1]-sw[1])/(h-1), deg=Math.PI/180;
 const presets={south:[24,52],east:[78,38],west:[-96,40],north:[168,40],top:[0,90],wells:[4,78]};
 let yaw=24,pitch=52,scheduled=false,drag=null;
 const clamp=(a,b,c)=>Math.min(c,Math.max(b,a));
 const mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
 const cssColor=a=>'rgb('+a.map(Math.round).join(',')+')';
 const probe=document.createElement('i');root.appendChild(probe);
 const testContext=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
 function readColor(token){
   probe.style.color='var('+token+')';testContext.fillStyle=getComputedStyle(probe).color;
   testContext.fillRect(0,0,1,1);
   return Array.from(testContext.getImageData(0,0,1,1).data).slice(0,3);
 }
 const zone=new Int16Array(depth),xpos=new Float32Array(w*h),ypos=new Float32Array(w*h);
 const valid=[],faces=[];
 function zAt(x,y){return zone[clamp(y,0,h-1)*w+clamp(x,0,w-1)];}
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const k=j*w+i;xpos[k]=sw[0]+i*dx;ypos[k]=sw[1]+j*dy;
  if(zone[k]>=0)valid.push(k);
  if(i+1<w&&j+1<h){
   const a=k,b=k+1,c=k+w,d=c+1;
   if(zone[a]>=0&&zone[b]>=0&&zone[c]>=0)faces.push(a,b,c);
   if(zone[b]>=0&&zone[d]>=0&&zone[c]>=0)faces.push(b,d,c);
  }
 }
 // Map samples and well symbols share the same two triangles as the terrain.
 function sampleGrid(x,y,grid,missing){
   const u=(x-sw[0])/dx, v=(y-sw[1])/dy;
   const i=Math.floor(u), j=Math.floor(v);
   if(i<0||j<0||i>=w-1||j>=h-1)return null;
   const a=j*w+i, tx=u-i, ty=v-j;
   const corners=tx+ty<=1 ? [a,a+1,a+w] : [a+w+1,a+w,a+1];
   const weights=tx+ty<=1 ? [1-tx-ty,tx,ty] : [tx+ty-1,1-tx,1-ty];
   if(corners.some(k=>grid[k]===missing))return null;
   return corners.reduce((sum,k,n)=>sum+grid[k]*weights[n],0);
 }
 const elevation=Int16Array.from(kantoElevation);
 const groundZ=(x,y)=>(sampleGrid(x,y,elevation,-32768)??0)/1000;
 const wells=data.wells.map(([name,x,y])=>({name,x,y,km:sampleGrid(x,y,zone,-1)*.01,ground:groundZ(x,y)}));
 const groundFaces=[],landVertices=[];
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const a=j*w+i,b=a+1,c=a+w,d=c+1;
   if(elevation[a]!==-32768)landVertices.push(a);
   if(i+1>=w||j+1>=h)continue;
   if([a,b,c].every(k=>elevation[k]!==-32768))groundFaces.push(a,b,c);
   if([b,d,c].every(k=>elevation[k]!==-32768))groundFaces.push(b,d,c);
 }
 const earth=Float32Array.from(elevation,v=>v===-32768?NaN:-v/10);
 // Bin the trace by grid cell. The terrain shader samples it in map kilometres
 // before depth testing, so even at a shallow view the trace stays on the rock.
 const faultCells=new Map();
 for(const line of data.fault){
   let along=0;
   for(let i=1;i<line.length;i++){
     const [ax,ay]=line[i-1], [bx,by]=line[i];
     const vx=bx-ax,vy=by-ay,len=Math.hypot(vx,vy);
     if(!len)continue;
     const segment={ax,ay,vx,vy,len,along};
     along+=len;
     const margin=2.5;
     const ix0=Math.max(0,Math.floor((Math.min(ax,bx)-margin-sw[0])/dx));
     const ix1=Math.min(w-2,Math.floor((Math.max(ax,bx)+margin-sw[0])/dx));
     const iy0=Math.max(0,Math.floor((Math.min(ay,by)-margin-sw[1])/dy));
     const iy1=Math.min(h-2,Math.floor((Math.max(ay,by)+margin-sw[1])/dy));
     for(let j=iy0;j<=iy1;j++)for(let k=ix0;k<=ix1;k++){
       const cell=j*w+k;
       if(!faultCells.has(cell))faultCells.set(cell,[]);
       faultCells.get(cell).push(segment);
     }
   }
 }
 function faultMark(segments,x,y,scale){
   let best=Infinity, along=0;
   for(const edge of segments){
     const t=clamp(((x-edge.ax)*edge.vx+(y-edge.ay)*edge.vy)/(edge.len*edge.len),0,1);
     const sx=x-edge.ax-t*edge.vx,sy=y-edge.ay-t*edge.vy,d2=sx*sx+sy*sy;
     if(d2<best){best=d2;along=edge.along+t*edge.len;}
   }
   const distance=Math.sqrt(best)*scale;
   if(distance>2.25)return null;
   const ink=distance<1.48 && (along*scale)%12<8.2;
   return ink ? [182,54,44] : [251,226,199];
 }
 const screenX=new Float32Array(w*h),screenY=new Float32Array(w*h),screenZ=new Float32Array(w*h),light=new Float32Array(w*h);
 let colors,fg,bg,muted,coastInk,table;
 let focused=false;
 function palette(){
   bg=readColor('--background');fg=readColor('--foreground');muted=readColor('--muted-foreground');
   const yellow=readColor('--yellow'),green=readColor('--green'),blue=readColor('--blue');
   colors=[mix(yellow,[245,235,199],.74),mix(green,[148,196,163],.83),mix(blue,[74,163,166],.90),mix(blue,[46,111,151],.88),mix(blue,[44,62,105],.91)];
   coastInk=mix(blue,[36,104,148],.65);
   table=Array.from({length:401},(_,k)=>mix(colors[Math.min(3,Math.floor(k/100))],colors[Math.min(4,Math.floor(k/100)+1)],k===400?1:k%100/100));
   root.querySelector('.km-ramp').style.background='linear-gradient(to right,'+colors.map(cssColor).join(',')+')';
 }
 function frame(){
  scheduled=false;
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(!width||!height)return;
  const dpr=Math.min(window.devicePixelRatio||1,1.65);
  const W=Math.round(width*dpr),H=Math.round(height*dpr);
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
  ctx.setTransform(1,0,0,1,0,0);
  const yawR=yaw*deg,pitchR=pitch*deg,ca=Math.cos(yawR),sa=Math.sin(yawR),ct=Math.cos(pitchR),st=Math.sin(pitchR);
  const ex=Number(vertical.value);
  const groundVisible=mode.value!=='bottom',basementVisible=mode.value!=='land',both=groundVisible&&basementVisible;
  root.querySelector('.surface-label').hidden=!groundVisible;
  root.querySelector('.map-head h2').textContent=both?'現在の地表と堆積層の底':groundVisible?'現在の地表':'堆積層の底';
  root.querySelector('.map-head>span').hidden=!basementVisible;
  root.querySelector('.depth-legend').hidden=!basementVisible;
  faultLegend.textContent=groundVisible?'中央構造線の推定地表位置':'中央構造線（地表推定線を底面に投影）';
  wellLegend.textContent=groundVisible?'坑井の地表位置':'坑井直下の基盤面';
  function project(x,y,alt){
   const far=-x*sa+y*ca;
   return [x*ca+y*sa,-far*st-alt*ct,-far*ct+alt*st];
  }
  let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
  function extent(x,y){xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);}
  for(const k of valid){const v=project(xpos[k],ypos[k],-zone[k]*.01*ex);extent(v[0],v[1]);}
  for(const k of landVertices){const v=project(xpos[k],ypos[k],elevation[k]*.001*ex);extent(v[0],v[1]);}
  if(coast.checked)for(const line of data.coast)for(const [x,y] of line){const a=project(x,y,0);extent(a[0],a[1]);}
  for(const [,x,y] of data.places){const a=project(x,y,0);extent(a[0],a[1]);}
  const pad=width<450?18:30,topPad=29,bottomPad=31;
  let scale=Math.min((width-2*pad)/(xmax-xmin),(height-topPad-bottomPad)/(ymax-ymin));
  let ox=(width-scale*(xmax+xmin))/2,oy=(height+topPad-bottomPad-scale*(ymin+ymax))/2;
  if(focused){
   const center=project((data.wells[0][1]+data.wells[1][1])/2,(data.wells[0][2]+data.wells[1][2])/2,(basementVisible?-ex*(wells[0].km+wells[1].km)/2:0)*(both ? .5 : 1));
   scale=Math.min(width/74,height/(45+ex*1.7));
   ox=width/2-scale*center[0];oy=height/2-scale*center[1];
  }
  const img=ctx.createImageData(W,H),pixels=img.data;
  const baseZ=new Float32Array(W*H).fill(-Infinity);
  const landZ=new Float32Array(W*H).fill(-Infinity);
  function drawMesh(isLand,values,nodes,triangles,zbuffer,output){
   for(const k of nodes){
    const pt=project(xpos[k],ypos[k],-values[k]*.01*ex);
    screenX[k]=(ox+pt[0]*scale)*dpr;screenY[k]=(oy+pt[1]*scale)*dpr;screenZ[k]=pt[2];
    const i=k%w,j=Math.floor(k/w),c=values[k];
    const neighbor=(di,dj)=>{
      const val=values[clamp(j+dj,0,h-1)*w+clamp(i+di,0,w-1)];
      return (!Number.isFinite(val)||(!isLand&&val<0))?c:val;
    };
    const gx=(neighbor(1,0)-neighbor(-1,0))*.01*ex/(2*dx);
    const gy=(neighbor(0,1)-neighbor(0,-1))*.01*ex/(2*dy);
    light[k]=(isLand?.68:.82)+(isLand?.44:.24)*(-gx*.45+gy*.4+.80)/Math.hypot(gx,gy,1);
   }
   for(let f=0;f<triangles.length;f+=3){
   const a=triangles[f],b=triangles[f+1],c=triangles[f+2];
   const ax=screenX[a],ay=screenY[a],ux=screenX[b]-ax,uy=screenY[b]-ay,vx=screenX[c]-ax,vy=screenY[c]-ay;
   const den=ux*vy-uy*vx;if(Math.abs(den)<.01)continue;
   const x0=clamp(Math.floor(Math.min(ax,ax+ux,ax+vx)),0,W-1),x1=clamp(Math.ceil(Math.max(ax,ax+ux,ax+vx)),0,W-1);
   const y0=clamp(Math.floor(Math.min(ay,ay+uy,ay+vy)),0,H-1),y1=clamp(Math.ceil(Math.max(ay,ay+uy,ay+vy)),0,H-1);
   const kd1=values[b]-values[a],kd2=values[c]-values[a],dz1=screenZ[b]-screenZ[a],dz2=screenZ[c]-screenZ[a],l1=light[b]-light[a],l2=light[c]-light[a];
   const gradient=Math.min(4, Math.hypot((kd1*vy-kd2*uy)/den,(kd2*ux-kd1*vx)/den)*dpr);
   const cell=b===a+1?a:a-1;
   const nearby=fault.checked&&(isLand||!groundVisible)?faultCells.get(cell):null;
   for(let py=y0;py<=y1;py++)for(let px=x0;px<=x1;px++){
    const rx=px+.5-ax,ry=py+.5-ay,pu=(rx*vy-ry*vx)/den,pv=(ux*ry-uy*rx)/den;
    if(pu<-.00001||pv<-.00001||pu+pv>1.00001)continue;
    const pos=py*W+px,z=screenZ[a]+pu*dz1+pv*dz2;if(z<=zbuffer[pos])continue;
    zbuffer[pos]=z;
    const dep=values[a]+pu*kd1+pv*kd2,rem=Math.abs(dep-50*Math.round(dep/50));
    let lit=light[a]+pu*l1+pv*l2;
    const mapX=xpos[a]+pu*(xpos[b]-xpos[a])+pv*(xpos[c]-xpos[a]);
    const mapY=ypos[a]+pu*(ypos[b]-ypos[a])+pv*(ypos[c]-ypos[a]);
    const idx=4*pos;
    let rgb,opacity=1;
    if(isLand){
     const elev=-dep*10;
     rgb=elev<100?[218,192,138]:elev<350?[191,179,128]:[157,159,113];
     const dist=Math.min(Math.abs(mapX-10*Math.round(mapX/10)),Math.abs(mapY-10*Math.round(mapY/10)));
     const grid=Math.max(0,1-dist*scale/0.85);
     lit*=1-.29*grid;
     opacity=both ? .34+.23*grid : 1;
    }else{
     if(dep>4&&gradient>.045)lit*=1-.26*clamp(1-rem/(gradient*.68+.01),0,1);
     rgb=table[clamp(Math.round(dep),0,400)];
    }
    const ink=nearby?faultMark(nearby,mapX,mapY,scale):null;
    for(let i=0;i<3;i++)output[idx+i]=ink?ink[i]:rgb[i]*lit;
    output[idx+3]=ink?255:Math.round(255*opacity);
   }
   }
  }
  if(basementVisible)drawMesh(false,zone,valid,faces,baseZ,pixels);
  if(groundVisible){
   const landPixels=both?new Uint8ClampedArray(pixels.length):pixels;
   drawMesh(true,earth,landVertices,groundFaces,landZ,landPixels);
   if(both)for(let pos=0;pos<baseZ.length;pos++){
    const i=4*pos,alpha=landPixels[i+3]/255;
    if(!alpha||landZ[pos]<baseZ[pos])continue;
    if(pixels[i+3]===0){for(let k=0;k<4;k++)pixels[i+k]=landPixels[i+k];}
    else for(let k=0;k<3;k++)pixels[i+k]=landPixels[i+k]*alpha+pixels[i+k]*(1-alpha);
   }
  }
  ctx.putImageData(img,0,0);ctx.setTransform(dpr,0,0,dpr,0,0);
  const P=(x,y,z)=>{const a=project(x,y,z);return [ox+a[0]*scale,oy+a[1]*scale];};
  function path(points){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.stroke();}
  if(coast.checked){
   for(const line of data.coast){
    const pts=line.map(([x,y])=>P(x,y,0));
    ctx.strokeStyle=cssColor(bg);ctx.globalAlpha=.8;ctx.lineWidth=2.6;path(pts);
    ctx.strokeStyle=cssColor(coastInk);ctx.globalAlpha=1;ctx.lineWidth=1.25;path(pts);
   }
  }
  const fs=width<450?11:13;
  const wellBoxes=[];
  faultKey.hidden=!fault.checked;
  if(fault.checked){
   ctx.font='600 '+fs+'px system-ui,sans-serif';ctx.lineJoin='round';
   const positions=wells.map(well=>P(well.x,well.y,(groundVisible?well.ground:-well.km)*ex));
   wells.forEach(({name,x:mapX,y:mapY,km,ground},i)=>{
    if(km===null)return;
    const [x,y]=positions[i],other=positions[1-i];
    const ix=Math.floor(x*dpr),iy=Math.floor(y*dpr);
    if(ix<0||iy<0||ix>=W||iy>=H)return;
    const cameraDepth=project(mapX,mapY,(groundVisible?ground:-km)*ex)[2];
    if(cameraDepth<(groundVisible?landZ:baseZ)[iy*W+ix]-1.5/scale)return;
    if(both){
     const foot=P(mapX,mapY,-km*ex);ctx.setLineDash([2,3]);ctx.strokeStyle='#985a49';ctx.lineWidth=.85;path([[x,y],foot]);ctx.setLineDash([]);
     ctx.beginPath();ctx.arc(...foot,2,0,Math.PI*2);ctx.fillStyle='#985a49';ctx.fill();
    }
    const side=x<other[0]?-1:1,tw=ctx.measureText(name).width;
    const tx=side<0?x-9-tw:x+9,ty=y-10+(side>0&&Math.abs(x-other[0])<12?20:0);
    ctx.lineWidth=1;ctx.strokeStyle='#8d302a';path([[x,y],[side<0?tx+tw:tx,ty-3]]);
    ctx.fillStyle=cssColor(bg);ctx.beginPath();ctx.arc(x,y,3.1,0,Math.PI*2);ctx.fill();
    ctx.lineWidth=1.8;ctx.stroke();
    ctx.lineWidth=3.6;ctx.strokeStyle=cssColor(bg);ctx.strokeText(name,tx,ty);
    ctx.fillStyle='#842c26';ctx.fillText(name,tx,ty);wellBoxes.push([tx-4,ty-fs-3,tx+tw+3,ty+4]);
   });
  }
  ctx.font='500 '+fs+'px system-ui,sans-serif';ctx.lineJoin='round';
  const boxes=wellBoxes.slice();
  for(const [name,x,y] of [...data.places].sort((a,b)=>['東京','千葉','横浜','水戸','熊谷','東京湾','房総半島','川越'].indexOf(a[0])-['東京','千葉','横浜','水戸','熊谷','東京湾','房総半島','川越'].indexOf(b[0]))){
   const water=name==='東京湾',region=name==='房総半島',area=water||region;
   if(water&&!coast.checked)continue;
   const i=Math.round((x-sw[0])/dx),j=Math.round((y-sw[1])/dy),dep=zAt(i,j);
   const top=P(x,y,groundZ(x,y)*ex),bottom=P(x,y,dep<0?0:-dep*.01*ex),anchor=region&&basementVisible?bottom:top;
   if(!area){
    if(dep>0&&basementVisible){ctx.strokeStyle=cssColor(muted);ctx.globalAlpha=.62;ctx.lineWidth=.85;ctx.setLineDash([2,3]);path([top,bottom]);ctx.setLineDash([]);ctx.globalAlpha=1;}
    ctx.fillStyle=cssColor(fg);ctx.strokeStyle=cssColor(bg);ctx.lineWidth=1.6;ctx.beginPath();ctx.arc(...top,2.65,0,Math.PI*2);ctx.fill();ctx.stroke();
   }
   const tw=ctx.measureText(name).width;
   const offsets=region?[[8,-6],[-tw-7,-8],[4,15]]:water?[[2,8],[-tw-4,6],[0,18]]:[[6,-7],[6,15],[-tw-6,-6],[-tw-6,15]];
   for(const [sx,sy] of offsets){
    const tx=anchor[0]+sx,ty=anchor[1]+sy,box=[tx-3,ty-fs-1,tx+tw+3,ty+4];
    if(box[0]<1||box[2]>width-1||box[1]<1||box[3]>height-1||boxes.some(b=>b[2]>box[0]&&b[0]<box[2]&&b[3]>box[1]&&b[1]<box[3]))continue;
    boxes.push(box);ctx.strokeStyle=cssColor(bg);ctx.lineWidth=3.5;ctx.strokeText(name,tx,ty);
    ctx.fillStyle=cssColor(water?coastInk:fg);ctx.fillText(name,tx,ty);break;
   }
  }
  const deep=P(12.5,-42.2,-4*ex);
  if(basementVisible && deep[0]>0 && deep[0]<width && deep[1]>0 && deep[1]<height){
  const deepText='海面下 4 km', deepWidth=ctx.measureText(deepText).width;
  const tipX=clamp(deep[0]+(width<450?20:42),3,width-deepWidth-5);
  let tipY=deep[1]+(width<450?24:28);
  for(let n=0;n<5;n++){
   const collides=boxes.some(b=>b[2]>tipX-2&&b[0]<tipX+deepWidth+2&&b[3]>tipY-fs&&b[1]<tipY+2);
   if(!collides)break;tipY+=fs+3;
  }
  tipY=clamp(tipY,fs+3,height-8);
  ctx.lineWidth=2.4;ctx.strokeStyle=cssColor(bg);path([deep,[tipX,tipY-5]]);
  ctx.lineWidth=.85;ctx.strokeStyle=cssColor(fg);path([deep,[tipX,tipY-5]]);
  ctx.beginPath();ctx.arc(deep[0],deep[1],2.4,0,Math.PI*2);ctx.fillStyle=cssColor(bg);ctx.fill();ctx.stroke();
  ctx.strokeStyle=cssColor(bg);ctx.lineWidth=3.5;ctx.strokeText(deepText,tipX,tipY);ctx.fillStyle=cssColor(fg);ctx.fillText(deepText,tipX,tipY);
  }
  ctx.font='500 11px system-ui,sans-serif';ctx.fillStyle=cssColor(fg);ctx.strokeStyle=cssColor(muted);ctx.lineWidth=1;
  const cx=23,cy=25,nx=sa,ny=-ca*st,mag=Math.hypot(nx,ny);
  const tip=[cx+12*nx/mag,cy+12*ny/mag];
  path([[cx-5*nx/mag,cy-5*ny/mag],tip]);
  ctx.beginPath();ctx.moveTo(...tip);ctx.lineTo(tip[0]-6*nx/mag-2.7*ny/mag,tip[1]-6*ny/mag+2.7*nx/mag);ctx.lineTo(tip[0]-6*nx/mag+2.7*ny/mag,tip[1]-6*ny/mag-2.7*nx/mag);ctx.closePath();ctx.fill();ctx.fillText('北',cx+14,cy+3);
  const bar=25*scale,bx=12,by=height-8;path([[bx,by-4],[bx,by],[bx+bar,by],[bx+bar,by-4]]);ctx.fillText('25 km',bx,by-7);
 }
 function redraw(){if(!scheduled){scheduled=true;requestAnimationFrame(frame);}}
 view.addEventListener('change',()=>{[yaw,pitch]=presets[view.value];focused=view.value==='wells';if(focused)fault.checked=true;redraw();});
 vertical.addEventListener('change',()=>{redraw();});coast.addEventListener('change',()=>{redraw();});
 mode.addEventListener('change',redraw);
 fault.addEventListener('change',redraw);
 canvas.addEventListener('pointerdown',e=>{if(drag)return;drag={x:e.clientX,y:e.clientY,yaw,pitch,id:e.pointerId};canvas.setPointerCapture(e.pointerId);});
 canvas.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)<2)return;
   yaw=drag.yaw-dx*.40;pitch=clamp(drag.pitch+dy*.36,22,90);view.value='free';redraw();});
 function end(e){if(drag&&drag.id===e.pointerId){drag=null;}}
 canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
 new ResizeObserver(redraw).observe(canvas);
 new MutationObserver(()=>{palette();redraw();}).observe(document.documentElement,{attributes:true,attributeFilter:['class','style','data-theme']});
 matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{palette();redraw();});
 palette();redraw();
})();
