/** Bounded concurrency. A stop drains in-flight rows; it never replays a write. */
export async function runImportQueue<T,R>(rows:readonly T[],process:(row:T,index:number)=>Promise<R>,options:{concurrency:number;stopped:()=>boolean;onProgress:(completed:number)=>void}):Promise<R[]>{
 if(!Number.isInteger(options.concurrency)||options.concurrency<1||options.concurrency>4)throw new Error('Invalid import concurrency');
 let next=0,completed=0;const results:(R|undefined)[]=new Array(rows.length);let failure:unknown=null;
 async function worker(){
  while(!failure&&!options.stopped()){
   const index=next++;if(index>=rows.length)return;
   try{results[index]=await process(rows[index]!,index);}catch(error){failure=error;}
   completed++;options.onProgress(completed);
  }
 }
 await Promise.all(Array.from({length:Math.min(options.concurrency,rows.length)},()=>worker()));
 if(failure)throw failure;
 return results.filter((value):value is R=>value!==undefined);
}
