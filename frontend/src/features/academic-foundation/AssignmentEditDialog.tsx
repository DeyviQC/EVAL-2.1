import {useEffect,useRef,useState,type FormEvent} from 'react';
import type {AcademicClient} from './api.js';
import type {assignmentRow} from './assignments.js';
import {ClassroomBoard} from './ClassroomBoard.js';
import {SearchablePersonSelect} from './SearchablePersonSelect.js';
import {useActionFeedback} from './ActionFeedback.js';
type Item={id:string;name:string;grade_id?:string};
export function AssignmentEditDialog({row,teachers,entries,grades,sections,client,onClose,onSaved}:{row:ReturnType<typeof assignmentRow>;teachers:Item[];entries:Item[];grades:Item[];sections:Item[];client:AcademicClient;onClose:()=>void;onSaved:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),writing=useRef(false);const feedback=useActionFeedback();
 const [grade,setGrade]=useState(row.grade_id),[section,setSection]=useState(row.section_id),[busy,setBusy]=useState(false),[error,setError]=useState(''),[blocked,setBlocked]=useState(false);
 useEffect(()=>{dialog.current?.showModal();},[]);
 async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();if(writing.current||blocked)return;const form=event.currentTarget;if(!form.reportValidity()||!grade||!section)return;writing.current=true;
  const data=new FormData(form);const input={teacher_id:String(data.get('teacher_id')),instructional_entry_id:String(data.get('entry')),grade_id:grade,section_id:section,effective_from:String(data.get('start')),expected:{teacher_id:row.teacher_id,instructional_entry_id:row.instructional_entry_id,grade_id:row.grade_id,section_id:row.section_id,effective_from:row.effective_from}};
  dialog.current?.close();
  const accepted=await feedback.confirm({title:'¿Guardar cambios de asignación?',message:`${teachers.find(item=>item.id===input.teacher_id)?.name??row.teacher_name}\n${entries.find(item=>item.id===input.instructional_entry_id)?.name}\n${grades.find(item=>item.id===grade)?.name} · ${sections.find(item=>item.id===section)?.name}\nInicio: ${input.effective_from}`});
  if(!accepted){writing.current=false;dialog.current?.showModal();return;}setBusy(true);
  try{await client.reviseAssignment(row.id,input);feedback.success('Asignación actualizada.');onSaved();}
  catch(caught){setError('No se confirmó el cambio. Consulta la asignación antes de volver a editar.');setBlocked(true);dialog.current?.showModal();}
  finally{writing.current=false;setBusy(false);}
 }
 return <dialog ref={dialog} className="vp-area-dialog" aria-labelledby="vp-edit-title" onCancel={event=>{event.preventDefault();if(!writing.current)onClose();}}><h3 id="vp-edit-title">Editar asignación</h3><form onSubmit={event=>void submit(event)}><fieldset disabled={busy||blocked}>
  <SearchablePersonSelect label="Docente" name="teacher_id" people={teachers} defaultValue={row.teacher_id}/>
  <label>Curso<select name="entry" required defaultValue={row.instructional_entry_id}>{entries.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
  <ClassroomBoard grades={grades} sections={sections} grade={grade} section={section} onChange={(g,s)=>{setGrade(g);setSection(s);}}/>
  <label>Inicio<input type="date" name="start" required defaultValue={row.effective_from}/></label></fieldset>{error&&<p role="alert">{error}</p>}<div className="vp-area-dialog-actions"><button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" disabled={busy||blocked}>Guardar cambios</button></div></form></dialog>;
}
