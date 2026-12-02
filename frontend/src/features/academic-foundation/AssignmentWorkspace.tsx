import {AssignmentEditDialog} from './AssignmentEditDialog.js';
import {TeachingAreaBoard,type TeachingChoice} from './TeachingAreaBoard.js';
import {TeacherAccountPicker} from './TeacherAccountPicker.js';
import type {Account,AccountClient} from './accounts.js';
import {useActionFeedback} from './ActionFeedback.js';
import {useFormGate,validDateOrder,todayInLima} from './form-gates.js';
import {useVicePrincipalTask} from './VicePrincipalWorkspace.js';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {AcademicApiError,type AcademicClient} from './api.js';
import {assignmentPage,type assignmentRow} from './assignments.js';
import {studentPage,type studentRow} from './enrollments.js';
import {periodPage,catalogPage,type CatalogRow} from './directory.js';
import type {period} from './contracts.js';
import {ClassroomFilters} from './ClassroomFilters.js';
import {SearchablePersonSelect} from './SearchablePersonSelect.js';
import type {DirectoryFilters} from './directory-filters.js';
type Assignment=ReturnType<typeof assignmentRow>;
type Teacher=ReturnType<typeof studentRow>;
type Period=ReturnType<typeof period>;
type Options={teachers:Teacher[];periods:Period[];entries:CatalogRow[];grades:CatalogRow[];sections:CatalogRow[]};
type Kind=keyof Options;
const kinds:Kind[]=['teachers','periods','entries','grades','sections'];
const uncertainClients=new WeakSet<AcademicClient>();
const control='rounded-lg border border-eval-ink/30 px-3 py-2';
export function assignmentValidationMessage(teacherActive:boolean,period:Pick<Period,'state'|'start_on'|'end_on'>|undefined,count:number,start:string){
  if(!teacherActive)return 'Selecciona un docente activo.';
  if(!period)return 'Selecciona un período académico.';
  if(period.state==='closed')return 'El período está cerrado. Selecciona un período activo o planificado.';
  if(!count)return 'Selecciona un curso y confirma sus aulas.';
  if(!validDateOrder(start,''))return 'Indica la fecha de inicio.';
  if(start<period.start_on||start>period.end_on)return 'La fecha de inicio debe estar dentro del período académico.';
  return '';
}

