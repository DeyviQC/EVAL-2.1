import {parseCsv} from './bulk-import.js';

export type ImportTable={headers:string[];rows:string[][]};
export type ImportSheet={name:string;table:ImportTable};

/** Correct only the pending preview; never update an existing institutional account. */
export function correctImportDni(table:ImportTable,rowNumber:number,dni:string,type:'DNI'|'CE'='DNI'):ImportTable{
 if(!(type==='CE'?/^[A-Za-z0-9]{6,20}$/:/^\d{8}$/).test(dni))throw new Error(type==='CE'?'Indica de 6 a 20 letras o números.':'El DNI debe tener 8 dígitos.');
 const index=rowNumber-2;
 if(!Number.isInteger(index)||index<0||index>=table.rows.length)throw new Error('Fila no disponible.');
 const headers=table.headers.map(value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
 let column=headers.findIndex(value=>value.includes('dni')||value.includes('documento')&&!value.includes('tipo'));
 if(column<0&&headers.length>=2)column=0;
 if(column<0)throw new Error('No se encontró la columna DNI.');
 const userColumn=headers.findIndex(value=>value.includes('usuario')||value.includes('username')||value.includes('login'));
 const rows=table.rows.map(row=>[...row]);const row=rows[index]!;
 const previous=(row[column]??'').replace(/["']/g,'').trim();
 row[column]=dni;
 let typeColumn=headers.findIndex(value=>value.includes('tipo')&&value.includes('documento'));
 const nextHeaders=[...table.headers];
 if(typeColumn<0){typeColumn=nextHeaders.length;nextHeaders.push('TIPO_DOCUMENTO');for(const item of rows)item.push('DNI');}
 row[typeColumn]=type;
 if(userColumn>=0&&(row[userColumn]??'').replace(/["']/g,'').trim()===previous)row[userColumn]=dni;
 return {headers:nextHeaders,rows};
}

export function spreadsheetTable(data:unknown[][]):ImportTable{
 if(data.length>20001)throw new Error('La hoja supera el límite de 20.000 filas.');
 const rows=data.map(row=>row.map(cell=>cell===null||cell===undefined?'':cell instanceof Date?'':String(cell).trim()));
 const first=rows.findIndex(row=>row.some(Boolean));
 if(first<0)return {headers:[],rows:[]};
 // Keep blank rows so observations retain their position relative to the header.
 return {headers:rows[first]!,rows:rows.slice(first+1)};
}

async function readFileContent(file:File,preview?:(file:File)=>Promise<ImportSheet[]>):Promise<ImportSheet[]>{
 if(file.size>10*1024*1024)throw new Error('El archivo supera el límite de 10 MB.');
 if(/\.xlsx$/i.test(file.name)){
  if(!preview)throw new Error('El lector del servidor no está disponible. Actualiza la página.');
  return preview(file);
 }
 if(!/\.(csv|txt)$/i.test(file.name))throw new Error('Selecciona un archivo .xlsx o .csv. Para .xls, guárdalo primero como .xlsx.');
 const table=parseCsv(await file.text());
 if(table.rows.length>20000)throw new Error('El archivo supera el límite de 20.000 filas.');
 return [{name:'CSV',table}];
}

export async function readImportFile(file:File,preview?:(file:File)=>Promise<ImportSheet[]>):Promise<ImportSheet[]>{
 let timer:ReturnType<typeof setTimeout>;
 try{return await Promise.race([readFileContent(file,preview),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('La lectura superó 30 segundos. Comprueba la conexión al servidor local; no se ha importado ningún dato.')),30000);})]);}
 finally{clearTimeout(timer!);}
}
