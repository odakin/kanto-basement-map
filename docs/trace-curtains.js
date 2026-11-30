/* Geometric vertical projections, not inferred dips. Split each trace at the
   edges of the very same terrain triangles used by the surface renderer. */
const TraceCurtains=(()=>{
  function panels(data,segments,ground,base,missing,basementModel,marine){
    const {w,h,sw,ne}=data,dx=(ne[0]-sw[0])/(w-1),dy=(ne[1]-sw[1])/(h-1);
    const result=[];
    for(const s of segments){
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
        if(ids.some(id=>ground[id]===-32768||base[id]===missing||basementModel[id]!==basementModel[ids[0]]))continue;
        function vertex(t){
          const a=u+t*du-i,b=v+t*dv-j,weights=lower?[1-a-b,a,b]:[a+b-1,1-a,1-b];
          let top=0,bottom=0;
          for(let m=0;m<3;m++){top+=ground[ids[m]]*weights[m]/1000;bottom-=base[ids[m]]*weights[m]/100;}
          return {x:s.x+t*s.vx,y:s.y+t*s.vy,top,bottom,phase:s.along+t*s.length};
        }
        const a=vertex(t0),b=vertex(t1);
        if(a.top<=a.bottom&&b.top<=b.bottom)continue;
        // A few metres of rounding can cross at a thin edge.
        a.bottom=Math.min(a.bottom,a.top);b.bottom=Math.min(b.bottom,b.top);
        result.push({a,b,line:s.line,kind:s.kind,sea:ids.reduce((count,id)=>count+marine[id],0)>=2});
      }
    }
    return result;
  }
  const colors=[null,[182,54,44],[32,59,178],[127,55,101]];
  function rasterize(panels,layers,showSea,toScreen,width,height,scale,baseDepth){
    const depth=new Float32Array(width*height).fill(-Infinity),ink=new Uint8Array(width*height);
    function triangle(a,b,c,kind,color){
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
        if(!TectonicLines.inkAt(kind,phase))continue;
        depth[i]=z;ink[i]=color;
      }
    }
    for(const panel of panels){
      if(!TectonicLines.visible(panel,layers)||(panel.sea&&!showSea))continue;
      const {a,b,kind,line}=panel;
      const at=toScreen(a,a.top),ab=toScreen(a,a.bottom),bt=toScreen(b,b.top),bb=toScreen(b,b.bottom);
      const color=kind==='hypothesis'?3:line==='istl'?2:1;
      triangle(at,ab,bt,kind,color);triangle(ab,bt,bb,kind,color);
    }
    return {depth,ink};
  }
  function blend(pixels,i,rgb,alpha){
    const under=pixels[i+3]/255,combined=alpha+under*(1-alpha);
    for(let k=0;k<3;k++)pixels[i+k]=(rgb[k]*alpha+pixels[i+k]*under*(1-alpha))/combined;
    pixels[i+3]=Math.round(255*combined);
  }
  function put(pixels,wall,pos){
    const color=wall.ink[pos];
    blend(pixels,pos*4,colors[color],color===3?.28:.46);
  }
  return {panels,rasterize,put,blend};
})();
