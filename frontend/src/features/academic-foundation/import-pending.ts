import {normalizeText} from './bulk-import.js';
import type {ImportTable} from './import-file.js';
export const pendingHeaders=['DNI','NOMBRE','GRADO','SECCION','USUARIO','TIPO_DOCUMENTO'];
/** Keep roster fields only; never persist exported passwords. */
export function pendingTable(table:ImportTable):ImportTable{
 const headers=table.headers.map(normalizeText);
 function col(match:(value:string)=>boolean,fallback:number){const found=headers.findIndex(match);return found<0?fallback:found;}
 const columns=[col(h=>h.includes('dni')||h.includes('documento')&&!h.includes('tipo'),0),col(h=>h.includes('nombre')||h.includes('apellido')||h==='alumna'||h==='alumno'||h.includes('estudiante'),1),col(h=>h.includes('grado')||h.includes('año'),2),col(h=>h.includes('seccion')||h.includes('aula'),3),col(h=>h.includes('usuario')||h.includes('username')||h.includes('login'),-1),col(h=>h.includes('tipo')&&h.includes('documento'),-1)];
 return {headers:[...pendingHeaders],rows:table.rows.map(row=>columns.map((column,index)=>column<0?(index===5?'DNI':''):row[column]??''))};
}
export type PendingDraft={id:string;name:string;period_id:string|null;version:number;table:ImportTable};
export type PendingSummary={id:string;name:string;period_id:string|null;version:number;row_count:number;updated_at:string};
