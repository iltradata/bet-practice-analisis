import{openDB}from'idb';
const db=openDB('bet-practice-analisis',1,{upgrade(db){for(const s of ['settings','favorites','myMatches','presets','cache'])if(!db.objectStoreNames.contains(s))db.createObjectStore(s)}});
export async function getValue<T>(store:string,key:string,fallback:T):Promise<T>{const value=await(await db).get(store,key);return(value??fallback) as T}
export async function setValue(store:string,key:string,value:unknown){return(await db).put(store,value,key)}
