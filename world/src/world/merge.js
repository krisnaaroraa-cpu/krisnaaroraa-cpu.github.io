import * as THREE from 'three';

// Merge a static group's meshes into one mesh per (material, attributes, shadow flags).
// The city never moves, so this collapses ~1800 draw calls into a couple of dozen.
// Anything transparent, additive or flagged userData.noMerge is left alone.
const KEY_ATTRS=['position','normal','uv','color'];

function attrKey(g){
  return KEY_ATTRS.filter(k=>g.attributes[k]).join(',');
}

function toNonIndexed(g){
  const n=g.index?g.toNonIndexed():g.clone();
  return n;
}

export function mergeStatic(group){
  group.updateMatrixWorld(true);
  const buckets=new Map();
  const keep=[];
  group.traverse(o=>{
    if(!o.isMesh || o.isInstancedMesh || o.userData.noMerge){ return; }
    const m=o.material;
    if(!m || Array.isArray(m) || m.transparent || m.blending!==THREE.NormalBlending || m.depthWrite===false){ return; }
    if(!o.geometry || !o.geometry.attributes.position){ return; }
    const k=[m.uuid, attrKey(o.geometry), o.castShadow?1:0, o.receiveShadow?1:0].join('|');
    if(!buckets.has(k)) buckets.set(k,{mat:m,cast:o.castShadow,recv:o.receiveShadow,meshes:[]});
    buckets.get(k).meshes.push(o);
  });

  let merged=0, removed=0;
  for(const b of buckets.values()){
    if(b.meshes.length<2){ keep.push(b.meshes[0]); continue; }
    const parts=[]; let total=0;
    for(const mesh of b.meshes){
      const g=toNonIndexed(mesh.geometry);
      g.applyMatrix4(mesh.matrixWorld);
      parts.push(g); total+=g.attributes.position.count;
    }
    const attrs=Object.keys(parts[0].attributes);
    const out=new THREE.BufferGeometry();
    for(const name of attrs){
      const itemSize=parts[0].attributes[name].itemSize;
      const arr=new Float32Array(total*itemSize);
      let off=0;
      for(const p of parts){
        const a=p.attributes[name];
        if(!a) continue;
        arr.set(a.array, off); off+=a.count*itemSize;
      }
      out.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
    }
    out.computeBoundingSphere();
    const mesh=new THREE.Mesh(out, b.mat);
    mesh.castShadow=b.cast; mesh.receiveShadow=b.recv;
    mesh.matrixAutoUpdate=false;
    group.add(mesh);
    for(const old of b.meshes){ old.parent && old.parent.remove(old); removed++; }
    for(const p of parts) p.dispose();
    merged++;
  }
  return {mergedGroups:merged, removedMeshes:removed};
}
