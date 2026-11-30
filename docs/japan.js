/* J-SHIS third meshes, JGD2000. Use a latitude-corrected local metric grid
   for equal-scale regional comparison; the overview uses its central latitude. */
const JapanAtlas = (() => {
  const missing = -32768;
  const kmDegree = Math.PI * 6371.0088 / 180;
  const cities = japanCities;
  const coarseTiles=new Map(),fineTiles=new Map(),inFlight=new Map(),finished=new Set(),retryAfter=new Map();
  globalThis.japanDetail=Object.create(null);
  let loading,bounds,coverage,rings,outline,groups,revision=0;
  async function decodeTiles(encoded,stride,destination){
    let bytes;
    if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(encoded);
    else{
      const binary=atob(encoded);bytes=new Uint8Array(binary.length);
      for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    }
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const buffer=await new Response(stream).arrayBuffer(),raw=new Uint8Array(buffer);
    const n=80/stride,gridBytes=n*n*4,maskBytes=Math.ceil(n*n/8),record=2+gridBytes+maskBytes;
    if(raw.length%record)throw new Error('地盤データの形式を確認してください。');
    for(let i=0;i<raw.length;i+=record)destination.set(raw[i]+100*raw[i+1],{
      values:new Int16Array(buffer,i+2,n*n*2),marine:new Uint8Array(buffer,i+2+gridBytes,maskBytes)});
  }
  function requestDetail(group){
    if(!groups.has(group)||finished.has(group)||(retryAfter.get(group)??0)>Date.now())return;
    if(inFlight.has(group))return inFlight.get(group);
    const pending=new Promise(resolve=>{
      const script=document.createElement('script');
      script.src='mesh/'+group+'.js?v=full18';
      const done=()=>{inFlight.delete(group);delete globalThis.japanDetail[group];script.remove();resolve();};
      const fail=()=>{retryAfter.set(group,Date.now()+10000);done();};
      script.onerror=fail;
      script.onload=async()=>{
        try{await decodeTiles(globalThis.japanDetail[group],1,fineTiles);finished.add(group);revision++;
          done();window.dispatchEvent(new Event('atlas-detail'));}
        catch{fail();}
      };
      document.head.append(script);
    });
    inFlight.set(group,pending);
    return pending;
  }
  async function cellAt(lon,lat){
    await load();
    const gx=Math.floor((lon-100)*80),gy=Math.floor(lat*120);
    const tx=Math.floor(gx/80),ty=Math.floor(gy/80);
    await requestDetail(Math.floor(tx/4)+'-'+Math.floor(ty/4));
    const tile=fineTiles.get(tx+100*ty),i=(gy%80)*80+gx%80;
    if(!tile||tile.values[2*i]===missing)return null;
    return {surface:tile.values[2*i],basement:tile.values[2*i+1],marine:!!(tile.marine[i>>3]&(1<<(i&7)))};
  }
  function readBundle() {
    if (globalThis.japanMeshBundle) return Promise.resolve();
    return new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = 'japan-data.js?v=full18';
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error('全国データを取得できませんでした。')); };
      document.head.append(script);
    });
  }
  async function unpack() {
    await readBundle();
    const bundle = globalThis.japanMeshBundle;
    await decodeTiles(bundle.tiles,4,coarseTiles);
    bounds=bundle.bounds;coverage=bundle.coverage;groups=new Set(bundle.groups);
    outline=bundle.coast.flat().filter(([x,y])=>x>=bounds[0]-.1&&x<=bounds[2]+.1&&y>=bounds[1]-.1&&y<=bounds[3]+.1);
    rings = bundle.coast.map(points => {
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      return {points,bbox:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]};
    });
    delete globalThis.japanMeshBundle;
  }
  function load() {
    if (!loading) loading = unpack().catch(e => { loading = null; throw e; });
    return loading;
  }
  // Grid boundaries stay on the original third-mesh lattice when changing
  // detail. Buffer the visible window to reuse geometry during short drags.
  function model(extent, stride) {
    const [x0,y0,x1,y1]=extent;
    const west=100+(x0+.5)/80, east=100+(x1+.5)/80;
    const south=(y0+.5)/120, north=(y1+.5)/120;
    const lon=(west+east)/2, lat=(south+north)/2;
    const kx=kmDegree*Math.cos(lat*Math.PI/180);
    const project=([x,y])=>[(x-lon)*kx,(y-lat)*kmDegree];
    const width=(east-west)*kx, height=(north-south)*kmDegree;
    const w=Math.round((x1-x0)/stride)+1, h=Math.round((y1-y0)/stride)+1;
    const depth = new Float32Array(w*h).fill(missing), elevation = new Int16Array(w*h).fill(missing);
    const marine=new Uint8Array(w*h);
    if(stride<4){
      for(let tx=Math.floor(x0/320);tx<=Math.floor(x1/320);tx++)
       for(let ty=Math.floor(y0/320);ty<=Math.floor(y1/320);ty++)requestDetail(tx+'-'+ty);
    }
    for (let j=0;j<h;j++) {
      const gy=y0+j*stride,ty=Math.floor(gy/80);
      for (let i=0;i<w;i++) {
        const gx=x0+i*stride,tx=Math.floor(gx/80);
        const id=tx+100*ty, fine=stride<4&&fineTiles.get(id), tile=fine||coarseTiles.get(id);
        if(!tile)continue;
        const unit=fine?1:4, ix=Math.floor((gx%80)/unit),iy=Math.floor((gy%80)/unit);
        const index=iy*(80/unit)+ix,offset=index*2;
        if(tile.values[offset]===missing)continue;
        elevation[j*w+i]=tile.values[offset];depth[j*w+i]=-tile.values[offset+1]/10;
        marine[j*w+i]=(tile.marine[index>>3]>>(index&7))&1;
      }
    }
    const coast=[];
    for (const {points,bbox} of rings) {
      if (bbox[0]>east||bbox[1]>north||bbox[2]<west||bbox[3]<south) continue;
      if (stride>3 && (bbox[2]-bbox[0])*kx<3 && (bbox[3]-bbox[1])*kmDegree<3) continue;
      let segment=[];
      for (const p of points) {
        if (p[0]>=west && p[0]<=east && p[1]>=south && p[1]<=north) segment.push(project(p));
        else if(segment.length){if(segment.length>1)coast.push(segment);segment=[];}
      }
      if(segment.length>1)coast.push(segment);
    }
    const places=cities.filter(([,x,y])=>x>=west&&x<=east&&y>=south&&y<=north)
      .map(([name,x,y,tier])=>[name,...project([x,y]),tier]).sort((a,b)=>a[3]-b[3]||Number(b[0]==='東京')-Number(a[0]==='東京'));
    return {w,h,ne:[width/2,height/2],sw:[-width/2,-height/2],depth,elevation,marine,places,coast,revision,
      wells:[],fault:[],national:true,extent,stride,center:[lon,lat],kx,ky:kmDegree,missing};
  }
  function windowFor(box, nominalStride, existing) {
    const desired=[Math.floor((box[0]-100)*80),Math.floor(box[1]*120),
                   Math.ceil((box[2]-100)*80),Math.ceil(box[3]*120)];
    const limits=[Math.floor((coverage[0]-100)*80)-2,Math.floor(coverage[1]*120)-2,
                  Math.ceil((coverage[2]-100)*80)+2,Math.ceil(coverage[3]*120)+2];
    for(let i=0;i<4;i++)desired[i]=Math.max(limits[i%2],Math.min(limits[i%2+2],desired[i]));
    const stride=2**Math.max(0,Math.ceil(Math.log2(Math.max(nominalStride,(desired[2]-desired[0])/580,(desired[3]-desired[1])/580))));
    if(existing?.stride===stride && (stride>=4||existing.revision===revision) && desired.every((v,i)=>i<2?v>=existing.extent[i]:v<=existing.extent[i]))return existing;
    const extent=desired.map((v,i)=>{
      const margin=Math.max(4,Math.ceil((desired[i%2+2]-desired[i%2])*.14/stride));
      return i<2?Math.floor(v/stride-margin)*stride:Math.ceil(v/stride+margin)*stride;
    });
    return model(extent,stride);
  }
  function coarseHeights(lon,lat){
    const gx=Math.floor((lon-100)*80),gy=Math.floor(lat*120);
    const tile=coarseTiles.get(Math.floor(gx/80)+100*Math.floor(gy/80));
    const i=2*(Math.floor(gy%80/4)*20+Math.floor(gx%80/4));
    if(!tile||tile.values[i]===missing)return [0,0];
    return [tile.values[i]/1000,tile.values[i+1]/1000];
  }
  return {load,windowFor,cellAt,cities,coarseHeights,get outline(){return outline;},get bounds(){return bounds;}};

})();
