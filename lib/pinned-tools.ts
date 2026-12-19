const STORAGE_KEY="tusan-pinned-tools-v1";
export function savePinnedToolIds(ids:string[]){const unique=[...new Set(ids)].slice(0,4);try{localStorage.setItem(STORAGE_KEY,JSON.stringify(unique));window.dispatchEvent(new Event("tusan:pinned-tools-changed"));}catch{/* Page still works if storage is unavailable. */}return unique;}
export function readPinnedToolIds():string[]{try{const parsed=JSON.parse(localStorage.getItem(STORAGE_KEY)??"[]");return Array.isArray(parsed)?parsed.filter((id):id is string=>typeof id==="string").slice(0,4):[];}catch{return[];}}
