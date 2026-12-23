// What survives a reload: the money, and the fact that the opening has been seen.
//
// localStorage on purpose - it is one small object, it is per device, and a portfolio piece that asks
// a visitor to make an account before it remembers fifty dollars is not a portfolio piece. Every call
// is wrapped: private browsing, a full quota or a disabled store must not stop the game from booting.

const KEY='meridian.save.v1';

export function loadSave(){
  try{
    const raw=localStorage.getItem(KEY);
    if(!raw) return null;
    const s=JSON.parse(raw);
    return (s && typeof s==='object')? s : null;
  }catch(_){ return null; }
}

export function writeSave(patch){
  try{
    const next=Object.assign({}, loadSave()||{}, patch, {v:1, at:Date.now()});
    localStorage.setItem(KEY, JSON.stringify(next));
    return next;
  }catch(_){ return null; }
}

export function clearSave(){ try{ localStorage.removeItem(KEY); }catch(_){} }
