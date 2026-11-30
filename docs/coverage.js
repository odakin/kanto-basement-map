// Boundaries of the geological surface, taken from the actual triangles that
// are drawable. Missing samples and alternate offshore models are not faces.
const CoverageEdge=(()=>{
  // Complementary triangle domains share XY edges, but each triangle uses
  // elevations from just one source, including both vertices at the seam.
  function partition(w,h,primary,missing,seismic){
    const primaryFaces=[],seismicFaces=[];
    function triangle(a,b,c){
      if(primary[a]!==missing&&primary[b]!==missing&&primary[c]!==missing)primaryFaces.push(a,b,c);
      else if(seismic&&seismic[a]!==-32768&&seismic[b]!==-32768&&seismic[c]!==-32768)seismicFaces.push(a,b,c);
    }
    for(let j=0;j<h-1;j++)for(let i=0;i<w-1;i++){
      const a=j*w+i,b=a+1,c=a+w,d=c+1;
      triangle(a,b,c);triangle(b,d,c);
    }
    return {primaryFaces,seismicFaces};
  }
  function segments(faces,source,x,y){
    const edges=new Map(),n=x.length;
    for(let f=0;f<faces.length;f+=3){
      const a=faces[f],b=faces[f+1],c=faces[f+2];
      if(source&&(source[a]||source[b]||source[c]))continue;
      for(const [u,v] of [[a,b],[b,c],[c,a]]){
        const key=Math.min(u,v)*n+Math.max(u,v);
        if(edges.has(key))edges.delete(key);else edges.set(key,[u,v]);
      }
    }
    const outgoing=new Map();
    for(const e of edges.values()){
      if(!outgoing.has(e[0]))outgoing.set(e[0],[]);
      outgoing.get(e[0]).push(e);
    }
    const lines=[];
    for(const start of edges.values()){
      let e=start,along=0;
      while(e&&!e.used){
        const [a,b]=e,length=Math.hypot(x[b]-x[a],y[b]-y[a]);
        lines.push({a,b,length,along});along+=length;e.used=true;
        e=outgoing.get(b)?.find(s=>!s.used);
      }
    }
    return lines;
  }
  function render(lines,x,y,z,pixels,depth,w,h,dpr,scale){
    const radius=1.35*dpr;
    for(const {a,b,length,along} of lines){
      const vx=x[b]-x[a],vy=y[b]-y[a],norm=vx*vx+vy*vy;
      if(norm<.01)continue;
      const left=Math.max(0,Math.floor(Math.min(x[a],x[b])-radius)),right=Math.min(w-1,Math.ceil(Math.max(x[a],x[b])+radius));
      const top=Math.max(0,Math.floor(Math.min(y[a],y[b])-radius)),bottom=Math.min(h-1,Math.ceil(Math.max(y[a],y[b])+radius));
      for(let py=top;py<=bottom;py++)for(let px=left;px<=right;px++){
        const rx=px+.5-x[a],ry=py+.5-y[a],t=Math.max(0,Math.min(1,(rx*vx+ry*vy)/norm));
        if(((along+t*length)*scale)%9>5)continue;
        const d2=(rx-t*vx)**2+(ry-t*vy)**2;
        if(d2>radius*radius)continue;
        const k=py*w+px,dist=z[a]+t*(z[b]-z[a]);
        if(dist<depth[k]-1/scale)continue;
        const ink=d2<(.75*dpr)**2?[57,64,65]:[244,241,223],i=4*k;
        pixels[i]=ink[0];pixels[i+1]=ink[1];pixels[i+2]=ink[2];pixels[i+3]=255;
      }
    }
  }
  // Cache uniform grid cells. For a shoreline cell, intersect a horizontal
  // ray with the polygon edges from that row at the actual sample latitude.
  function shoreline({w,h,sw,ne},rings){
    const dx=(ne[0]-sw[0])/(w-1),dy=(ne[1]-sw[1])/(h-1);
    const cells=new Uint8Array(w*h),rows=Array.from({length:h-1},()=>[]);
    for(const ring of rings)for(let i=0;i<ring.length;i++){
      const [x,y]=ring[i],[bx,by]=ring[(i+1)%ring.length];
      const low=Math.min(y,by),high=Math.max(y,by);
      const first=Math.max(0,Math.floor((low-sw[1])/dy)),last=Math.min(h-2,Math.floor((high-sw[1])/dy));
      const slope=by===y?0:(bx-x)/(by-y);
      for(let row=first;row<=last;row++){
        if(by!==y)rows[row].push({x,y,low,high,slope});
        const y0=sw[1]+row*dy;
        const a=by===y?x:x+(Math.max(low,y0)-y)*slope;
        const b=by===y?bx:x+(Math.min(high,y0+dy)-y)*slope;
        const left=Math.max(0,Math.floor((Math.min(a,b)-sw[0])/dx)),right=Math.min(w-2,Math.floor((Math.max(a,b)-sw[0])/dx));
        for(let col=left;col<=right;col++)cells[row*w+col]=2;
      }
    }
    function isSea(x,y,row){
      let land=false;
      for(const edge of rows[row]){
        if(y>=edge.low&&y<edge.high&&x<edge.x+(y-edge.y)*edge.slope)land=!land;
      }
      return !land;
    }
    for(let j=0;j<h-1;j++)for(let i=0;i<w-1;i++){
      const k=j*w+i;
      if(cells[k]!==2)cells[k]=Number(isSea(sw[0]+(i+.5)*dx,sw[1]+(j+.5)*dy,j));
    }
    return {cells,isSea};
  }
  return {partition,segments,render,shoreline};
})();
