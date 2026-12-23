import * as THREE from 'three';

// Contact darkening: the shadow a sun cannot give you at street level. One instanced quad per
// vehicle, laid flat, soft-edged, sized to the body, so nothing reads as a decal floating above
// the asphalt. Cheap by design: a single draw call for every car in the city.
export class ContactShadows{
  constructor(scene, max=220){
    const S=128, cv=document.createElement('canvas'); cv.width=cv.height=S;
    const g=cv.getContext('2d');
    const gr=g.createRadialGradient(S/2,S/2,0,S/2,S/2,S/2);
    gr.addColorStop(0.0,'rgba(0,0,0,0.62)');
    gr.addColorStop(0.45,'rgba(0,0,0,0.42)');
    gr.addColorStop(0.78,'rgba(0,0,0,0.12)');
    gr.addColorStop(1.0,'rgba(0,0,0,0)');
    g.fillStyle=gr; g.fillRect(0,0,S,S);
    const tex=new THREE.CanvasTexture(cv);
    tex.colorSpace=THREE.SRGBColorSpace;
    const geo=new THREE.PlaneGeometry(1,1); geo.rotateX(-Math.PI/2);
    const mat=new THREE.MeshBasicMaterial({map:tex, transparent:true, depthWrite:false,
      opacity:0.85, color:0x000000, toneMapped:false, polygonOffset:true, polygonOffsetFactor:-2});
    this.mesh=new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled=false;
    this.mesh.renderOrder=1;
    this.max=max; this.count=0;
    scene.add(this.mesh);
    this._m=new THREE.Matrix4(); this._q=new THREE.Quaternion(); this._p=new THREE.Vector3();
    this._s=new THREE.Vector3();
  }
  begin(){ this.count=0; }
  add(x,y,z,yaw,len,width,strength=1){
    if(this.count>=this.max) return;
    this._p.set(x, y+0.025, z);
    this._q.setFromAxisAngle(new THREE.Vector3(0,1,0), yaw);
    const k=0.92+0.35*strength;
    this._s.set(width*k, 1, len*k);
    this._m.compose(this._p, this._q, this._s);
    this.mesh.setMatrixAt(this.count++, this._m);
  }
  end(){
    this.mesh.count=this.count;
    this.mesh.instanceMatrix.needsUpdate=true;
  }
}
