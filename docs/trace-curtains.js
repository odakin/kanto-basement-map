/* Geometric vertical projections, not inferred dips. Split each trace at the
   edges of the very same terrain triangles used by the surface renderer. */
const TraceCurtains=(()=>{
  function* coastSegments(lines){
    for(const points of lines){
      let along=0;
      for(let i=1;i<points.length;i++){
        const [x,y]=points[i-1],vx=points[i][0]-x,vy=points[i][1]-y,length=Math.hypot(vx,vy);
        if(length)yield {line:'coast',kind:'mapped',x,y,vx,vy,length,along};
        along+=length;
      }
    }
  }
  function panels(data,segments,ground,base,missing,basementModel,marine,seismicBase=null){
    const {w,h,sw,ne}=data,dx=(ne[0]-sw[0])/(w-1),dy=(ne[1]-sw[1])/(h-1);
    const result=[];
    for(const s of segments){
      const coast=s.line==='coast';
      const u=(s.x-sw[0])/dx,v=(s.y-sw[1])/dy,du=s.vx/dx,dv=s.vy/dy;
      let lo=0,hi=1;
      for(const [p,d,max] of [[u,du,w-1],[v,dv,h-1]]){
        if(Math.abs(d)<1e-12){if(p<0||p>max)hi=-1;continue;}
        const a=-p/d,b=(max-p)/d;
        lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
      }
      if(hi-lo<1e-9)continue;
      const cuts=[lo,hi];
      for(const [p,d] of [[u,du],[v,dv],[u+v,du+dv]]){
        if(Math.abs(d)<1e-12)continue;
        const a=p+lo*d,b=p+hi*d;
        for(let n=Math.floor(Math.min(a,b))+1;n<Math.max(a,b);n++){
          const t=(n-p)/d;if(t>lo&&t<hi)cuts.push(t);
        }
      }
      cuts.sort((a,b)=>a-b);
      for(let n=1;n<cuts.length;n++){
        const t0=cuts[n-1],t1=cuts[n];if(t1-t0<1e-9)continue;
        const mid=(t0+t1)/2, mx=u+mid*du,my=v+mid*dv;
        const i=Math.min(w-2,Math.floor(mx)),j=Math.min(h-2,Math.floor(my)),k=j*w+i;
        if(i<0||j<0)continue;
        const lower=mx-i+my-j<=1;
        const ids=lower?[k,k+1,k+w]:[k+w+1,k+w,k+1];
        if(!coast&&ids.some(id=>ground[id]===-32768))continue;
        const seismic=ids.some(id=>base[id]===missing||(basementModel&&basementModel[id]!==basementModel[ids[0]]));
        if(seismic&&(!seismicBase||ids.some(id=>seismicBase[id]===-32768)))continue;
        function vertex(t){
          const a=u+t*du-i,b=v+t*dv-j,weights=lower?[1-a-b,a,b]:[a+b-1,1-a,1-b];
          let top=0,bottom=0;
          for(let m=0;m<3;m++){
            const id=ids[m];
            if(!coast)top+=ground[id]*weights[m]/1000;
            bottom+=(seismic?seismicBase[id]/1000:-base[id]/100)*weights[m];
          }
          return {x:s.x+t*s.vx,y:s.y+t*s.vy,top,bottom,phase:s.along+t*s.length};
        }
        let a=vertex(t0),b=vertex(t1);
        if(a.top<=a.bottom&&b.top<=b.bottom)continue;
        if(coast&&(a.bottom>0||b.bottom>0)){
          const crossing=vertex(t0+(t1-t0)*a.bottom/(a.bottom-b.bottom));
          crossing.bottom=0;
          if(a.bottom>0)a=crossing;else b=crossing;
        }
        // A few metres of rounding can cross at a thin edge.
        a.bottom=Math.min(a.bottom,a.top);b.bottom=Math.min(b.bottom,b.top);
        result.push({a,b,seismic,line:s.line,kind:s.kind,sea:ids.reduce((count,id)=>count+marine[id],0)>=2});
      }
    }
    return result;
  }
  // Normal MTL / ISTL, optional hypothesis, seismic lower edge, and faint
  // infill between inferred-line dashes. The trace on the terrain stays dashed.
  const red=[182,54,44], blue=[32,59,178];
  const colors=[null,red,blue,[127,55,101],[105,65,142],red,blue,[16,121,140],red,blue,[12,93,108],[12,99,113]];
  const opacity=[0,.53,.53,.28,.9,.18,.18,.37,.19,.19,.78,.65];
  function rasterize(panels,layers,showSea,toScreen,width,height,scale,baseDepth,dpr=1){
    const depth=new Float32Array(width*height).fill(-Infinity),ink=new Uint8Array(width*height);
    function triangle(a,b,c,kind,color,seismic){
      const ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-a[0],vy=c[1]-a[1],det=ux*vy-uy*vx;
      if(Math.abs(det)<1e-6)return;
      const left=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),right=Math.min(width-1,Math.ceil(Math.max(a[0],b[0],c[0])));
      const top=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),bottom=Math.min(height-1,Math.ceil(Math.max(a[1],b[1],c[1])));
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const rx=x+.5-a[0],ry=y+.5-a[1],u=(rx*vy-ry*vx)/det,v=(ux*ry-uy*rx)/det;
        if(u<0||v<0||u+v>1)continue;
        const i=y*width+x,z=a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]);
        if(z<=baseDepth[i]||z<=depth[i])continue;
        const phase=scale*(a[3]+u*(b[3]-a[3])+v*(c[3]-a[3]));
        const strong=kind==='generalized'||TectonicLines.inkAt(kind,phase);
        if(!strong&&kind!=='inferred')continue;
        const aboveBase=a[4]+u*(b[4]-a[4])+v*(c[4]-a[4]);
        depth[i]=z;
        if(color===7&&aboveBase<1.6*dpr)ink[i]=10;
        else if(color===7&&phase%30<1.5)ink[i]=11;
        else ink[i]=!strong?color+4:seismic&&aboveBase<1.4*dpr?4:color;
      }
    }
    for(const panel of panels){
      if(!TectonicLines.visible(panel,layers)||(panel.sea&&!showSea))continue;
      if(panel.line==='coast'&&panel.seismic&&!layers.exterior)continue;
      const {a,b,kind,line}=panel;
      const at=toScreen(a,a.top),ab=toScreen(a,a.bottom),bt=toScreen(b,b.top),bb=toScreen(b,b.bottom);
      // All top/bottom pairs have the same projected x, in orthographic view.
      at[4]=Math.abs(at[1]-ab[1]);bt[4]=Math.abs(bt[1]-bb[1]);ab[4]=bb[4]=0;
      const color=line==='coast'?7:kind==='generalized'?(line==='istl'?9:8):kind==='hypothesis'?3:line==='istl'?2:1;
      const seismicEdge=panel.seismic&&line!=='coast';
      triangle(at,ab,bt,kind,color,seismicEdge);triangle(ab,bt,bb,kind,color,seismicEdge);
    }
    return {depth,ink};
  }
  function blend(pixels,i,rgb,alpha){
    const under=pixels[i+3]/255,combined=alpha+under*(1-alpha);
    for(let k=0;k<3;k++)pixels[i+k]=(rgb[k]*alpha+pixels[i+k]*under*(1-alpha))/combined;
    pixels[i+3]=Math.round(255*combined);
  }
  function transmission(wall,pos,z){
    return wall&&wall.ink[pos]&&wall.depth[pos]>z?1-opacity[wall.ink[pos]]:1;
  }
  function put(pixels,wall,pos){
    const color=wall.ink[pos];
    blend(pixels,pos*4,colors[color],opacity[color]);
  }
  return {coastSegments,panels,rasterize,put,blend,transmission};
})();
