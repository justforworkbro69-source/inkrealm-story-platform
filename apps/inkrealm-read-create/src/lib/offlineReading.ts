export type OfflineChapter={id:string;storyId:string;storyTitle:string;title:string;number:number;body:string;preNote?:string;postNote?:string;savedAt:string};
const DB='inkrealm-offline-reading';const STORE='chapters';const VERSION=1;
function openDb():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  if(typeof indexedDB==='undefined'){reject(new Error('Offline storage is not available in this browser.'));return;}
  const request=indexedDB.open(DB,VERSION);
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'id'});};
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error??new Error('Could not open offline storage.'));
 });
}
export async function saveOfflineChapter(chapter:OfflineChapter){
 const db=await openDb();await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put({...chapter,savedAt:new Date().toISOString()});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});db.close();
}
export async function listOfflineChapters():Promise<OfflineChapter[]>{
 const db=await openDb();const rows=await new Promise<OfflineChapter[]>((resolve,reject)=>{const request=db.transaction(STORE,'readonly').objectStore(STORE).getAll();request.onsuccess=()=>resolve(request.result as OfflineChapter[]);request.onerror=()=>reject(request.error);});db.close();return rows.sort((a,b)=>b.savedAt.localeCompare(a.savedAt));
}
export async function deleteOfflineChapter(id:string){
 const db=await openDb();await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(id);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});db.close();
}
