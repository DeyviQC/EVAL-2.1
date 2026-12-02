import type {AcademicClient} from './api.js';
import {AcademicApiError} from './api.js';
import {gradeKey,normalizeText,type ValidStudentRow} from './bulk-import.js';
import {supervisionOptions} from './supervision-navigation.js';

const sectionKey=(value:string)=>normalizeText(value).replace(/^(?:seccion|aula)\s+/,'').toUpperCase();
export function plannedImportClassrooms(rows:ValidStudentRow[]){
 const grades=new Map<string,string>(),sections=new Map<string,string>();
 for(const row of rows){if(row.newGrade)grades.set(gradeKey(row.gradeName!),row.gradeName!);if(row.newSection)sections.set(gradeKey(row.gradeName!)+':'+sectionKey(row.sectionName!),`${row.gradeName} · ${row.sectionName}`);}
 return {grades:[...grades.values()],sections:[...sections.values()]};
}

/** Provision only approved missing classrooms, then resolve real IDs before creating any account. */
export async function provisionImportClassrooms(client:AcademicClient,rows:ValidStudentRow[],periodId:string,onStep:(label:string)=>void){
 let snapshot=await supervisionOptions(client);
 if(!snapshot.periods.some(p=>p.id===periodId&&p.state==='active'))throw new Error('El período ya no está activo. Actualiza la vista previa.');
 const findGrade=(row:ValidStudentRow)=>snapshot.grades.filter(g=>gradeKey(g.name)===gradeKey(row.gradeName!));
 const findSection=(gradeId:string,row:ValidStudentRow)=>snapshot.sections.filter(s=>s.grade_id===gradeId&&sectionKey(s.name)===sectionKey(row.sectionName!));
 // Preflight every row before making the first catalog write.
 for(const row of rows){
  const matches=findGrade(row);
  if(matches.length>1||matches[0]?.is_active===false||!matches.length&&!row.newGrade)throw new Error('El catálogo de grados cambió. Actualiza la vista previa.');
  const sections=matches[0]?findSection(matches[0].id,row):[];
  if(sections.length>1||sections[0]?.is_active===false||!sections.length&&!row.newSection)throw new Error('El catálogo de secciones cambió. Actualiza la vista previa.');
 }
 const resolved:ValidStudentRow[]=[];
 for(const row of rows){
  let grade=findGrade(row)[0];
  if(!grade){
   onStep('Creando grado '+row.gradeName);
   try{const result=await client.createCatalog('grade',{name:row.gradeName!});grade={id:result.id,name:row.gradeName!,is_active:true};snapshot.grades.push(grade);}
   catch(error){if(!(error instanceof AcademicApiError)||error.category!=='duplicate_name')throw error;snapshot=await supervisionOptions(client);const matches=findGrade(row);if(matches.length!==1||!matches[0]?.is_active)throw error;grade=matches[0];}
  }
  let section=findSection(grade.id,row)[0];
  if(!section){
   onStep('Creando aula '+row.gradeName+' · '+row.sectionName);
   try{const result=await client.createCatalog('section',{name:row.sectionName!,grade_id:grade.id});section={id:result.id,name:row.sectionName!,grade_id:grade.id,is_active:true};snapshot.sections.push(section);}
   catch(error){if(!(error instanceof AcademicApiError)||error.category!=='duplicate_name')throw error;snapshot=await supervisionOptions(client);const matches=findSection(grade.id,row);if(matches.length!==1||!matches[0]?.is_active)throw error;section=matches[0];}
  }
  resolved.push({...row,gradeId:grade.id,gradeName:grade.name,sectionId:section.id,sectionName:section.name,newGrade:false,newSection:false});
 }
 return {rows:resolved,grades:snapshot.grades,sections:snapshot.sections};
}
