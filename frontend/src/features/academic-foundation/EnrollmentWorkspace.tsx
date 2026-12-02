import {ClassroomBoard} from './ClassroomBoard.js';
import {useActionFeedback} from './ActionFeedback.js';
import {useFormGate,validDateOrder,todayInLima} from './form-gates.js';
import {useVicePrincipalTask} from './VicePrincipalWorkspace.js';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {AcademicApiError,type AcademicClient} from './api.js';
import {catalogPage,periodPage,type CatalogRow} from './directory.js';
import {enrollmentPage,studentPage,type enrollmentRow,type studentRow} from './enrollments.js';
import type {period} from './contracts.js';
import {ClassroomFilters} from './ClassroomFilters.js';
import {SearchablePersonSelect} from './SearchablePersonSelect.js';
import type {DirectoryFilters} from './directory-filters.js';

type Enrollment=ReturnType<typeof enrollmentRow>;
type Student=ReturnType<typeof studentRow>;
type Period=ReturnType<typeof period>;
type Options={students:Student[];periods:Period[];grades:CatalogRow[];sections:CatalogRow[]};
type OptionKind=keyof Options;
const uncertainClients=new WeakSet<AcademicClient>();
const control='rounded-lg border border-eval-ink/30 px-3 py-2';

export function EnrollmentWorkspace({client,onExpired,initialStudent,onManagePeriods,onImportPending}:{client:AcademicClient;onExpired:()=>void;initialStudent?:{id:string;name:string}|null|undefined;onManagePeriods?:(()=>void)|undefined;onImportPending?:(()=>void)|undefined}){
  const actionFeedback=useActionFeedback();
  const task=useVicePrincipalTask();
  const [selectedRecord,setSelectedRecord]=useState<string|null>(null);
  useEffect(()=>{setSelectedRecord(null);setAction(null);},[task]);
  const [rows,setRows]=useState<Enrollment[]>([]);
  const [filters,setFilters]=useState<DirectoryFilters>({state:'active'});
  const scopeReady=!!(filters.academic_period_id&&filters.grade_id&&filters.section_id);
  const [cursor,setCursor]=useState<string|null>(null);
  const [options,setOptions]=useState<Options>({students:[],periods:[],grades:[],sections:[]});
  const [optionCursors,setOptionCursors]=useState<Record<OptionKind,string|null>>({students:null,periods:null,grades:null,sections:null});
  const [phase,setPhase]=useState<'loading'|'ready'|'error'>('loading');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [validation,setValidation]=useState('');
  const [optionNotice,setOptionNotice]=useState('');
  const [loadingOption,setLoadingOption]=useState<OptionKind|null>(null);
  const optionRequest=useRef(false);
  const [uncertain,setUncertain]=useState(()=>uncertainClients.has(client));
  const [grade,setGrade]=useState('');
  const [section,setSection]=useState('');
  const [createPeriod,setCreatePeriod]=useState(''),[startDate,setStartDate]=useState(''),[endDate,setEndDate]=useState('');
  const gate=useFormGate([grade,section,createPeriod,startDate,endDate,task]);
  useEffect(()=>{const current=options.periods.find(row=>row.state==='active');if(current)setCreatePeriod(prior=>prior||current.id);},[options.periods]);
  const [action,setAction]=useState<{row:Enrollment;kind:'close'|'transfer'}|null>(null);
  const actionDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(action&&!actionDialog.current?.open)actionDialog.current?.showModal();},[action]);
  const [destinationGrade,setDestinationGrade]=useState('');
  const [destinationSection,setDestinationSection]=useState('');
  const mounted=useRef(true);
  const generation=useRef(0);
  const writing=useRef(false);
  const feedback=useRef<HTMLParagraphElement>(null);

  function failed(error:unknown){
    if(error instanceof AcademicApiError){
      if(error.status===401||error.status===419){onExpired();return;}
      if(error.outcomeUnknown){uncertainClients.add(client);setUncertain(true);setMessage('No se pudo confirmar el resultado. No repitas la operación; verifica los registros con administración.');return;}
      setMessage(error.status===403?'No tienes permiso para administrar matrículas.':error.status===409?'La matrícula entra en conflicto con el estado actual. Consulta los registros.':error.status===422?'Revisa el estudiante, aula y fechas. El servidor rechazó la operación.':'No se pudo consultar o guardar la información. Vuelve a consultar.');
    }else setMessage('No se pudo validar la información recibida. Vuelve a consultar.');
  }
  async function load(after:string|null=null){
    const request=++generation.current;setPhase('loading');
    if(!scopeReady){setRows([]);setCursor(null);setPhase('ready');return;}
    try{
      const result=await client.enrollmentDirectory('enrollments',enrollmentPage,after,filters);
      if(!mounted.current||request!==generation.current)return;
      setRows(old=>after?[...old,...result.items]:result.items);setCursor(result.next_after);setPhase('ready');return result;
    }catch(error){if(mounted.current&&request===generation.current){setRows([]);setPhase('error');failed(error);}}
  }
  async function loadOption(kind:OptionKind,after:string|null=null){
    const result=kind==='students'?await client.enrollmentDirectory('enrollment-students',studentPage,after):
      kind==='periods'?await client.directory('periods',periodPage,after):
      await client.directory(kind==='grades'?'catalog/grade':'catalog/section',catalogPage(kind==='grades'?'grade':'section'),after);
    if(!mounted.current)return;
    setOptions(old=>({...old,[kind]:after?[...old[kind],...result.items]:result.items}));
    setOptionCursors(old=>({...old,[kind]:result.next_after}));
    return result;
  }
  async function loadMoreOptions(kind:OptionKind){
    const after=optionCursors[kind];
    if(busy||optionRequest.current||!after)return;
    optionRequest.current=true;setBusy(true);setLoadingOption(kind);setOptionNotice('Cargando más opciones…');
    try{
      const result=await loadOption(kind,after);if(!result||!mounted.current)return;
      const label=({students:'estudiantes',periods:'períodos',grades:'grados',sections:'secciones'})[kind];
      const notice=result.items.length?`Se cargaron ${result.items.length} ${label} más. Abre el selector correspondiente para verlos.`:`No hay más ${label} disponibles.`;
      setOptionNotice(notice);actionFeedback.success(notice);
    }catch(error){if(mounted.current){setOptionNotice('No se pudieron cargar las opciones. Vuelve a intentarlo.');failed(error);}}
    finally{optionRequest.current=false;if(mounted.current){setBusy(false);setLoadingOption(null);}}
  }
  async function refreshSelectedClassroom(){
    if(busy||!scopeReady)return;
    setBusy(true);setMessage('');
    try{const page=await load();if(page&&mounted.current)actionFeedback.success('Matrículas actualizadas correctamente.');}
    finally{if(mounted.current)setBusy(false);}
  }
  async function refresh(){
    setBusy(true);setMessage('');
    try{await Promise.all([load(),...(['students','periods','grades','sections'] as const).map(kind=>loadOption(kind))]);}
    catch(error){if(mounted.current){setPhase('error');failed(error);}}
    finally{if(mounted.current)setBusy(false);}
  }
  useEffect(()=>{mounted.current=true;void refresh();return()=>{mounted.current=false;generation.current++;};},[client]);
  useEffect(()=>{setAction(null);setSelectedRecord(null);setRows([]);setCursor(null);const timer=setTimeout(()=>void load(),200);return()=>{clearTimeout(timer);generation.current++;};},[filters]);
  useEffect(()=>{if(message)feedback.current?.focus();},[message]);
  async function mutate(operation:()=>Promise<unknown>){
    if(writing.current||uncertainClients.has(client))return;
    writing.current=true;if(!await actionFeedback.confirm({title:action?(action.kind==='close'?'¿Cancelar esta matrícula?':'¿Trasladar esta matrícula?'):'Confirmar matrícula',...(!action?{confirmLabel:'Confirmar matrícula'}:{}),message:action?'Se aplicará el cambio al registro de '+action.row.student_name+'. Se conservará su historial.':`Estudiante: ${[...(initialStudent?[initialStudent]:[]),...options.students].find(row=>row.id===String(new FormData(gate.form.current!).get('student_id')))?.name??''}\nPeríodo: ${options.periods.find(row=>row.id===createPeriod)?.name??''}\nAula: ${options.grades.find(row=>row.id===grade)?.name??''} · ${options.sections.find(row=>row.id===section)?.name??''}\nInicio: ${startDate}`,danger:!!action})){writing.current=false;return;}if(!mounted.current){writing.current=false;return;}setBusy(true);setMessage('');
    try{
      const result=await operation() as {id?:string;successor_id?:string};if(!mounted.current)return;actionFeedback.success('Operación confirmada correctamente.');setAction(null);
      const page=await load();if(!mounted.current)return;
      if(!page){setMessage('Operación confirmada. No se pudo actualizar el listado; vuelve a consultar los registros.');return;}
      const changedId=result.successor_id??result.id;
      if(changedId&&!page.items.some(row=>row.id===changedId)){
        const prior=(BigInt(changedId)-1n).toString();
        const changed=await client.enrollmentDirectory('enrollments',enrollmentPage,prior==='0'?null:prior,filters);
        if(!mounted.current)return;
        const row=changed.items.find(item=>item.id===changedId);
        if(row)setRows(old=>old.some(item=>item.id===row.id)?old:[...old,row]);
      }
      if(action)setMessage('Matrículas actualizadas.');
    }
    catch(error){if(mounted.current)failed(error);}
    finally{writing.current=false;if(mounted.current)setBusy(false);}
  }
  function create(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(disabled)return;const data=new FormData(event.currentTarget);
    const reason=!data.get('student_id')?'Selecciona una estudiante de la lista.':!options.periods.some(row=>row.id===createPeriod&&row.state==='active')?'Selecciona un período activo para matricular.':!grade||!section?'Selecciona el grado y la sección.':!validDateOrder(startDate,endDate)?'Indica una fecha de inicio válida.':'';
    if(reason){setValidation(reason);return;}setValidation('');if(!event.currentTarget.reportValidity())return;
    void mutate(()=>client.createEnrollment({student_id:String(data.get('student_id')),academic_period_id:String(data.get('academic_period_id')),grade_id:grade,section_id:section,effective_from:String(data.get('effective_from')),...(data.get('effective_until')?{effective_until:String(data.get('effective_until'))}:{})}));
  }
  async function confirm(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!action||disabled)return;if(action.kind==='transfer'&&action.row.grade_id===destinationGrade&&action.row.section_id===destinationSection){setMessage('Selecciona un aula de destino diferente.');return;}
    const selected=action;const data=new FormData(event.currentTarget);
    actionDialog.current?.close();
    await mutate(()=>selected.kind==='close'?client.closeEnrollment(selected.row.id,String(data.get('effective_until'))):client.transfer(selected.row.id,{grade_id:destinationGrade,section_id:destinationSection}));
    if(actionDialog.current?.isConnected&&!actionDialog.current.open)actionDialog.current.showModal();
  }
  const disabled=busy||uncertain||phase!=='ready';
  return <section aria-label="Gestión de matrículas" aria-busy={busy||phase==='loading'}>
    {onImportPending&&<button type="button" className={control} disabled={busy} onClick={onImportPending}>Pendientes de importación</button>}
    <h3 className="text-xl font-semibold">Estudiantes por aula</h3>
    {task!=='create'&&<p className="my-3">Consulta las estudiantes de un aula.</p>}
    {task!=='create'&&<ClassroomFilters value={filters} onChange={setFilters} periods={options.periods} grades={options.grades} sections={options.sections} disabled={busy}/>}
    {task!=='create'&&!scopeReady&&<p className="eval-scope-hint">Selecciona período, grado y sección para consultar un aula.</p>}
    {task!=='create'&&scopeReady&&<button className={control} disabled={busy||phase==='loading'} onClick={()=>void refreshSelectedClassroom()}>Actualizar matrículas</button>}
    {phase==='loading'&&<p role="status">Consultando matrículas…</p>}
    {message&&<p role="status" tabIndex={-1} ref={feedback} className="my-4 rounded-lg border p-3">{message}</p>}
    {uncertain&&<p role="alert">Operaciones suspendidas para evitar duplicados. Consulta los registros antes de continuar.</p>}
    {(task===null||task==='create')&&<form noValidate onInputCapture={()=>setValidation('')} className="vp-enrollment-form my-5" ref={gate.form} onInput={gate.inspect} onChange={gate.inspect} onSubmit={create} aria-label="Crear matrícula">
      <fieldset disabled={disabled} className="flex flex-wrap gap-4">
        <legend className="sr-only">Nueva matrícula</legend>
        <SearchablePersonSelect compact={task!==null} label="Estudiante" name="student_id" defaultValue={initialStudent?.id??''} people={initialStudent&&!options.students.some(row=>row.id===initialStudent.id)?[initialStudent,...options.students]:options.students} className={control}/>
        <label>Período<select aria-describedby="vp-enrollment-period-hint" aria-label="Período" name="academic_period_id" required className={control} value={createPeriod} onChange={event=>{setCreatePeriod(event.target.value);setGrade('');setSection('');setStartDate('');setEndDate('');}}><option value="">Selecciona un período activo</option>{options.periods.filter(row=>row.state==='active').map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        {!createPeriod&&<div id="vp-enrollment-period-hint" className="vp-field-hint" role="status">{options.periods.some(row=>row.state==='active')?'Elige el período de matrícula.':'No hay un período activo. Activa uno en Períodos.'}{onManagePeriods&&<button type="button" onClick={onManagePeriods}>Ir a períodos</button>}</div>}
        <ClassroomBoard grades={options.grades.filter(row=>row.is_active)} sections={options.sections.filter(row=>row.is_active)} grade={grade} section={section} disabled={disabled} onChange={(nextGrade,nextSection)=>{setGrade(nextGrade);setSection(nextSection);setStartDate('');setEndDate('');}}/>
        <label>Inicio<input name="effective_from" type="date" required disabled={!section} value={startDate} onChange={event=>setStartDate(event.target.value)} className={control}/></label>
        {task===null&&<label>Fin (opcional)<input name="effective_until" type="date" disabled={!startDate} min={startDate||undefined} value={endDate} onChange={event=>setEndDate(event.target.value)} className={control}/></label>}
        <div className="vp-enrollment-submit">{validation&&<p role="alert" className="vp-validation-error">{validation}</p>}<button type="submit" disabled={disabled} className={control}>{task===null?'Crear matrícula':'Confirmar'}</button></div>
      </fieldset>
    </form>}
    {(task===null||task==='create')&&<><div className="my-3 flex flex-wrap gap-3">{(['students','periods','grades','sections'] as const).map(kind=>optionCursors[kind]&&<button type="button" key={kind} className={control} disabled={busy} onClick={()=>void loadMoreOptions(kind)}>{loadingOption===kind?'Cargando…':'Mostrar más '+({students:'estudiantes en el selector',periods:'períodos',grades:'grados',sections:'secciones'})[kind]}</button>)}</div><p className="text-sm text-text-muted">{options.students.length} estudiantes disponibles en el selector.</p>{optionNotice&&<p role="status" aria-live="polite" className="vp-action-result">{optionNotice}</p>}</>}
    {task!=='create'&&scopeReady&&phase==='ready'&&<><p role="status">{rows.length} matrículas mostradas{cursor?' · Hay más resultados':''}.</p>{rows.length===0?<p>No hay matrículas que coincidan con esta aula y búsqueda.</p>:<div className="eval-directory-table"><table><caption>{filters.state==='history'?'Historial de matrículas':'Estudiantes con matrícula actual'}</caption><thead><tr><th scope="col">Estudiante</th><th scope="col">Aula</th><th scope="col">Estado</th><th scope="col">Fechas</th><th scope="col">Acciones</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><th scope="row">{row.student_name}</th><td>{row.grade_name} {row.section_name}</td><td>{({active:'Activa',transferred:'Trasladada',closed:'Cancelada'})[row.state]}</td><td>{row.effective_from}<small className="block">Fin: {row.effective_until??'Sin fecha de fin'}</small></td><td>{row.state==='active'?<div className="flex flex-wrap gap-2"><button className={control} disabled={disabled} onClick={()=>{setDestinationGrade(row.grade_id);setDestinationSection('');setAction({row,kind:'transfer'});}}>Trasladar</button><button className={control} disabled={disabled} onClick={()=>setAction({row,kind:'close'})}>Cancelar matrícula</button></div>:<span>Registro histórico</span>}</td></tr>)}</tbody></table></div>}</>}
    {action&&<dialog ref={actionDialog} className="vp-area-dialog" aria-labelledby="vp-enrollment-action-title" onCancel={event=>{event.preventDefault();if(!writing.current)setAction(null);}}>
      <h3 id="vp-enrollment-action-title">{action.kind==='close'?'Cancelar matrícula':'Trasladar estudiante'}</h3>
      <form onSubmit={event=>void confirm(event)} aria-label="Confirmar cambio de matrícula" className="my-5 rounded-xl border p-5">
      <fieldset disabled={disabled} className="flex flex-wrap gap-4"><legend className="mb-3 font-semibold">{action.kind==='close'?'Cancelar matrícula':'Traslado inmediato'}: {action.row.student_name}</legend>
        <p className="w-full">{action.kind==='close'?'La matrícula dejará de estar activa desde la fecha indicada. El registro se conserva en el historial.':'El traslado cierra el contexto actual y crea la matrícula de destino; no cambia las entregas anteriores.'}</p>
        {action.kind==='close'?<label>Fecha de cancelación<input name="effective_until" type="date" required defaultValue={todayInLima()} min={action.row.effective_from} max={todayInLima()} className={control}/></label>:<>
          <label>Grado de destino<select aria-label="Grado de destino" required className={control} value={destinationGrade} onChange={event=>{setDestinationGrade(event.target.value);setDestinationSection('');}}><option value="">Selecciona un grado</option>{options.grades.filter(row=>row.is_active).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <label>Sección de destino<select aria-label="Sección de destino" disabled={!destinationGrade} required className={control} value={destinationSection} onChange={event=>setDestinationSection(event.target.value)}><option value="">Selecciona una sección</option>{options.sections.filter(row=>row.is_active&&row.grade_id===destinationGrade).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        </>}
        <button type="submit" disabled={action.kind==='transfer'&&(!destinationSection||action.row.grade_id===destinationGrade&&action.row.section_id===destinationSection)} className={control}>Confirmar {action.kind==='close'?'cancelación':'traslado'}</button><button type="button" className={control} onClick={()=>setAction(null)}>Volver sin cambios</button>
      </fieldset>
    </form>
    {message&&<p role="alert">{message}</p>}
    </dialog>}
    {cursor&&<button className={control} disabled={busy} onClick={()=>void load(cursor)}>Cargar más matrículas</button>}
  </section>;
}