export function AssignmentWorkspace({client,onExpired,accounts,onManagePeriods}:{client:AcademicClient;onExpired:()=>void;accounts?:AccountClient|undefined;onManagePeriods?:(()=>void)|undefined}){
  const [selectedTeacher,setSelectedTeacher]=useState<Account|null>(null);
  const actionFeedback=useActionFeedback();
  const task=useVicePrincipalTask();
  const [selectedRecord,setSelectedRecord]=useState<string|null>(null);
  const [editing,setEditing]=useState<Assignment|null>(null);
  useEffect(()=>{setSelectedRecord(null);setAction(null);},[task]);
  const [rows,setRows]=useState<Assignment[]>([]);
  const [filters,setFilters]=useState<DirectoryFilters>({});
  const scopeReady=!!(filters.academic_period_id&&filters.grade_id&&filters.section_id);
  const [cursor,setCursor]=useState<string|null>(null);
  const [options,setOptions]=useState<Options>({teachers:[],periods:[],entries:[],grades:[],sections:[]});
  const [cursors,setCursors]=useState<Record<Kind,string|null>>({teachers:null,periods:null,entries:null,grades:null,sections:null});
  const [phase,setPhase]=useState<'loading'|'ready'|'error'>('loading');
  const [busy,setBusy]=useState(false);
  const [uncertain,setUncertain]=useState(()=>uncertainClients.has(client));
  const [message,setMessage]=useState('');
  const [validation,setValidation]=useState('');
  const [savedChoices,setSavedChoices]=useState<{id:string;teacher:string;course:string;classroom:string}[]>([]);
  const [teachingChoices,setTeachingChoices]=useState<TeachingChoice[]>([]);
  const [grade,setGrade]=useState('');
  const [section,setSection]=useState('');
  const [createPeriod,setCreatePeriod]=useState(''),[startDate,setStartDate]=useState('');
  const gate=useFormGate([grade,section,createPeriod,startDate,task,selectedTeacher?.id,selectedTeacher?.active,teachingChoices.length]);
  const selectedPeriod=options.periods.find(row=>row.id===createPeriod);
  useEffect(()=>{if(selectedPeriod&&selectedPeriod.state!=='closed'&&!startDate){const today=todayInLima();setStartDate(today<selectedPeriod.start_on?selectedPeriod.start_on:today>selectedPeriod.end_on?selectedPeriod.end_on:today);}},[selectedPeriod,startDate]);
  const [action,setAction]=useState<{row:Assignment;kind:'activate'|'close'|'replace'}|null>(null);
  const mounted=useRef(true),generation=useRef(0),writing=useRef(false);
  const feedback=useRef<HTMLParagraphElement>(null);
  function failed(error:unknown){
    if(error instanceof AcademicApiError){
      if(error.status===401||error.status===419){onExpired();return;}
      if(error.outcomeUnknown){uncertainClients.add(client);setUncertain(true);setMessage('No se pudo confirmar el resultado. No repitas la operación; consulta los registros.');return;}
      setMessage(error.status===403?'No tienes permiso para organizar asignaciones.':error.status===409?'La operación entra en conflicto con el período, fechas o asignaciones existentes. Consulta los registros.':error.status===422?'Revisa el docente, aula y fechas. El servidor rechazó la operación.':'No se pudo consultar o guardar la información. Vuelve a consultar.');
    }else setMessage('No se pudo validar la respuesta del servidor. Vuelve a consultar.');
  }
  async function load(after:string|null=null){
    const request=++generation.current;setPhase('loading');
    if(!scopeReady){setRows([]);setCursor(null);setPhase('ready');return;}
    try{
      const page=await client.assignmentDirectory('assignments',assignmentPage,after,filters);
      if(!mounted.current||request!==generation.current)return;
      setRows(old=>after?[...old,...page.items]:page.items);setCursor(page.next_after);setPhase('ready');return page;
    }catch(error){if(mounted.current&&request===generation.current){setRows([]);setPhase('error');failed(error);}}
  }
  async function loadOption(kind:Kind,after:string|null=null){
    let next=after;
    const collected:(Teacher|Period|CatalogRow)[]=[];
    const seen=new Set<string>();
    do{
      const page=kind==='teachers'?await client.assignmentDirectory(kind,studentPage,next):
        kind==='periods'?await client.assignmentDirectory(kind,periodPage,next):
        await client.assignmentDirectory(kind,catalogPage(kind==='entries'?'entry':kind==='grades'?'grade':'section'),next);
      collected.push(...page.items);next=page.next_after;
      if(next){if(seen.has(next))throw Error('Repeated option cursor');seen.add(next);}
    }while(next&&mounted.current);
    if(!mounted.current)return;
    const available=collected.filter(row=>!('is_active' in row)||row.is_active);
    setOptions(old=>({...old,[kind]:after?[...old[kind],...available]:available}));setCursors(old=>({...old,[kind]:null}));
    if(kind==='periods'){const active=(collected as Period[]).find(row=>row.state==='active');if(active)setCreatePeriod(old=>old||active.id);}
  }
  async function refreshSelectedClassroom(){
    if(busy||!scopeReady)return;
    setBusy(true);setMessage('');
    try{const page=await load();if(page&&mounted.current)actionFeedback.success('Asignaciones actualizadas correctamente.');}
    finally{if(mounted.current)setBusy(false);}
  }
  async function refresh(){
    setBusy(true);setMessage('');
    try{await Promise.all([load(),...kinds.map(kind=>loadOption(kind))]);}
    catch(error){if(mounted.current){setPhase('error');failed(error);}}
    finally{if(mounted.current)setBusy(false);}
  }
  useEffect(()=>{mounted.current=true;void refresh();return()=>{mounted.current=false;generation.current++;};},[client]);
  useEffect(()=>{setAction(null);setSelectedRecord(null);setRows([]);setCursor(null);const timer=setTimeout(()=>void load(),200);return()=>{clearTimeout(timer);generation.current++;};},[filters]);
  useEffect(()=>{if(message)feedback.current?.focus();},[message]);
  async function mutate(operation:()=>Promise<unknown>){
    if(writing.current||uncertainClients.has(client))return;
    writing.current=true;if(!await actionFeedback.confirm({title:action?({activate:'¿Activar esta asignación docente?',close:'¿Cerrar esta asignación docente?',replace:'¿Reemplazar esta asignación docente?'})[action.kind]:'Confirmar asignación',...(!action?{confirmLabel:'Confirmar asignación'}:{}),message:action?'Se aplicará el cambio al registro de '+action.row.teacher_name+'. Se conservará su historial.':`Docente: ${selectedTeacher?.name??options.teachers.find(row=>row.id===String(new FormData(gate.form.current!).get('teacher_id')))?.name??''}\nPeríodo: ${options.periods.find(row=>row.id===createPeriod)?.name??''}\n${teachingChoices.map(choice=>(options.entries.find(row=>row.id===choice.entry)?.name??'')+' — '+(options.grades.find(row=>row.id===choice.grade)?.name??'')+' '+(options.sections.find(row=>row.id===choice.section)?.name??'')).join('\n')}\nInicio: ${startDate}.\n${teachingChoices.length} asignaciones · Planificadas.`,danger:!!action})){writing.current=false;return;}if(!mounted.current){writing.current=false;return;}setBusy(true);setMessage('');
    try{
      const result=await operation() as {id?:string;successor_id?:string};if(!mounted.current)return;actionFeedback.success('Operación confirmada correctamente.');setAction(null);
      const page=await load();if(!mounted.current)return;
      if(!page){setMessage('Operación confirmada. No se pudo actualizar el listado; vuelve a consultar.');return;}
      const changedId=result.successor_id??result.id;
      if(changedId&&!page.items.some(row=>row.id===changedId)){
        const prior=(BigInt(changedId)-1n).toString();const changed=await client.assignmentDirectory('assignments',assignmentPage,prior==='0'?null:prior,filters);
        if(!mounted.current)return;const row=changed.items.find(item=>item.id===changedId);if(row)setRows(old=>old.some(item=>item.id===row.id)?old:[...old,row]);
      }
      setMessage('Operación confirmada. Asignaciones actualizadas.');
    }catch(error){if(mounted.current)failed(error);}
    finally{writing.current=false;if(mounted.current)setBusy(false);}
  }
  function create(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(disabled)return;const data=new FormData(event.currentTarget);
    const reason=assignmentValidationMessage(accounts?selectedTeacher?.active===true:!!data.get('teacher_id'),selectedPeriod,teachingChoices.length,startDate);
    if(reason){setValidation(reason);return;}setValidation('');
    if(!event.currentTarget.reportValidity())return;
    void mutate(async()=>{
      let saved=0;
      for(const choice of teachingChoices){
        try{const result=await client.planAssignment({teacher_id:selectedTeacher?.id??String(data.get('teacher_id')),academic_period_id:createPeriod,instructional_entry_id:choice.entry,grade_id:choice.grade,section_id:choice.section,effective_from:startDate});saved++;setSavedChoices(old=>[...old,{id:result.id,teacher:selectedTeacher?.name??options.teachers.find(row=>row.id===String(data.get('teacher_id')))?.name??'Docente',course:options.entries.find(row=>row.id===choice.entry)?.name??'',classroom:(options.grades.find(row=>row.id===choice.grade)?.name??'')+' · '+(options.sections.find(row=>row.id===choice.section)?.name??'')}]);setTeachingChoices(old=>old.filter(row=>row!==choice));}
        catch(error){setMessage(`Se guardaron ${saved} asignaciones. Las restantes siguen seleccionadas; revisa el listado antes de continuar.`);throw error;}
      }
      return {};
    });
  }
  function confirm(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!action||disabled)return;const selected=action;const data=new FormData(event.currentTarget);
    void mutate(()=>selected.kind==='activate'?client.activateAssignment(selected.row.id):selected.kind==='close'?client.closeAssignment(selected.row.id,String(data.get('effective_until'))):client.replaceTeacher(selected.row.id,String(data.get('teacher_id'))));
  }
  const disabled=busy||uncertain||phase!=='ready';
  async function savedRecord(id:string){
    const prior=(BigInt(id)-1n).toString();
    const page=await client.assignmentDirectory('assignments',assignmentPage,prior==='0'?null:prior);
    const row=page.items.find(item=>item.id===id);
    if(!row)throw Error('Assignment unavailable');
    return row;
  }
  async function editSaved(id:string){
    if(disabled)return;setBusy(true);setMessage('');
    try{const row=await savedRecord(id);if(row.state!=='planned'||row.period_state==='closed'){setMessage('Esta asignación ya no se puede editar. Consulta su estado en Docentes por aula.');return;}setEditing(row);}
    catch(error){failed(error);}finally{setBusy(false);}
  }
  async function edited(){
    const id=editing?.id;setEditing(null);if(!id)return;
    setBusy(true);
    try{const row=await savedRecord(id);setSavedChoices(old=>old.map(item=>item.id===id?{id:row.id,teacher:row.teacher_name,course:row.entry_name,classroom:row.grade_name+' · '+row.section_name}:item));setRows(old=>old.map(item=>item.id===id?row:item));}
    catch{setMessage('Cambios guardados. Actualiza el listado para consultar el resultado.');}finally{setBusy(false);}
  }
  return <section aria-label="Gestión de asignaciones" aria-busy={busy||phase==='loading'}>
    {editing&&<AssignmentEditDialog row={editing} client={client} teachers={options.teachers} entries={options.entries} grades={options.grades} sections={options.sections} onClose={()=>setEditing(null)} onSaved={()=>void edited()}/>}
    <h3 className="text-xl font-semibold">Organización docente</h3>
    {savedChoices.length>0&&<section className="vp-saved-assignments" aria-label="Asignaciones guardadas"><h4>Asignaciones guardadas</h4><div className="eval-directory-table"><table><thead><tr><th>Docente</th><th>Curso</th><th>Aula</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{savedChoices.map(row=><tr key={row.id}><td>{row.teacher}</td><td>{row.course}</td><td>{row.classroom}</td><td>Planificada</td><td><button type="button" disabled={disabled} onClick={()=>void editSaved(row.id)}>Editar</button></td></tr>)}</tbody></table></div></section>}
    {task!=='create'&&<ClassroomFilters value={filters} onChange={setFilters} periods={options.periods} grades={options.grades} sections={options.sections} teachers={options.teachers} entries={options.entries} disabled={busy}/>}
    {task!=='create'&&!scopeReady&&<p className="eval-scope-hint">Selecciona período, grado y sección para consultar las asignaciones del aula.</p>}
    {task!=='create'&&scopeReady&&<button className={control} disabled={busy||phase==='loading'} onClick={()=>void refreshSelectedClassroom()}>Actualizar asignaciones</button>}
    {phase==='loading'&&<p role="status">Consultando asignaciones…</p>}
    {message&&<p role="status" tabIndex={-1} ref={feedback} className="my-4 rounded-lg border p-3">{message}</p>}
    {uncertain&&<p role="alert">Operaciones suspendidas para evitar duplicados. Verifica los registros antes de continuar.</p>}
    {(task===null||task==='create')&&<form noValidate onInputCapture={()=>setValidation('')} ref={gate.form} onInput={gate.inspect} onChange={gate.inspect} onSubmit={create} aria-label="Planificar asignación" className="my-5 rounded-xl border p-5">
      <fieldset disabled={disabled} className="flex flex-wrap gap-4"><legend className="sr-only">Asignaciones docentes</legend>
        {accounts?<TeacherAccountPicker client={accounts} onExpired={onExpired} onSelect={setSelectedTeacher} disabled={disabled}/>:<SearchablePersonSelect label="Docente" name="teacher_id" people={options.teachers} className={control}/>}
        <label>Período <select aria-describedby="vp-assignment-period-hint" aria-label="Período" name="academic_period_id" required className={control} value={createPeriod} onChange={event=>{setCreatePeriod(event.target.value);setTeachingChoices([]);setGrade('');setSection('');setStartDate('');}}><option value="">Selecciona un período</option>{options.periods.map(row=><option key={row.id} value={row.id}>{row.name} ({({active:'activo',planned:'planificado',closed:'cerrado'})[row.state]})</option>)}</select></label>
        {!createPeriod&&<div id="vp-assignment-period-hint" className="vp-field-hint" role="status">{options.periods.length?'Elige un período antes de confirmar.':'No hay un período activo o planificado.'}{onManagePeriods&&<button type="button" onClick={onManagePeriods}>Ir a períodos</button>}</div>}
        <TeachingAreaBoard entries={options.entries} grades={options.grades} sections={options.sections} value={teachingChoices} onChange={setTeachingChoices} disabled={disabled}/>
        <label>Inicio <input name="effective_from" type="date" required min={options.periods.find(row=>row.id===createPeriod)?.start_on} max={options.periods.find(row=>row.id===createPeriod)?.end_on} disabled={!teachingChoices.length} value={startDate} onChange={event=>setStartDate(event.target.value)} className={control}/></label>
        <div className="vp-assignment-submit">{validation&&<p role="alert" className="vp-validation-error">{validation}</p>}<button type="submit" disabled={disabled} className={control}>{busy?'Guardando…':'Confirmar'}</button></div>
      </fieldset>
    </form>}
    <div className="my-3 flex flex-wrap gap-3">{kinds.map(kind=>cursors[kind]&&<button key={kind} className={control} disabled={busy} onClick={()=>{setBusy(true);void loadOption(kind,cursors[kind]).catch(failed).finally(()=>setBusy(false));}}>Cargar más {({teachers:'docentes',periods:'períodos',entries:'materias y áreas',grades:'grados',sections:'secciones'})[kind]}</button>)}</div>
    {task!=='create'&&selectedRecord&&<button type="button" onClick={()=>{setSelectedRecord(null);setAction(null);}}>← Volver al listado</button>}
    {task!=='create'&&scopeReady&&phase==='ready'&&<><p role="status">{rows.length} asignaciones mostradas{cursor?' · Hay más resultados':''}.</p>{rows.length===0?<p>No hay asignaciones que coincidan con los filtros de esta aula.</p>:<div className="eval-directory-table"><table><caption>Asignaciones docentes del aula</caption><thead><tr><th scope="col">Docente</th><th scope="col">Área o materia</th><th scope="col">Aula</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead><tbody>{rows.filter(row=>task===null||!selectedRecord||row.id===selectedRecord).map(row=><tr key={row.id}><th scope="row">{row.teacher_name}</th><td>{row.entry_name}{row.replaces_assignment_id&&<small className="block">Reemplazo con historial conservado</small>}</td><td>{row.grade_name} {row.section_name}</td><td>{({planned:'Planificada',active:'Activa',closed:'Cerrada'})[row.state]}<small className="block">Desde {row.effective_from}</small><small className="block">Fin: {row.effective_until??'Sin fecha de fin'}</small></td><td>{task!==null&&!selectedRecord?<button type="button" onClick={()=>setSelectedRecord(row.id)}>Ver asignación →</button>:<div className="flex flex-wrap gap-2">
        {row.state==='planned'&&row.period_state!=='closed'&&<button type="button" disabled={disabled} onClick={()=>setEditing(row)}>Editar asignación</button>}{row.state==='planned'&&row.period_state==='active'&&<button className={control} disabled={disabled} onClick={()=>setAction({row,kind:'activate'})}>Activar asignación</button>}
        {row.state==='active'&&<><button className={control} disabled={disabled} onClick={()=>setAction({row,kind:'close'})}>Cerrar asignación</button>{row.period_state==='active'&&<button className={control} disabled={disabled} onClick={()=>setAction({row,kind:'replace'})}>Reemplazar docente</button>}</>}
      </div>}</td></tr>)}</tbody></table></div>}</>}
    {action&&<form onSubmit={confirm} aria-label="Confirmar cambio de asignación" className="my-5 rounded-xl border p-5">
      <fieldset disabled={disabled} className="flex flex-wrap gap-4"><legend className="mb-3 font-semibold">{({activate:'Activar asignación',close:'Cerrar asignación',replace:'Reemplazar docente'})[action.kind]}: {action.row.teacher_name}</legend>
        <p className="w-full">{action.kind==='replace'?'El reemplazo se aplica al confirmar el servidor y conserva la autoría anterior.':action.kind==='close'?'El cierre conserva la asignación y sus recursos históricos.':'El servidor comprobará el período, fechas y conflictos antes de activar.'}</p>
        {action.kind==='close'&&<label>Fecha de cierre <input name="effective_until" type="date" required min={action.row.effective_from} max={todayInLima()} className={control}/></label>}
        {action.kind==='replace'&&<SearchablePersonSelect label="Nuevo docente" name="teacher_id" people={options.teachers} excludedId={action.row.teacher_id} className={control}/>}
        <button type="submit" className={control}>Confirmar {({activate:'activación',close:'cierre',replace:'reemplazo'})[action.kind]}</button><button type="button" className={control} onClick={()=>setAction(null)}>Cancelar</button>
      </fieldset>
    </form>}
    {cursor&&<button className={control} disabled={busy} onClick={()=>void load(cursor)}>Cargar más asignaciones</button>}
  </section>;
}
