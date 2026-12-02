import {runImportQueue} from './import-queue.js';
import {enrollmentPage} from './enrollments.js';
import {pendingTable,type PendingDraft,type PendingSummary} from './import-pending.js';
import {plannedImportClassrooms,provisionImportClassrooms} from './import-classrooms.js';
import {useActionFeedback} from './ActionFeedback.js';
import {correctImportDni,readImportFile,type ImportSheet,type ImportTable} from './import-file.js';
import {AccountError} from './accounts.js';
import {AcademicApiError} from './api.js';
import {supervisionOptions} from './supervision-navigation.js';
import { useState, useEffect, useRef, type ChangeEvent } from 'react';
import { Download, FileSpreadsheet, GraduationCap, Printer, Users } from 'lucide-react';
import type { AccountClient } from './accounts.js';
import type { AcademicClient } from './api.js';
import {
  validateStudentImport,
  validateTeacherImport,
  generateStudentCsvTemplate,
  generateTeacherCsvTemplate,
  exportCredentialsCsv,
  downloadFile,
  type ValidStudentRow,
  type ValidTeacherRow,
  type ImportError,
  type ImportedCredential,
} from './bulk-import.js';
import type {CatalogRow} from './directory.js';

const button =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface hover:bg-surface-2 text-text px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

type Props = {
  client: AccountClient;
  academic?: AcademicClient | undefined;
  onExpired: () => void;
  onComplete?: () => void;
};

const uncertainImports=new WeakSet<AccountClient>();
export function BulkImportWorkspace({ client, academic, onExpired }: Props) {
  const feedback=useActionFeedback();
  const writing=useRef(false);
  const halt=useRef<'user'|'unknown'|null>(null);
  const [stopping,setStopping]=useState(false);
  const [blocked,setBlocked]=useState(()=>uncertainImports.has(client)),[catalogReady,setCatalogReady]=useState(false);
  const [importType, setImportType] = useState<'student' | 'teacher'>('student');
  const [fileName, setFileName] = useState('');
  const [sheets,setSheets]=useState<ImportSheet[]>([]),[sheetIndex,setSheetIndex]=useState(0),[reading,setReading]=useState(false);
  const fileRequest=useRef(0);
  const table=sheets[sheetIndex]?.table;
  const [grades, setGrades] = useState<CatalogRow[]>([]);
  const [sections, setSections] = useState<CatalogRow[]>([]);
  const [activePeriodId, setActivePeriodId] = useState<string | null>(null);
  const [activePeriodName, setActivePeriodName] = useState('');

  const [validationErrors, setValidationErrors] = useState<ImportError[]>([]);
  const [validStudents, setValidStudents] = useState<ValidStudentRow[]>([]);
  const [validTeachers, setValidTeachers] = useState<ValidTeacherRow[]>([]);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [results, setResults] = useState<ImportedCredential[] | null>(null);
  const [generalNotice, setGeneralNotice] = useState('');
  const [dniEdit,setDniEdit]=useState<{row:number;value:string;type:'DNI'|'CE'}|null>(null);
  const savedDrafts=useRef(new Map<number,PendingDraft>());
  const [pending,setPending]=useState<PendingSummary[]>([]),[saving,setSaving]=useState(false);
  const selectedDraft=savedDrafts.current.get(sheetIndex);
  const wrongPeriod=Boolean(selectedDraft?.period_id&&selectedDraft.period_id!==activePeriodId);
  async function refreshPending(){try{setPending(await client.pendingDrafts());}catch{setGeneralNotice('No se pudieron consultar las cargas pendientes.');}}
  useEffect(()=>{void refreshPending();},[client]);
  async function storeDraft(index:number,next:ImportTable){const draft=savedDrafts.current.get(index);if(!draft)return;const saved=await client.savePendingDraft({...draft,table:pendingTable(next)});savedDrafts.current.set(index,saved);}
  async function openPending(id:string){if(processing||reading||saving)return;setSaving(true);try{const draft=await client.pendingDraft(id);savedDrafts.current=new Map([[0,draft]]);setImportType('student');setSheets([{name:draft.name,table:draft.table}]);setSheetIndex(0);setResults(null);setFileName(draft.name);setGeneralNotice(draft.period_id&&draft.period_id!==activePeriodId?'Esta carga pertenece a otro período. No se importará en el período actual.':'Carga pendiente recuperada.');}catch{setGeneralNotice('No se pudo abrir la carga pendiente.');}finally{setSaving(false);}}
  const [dniError,setDniError]=useState('');
  const dniDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(dniEdit&&!dniDialog.current?.open)dniDialog.current?.showModal();},[dniEdit]);
  const [provisionStep,setProvisionStep]=useState('');
  const classroomPlan=plannedImportClassrooms(validStudents);

  // Cargar catálogo de grados, secciones y periodo activo para validar y matricular
  useEffect(() => {
    let active = true;
    if (!academic) return;

    void supervisionOptions(academic).then(data=>{if(!active)return;const period=data.periods.find(row=>row.state==='active');setGrades(data.grades);setSections(data.sections);setActivePeriodId(period?.id??null);setActivePeriodName(period?.name??'');setCatalogReady(true);}).catch(error=>{if(!active)return;setCatalogReady(false);setGeneralNotice('No se pudo comprobar el catálogo. No se importarán estudiantes hasta cargarlo correctamente.');if(error instanceof AcademicApiError&&[401,419].includes(error.status??0))onExpired();});

    return () => {
      active = false;
    };
  }, [academic]);

  useEffect(()=>{if(table)runValidation(table,importType);},[table,importType,grades,sections,catalogReady]);
  useEffect(()=>()=>{fileRequest.current++;},[]);
  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setDniEdit(null);setDniError('');
    setResults(null);
    setGeneralNotice('');
    const request=++fileRequest.current;setReading(true);setSheets([]);setSheetIndex(0);setValidStudents([]);setValidTeachers([]);setValidationErrors([]);
    try{const loaded=await readImportFile(file,client.previewXlsx);if(request===fileRequest.current){
      savedDrafts.current=new Map();
      if(importType==='student')for(let index=0;index<loaded.length;index++){const sheet=loaded[index]!;const draft=await client.savePendingDraft({id:crypto.randomUUID().replaceAll('-',''),name:(file.name+' · '+sheet.name).slice(0,255),period_id:activePeriodId,version:0,table:pendingTable(sheet.table)});savedDrafts.current.set(index,draft);}
      setSheets(loaded);await refreshPending();
    }}
    catch(error){if(error instanceof AccountError&&[401,419].includes(error.status??0))onExpired();if(request===fileRequest.current)setGeneralNotice(error instanceof AccountError?(error.category==='xlsx_limit_exceeded'?'El Excel supera los límites: 20.000 filas, 100 columnas o 20 hojas.':error.category==='preview_timeout'?'El servidor no respondió a tiempo. No se ha importado ningún dato.':'No se pudo leer el Excel en el servidor. Verifica que sea .xlsx, sin contraseña, y vuelve a seleccionarlo.'):error instanceof Error&&/límite|Selecciona|30 segundos|lector del servidor/.test(error.message)?error.message:'No se pudo leer el archivo. Comprueba que sea un Excel .xlsx válido, sin contraseña, o un CSV UTF-8.');}
    finally{if(request===fileRequest.current)setReading(false);}
  }

  function runValidation(table: ImportTable, type: 'student' | 'teacher') {
    const { headers, rows } = table;
    if (rows.length === 0) {
      setGeneralNotice('El archivo seleccionado está vacío o no contiene filas con datos.');
      setValidationErrors([]);
      setValidStudents([]);
      setValidTeachers([]);
      return;
    }

    if (type === 'student') {
      const res = validateStudentImport(headers, rows, grades, sections, true);
      setValidationErrors(res.errors);
      setValidStudents(res.valid);
      setValidTeachers([]);
    } else {
      const res = validateTeacherImport(headers, rows);
      setValidationErrors(res.errors);
      setValidTeachers(res.valid);
      setValidStudents([]);
    }
  }

  function switchType(next: 'student' | 'teacher') {
    setDniEdit(null);setDniError('');
    setImportType(next);
    setResults(null);
    setGeneralNotice('');
    if (table) {
      runValidation(table, next);
    }
  }

  async function executeImport() {
    const isStudent = importType === 'student';
    const total = isStudent ? validStudents.length : validTeachers.length;
    if(total===0||reading||saving||wrongPeriod||writing.current||blocked||isStudent&&(!catalogReady||!activePeriodId||!academic))return;writing.current=true;
    if(!await feedback.confirm({title:'¿Importar '+total+' cuentas?',message:'Se crearán las filas válidas revisadas.'+(isStudent?` Se crearán ${classroomPlan.grades.length} grados y ${classroomPlan.sections.length} secciones que faltan. Se matricularán en ${activePeriodName} según su grado y sección.`:'')})){writing.current=false;return;}

    halt.current=null;setStopping(false);setProcessing(true);
    setProgress({ current: 0, total });
    setGeneralNotice('');

    const today = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const stopUncertain=(notice:string)=>{halt.current='unknown';uncertainImports.add(client);setBlocked(true);setGeneralNotice(notice);};
    try {
      let rows:(ValidStudentRow|ValidTeacherRow)[]=isStudent?validStudents:validTeachers;
      if(isStudent){const draft=savedDrafts.current.get(sheetIndex);if(draft&&!draft.period_id){const bound=await client.savePendingDraft({...draft,period_id:activePeriodId});savedDrafts.current.set(sheetIndex,bound);}}
      if(isStudent){
        const provisioned=await provisionImportClassrooms(academic!,validStudents,activePeriodId!,setProvisionStep);
        setGrades(provisioned.grades);setSections(provisioned.sections);rows=provisioned.rows;
      }
      setProvisionStep('Registrando cuentas'+(isStudent?' y matrículas':'')+'…');
      const createdCredentials=await runImportQueue(rows,async row=>{
        const student=row as ValidStudentRow;
        const result:ImportedCredential={name:row.name,username:row.username,password:'',role:isStudent?'student':'teacher',...(isStudent?{gradeName:student.gradeName,sectionName:student.sectionName,enrollmentStatus:'skipped' as const}:{})};
        let account:{id:string;password?:string};
        try{account=await client.create(row.name,row.username,isStudent?'student':'teacher');result.password=account.password??(isStudent?row.dni:'');result.accountStatus='created';}
        catch(error){
          if(isStudent&&error instanceof AccountError&&error.category==='username_unavailable'){
            try{
              const found=(await client.directory(row.username)).items.filter(item=>item.username===row.username&&item.role==='student'&&item.active&&item.name===row.name);
              if(found.length!==1)throw new Error('Account identity mismatch');
              account={id:found[0]!.id};result.accountStatus='existing';
              let after:string|null=null;let enrolled=false,conflict=false;
              do{const page:ReturnType<typeof enrollmentPage>=await academic!.enrollmentDirectory('enrollments',enrollmentPage,after,{academic_period_id:activePeriodId!,state:'active',search:row.name.slice(0,100)});for(const item of page.items)if(item.student_id===account.id){if(item.grade_id===student.gradeId&&item.section_id===student.sectionId)enrolled=true;else conflict=true;}after=page.next_after;}while(after);
              if(conflict){result.error='Ya tiene matrícula en otra aula. Revisa Matrículas; no se trasladó automáticamente.';return result;}
              if(enrolled){result.enrollmentStatus='enrolled';return result;}
            }catch{result.accountStatus='failed';result.error='El usuario existe. No se pudo verificar que corresponde a esta estudiante y aula.';return result;}
          }else{
          result.accountStatus=error instanceof AccountError&&error.uncertain?'unknown':'failed';
          result.error=error instanceof AccountError&&error.category==='username_unavailable'?'El usuario ya existe. No se modificó su cuenta.':'No se pudo confirmar la creación de esta cuenta.';
          if(error instanceof AccountError&&(error.uncertain||[401,419,403].includes(error.status??0))){stopUncertain('Importación detenida. Revisa las cuentas no confirmadas antes de repetir la carga.');if([401,419].includes(error.status??0))onExpired();}
          return result;
          }
        }
        if(isStudent){
          if(halt.current==='unknown'){result.error='Cuenta creada; matrícula pendiente de revisar.';return result;}
          try{await academic!.createEnrollment({student_id:account.id,academic_period_id:activePeriodId!,grade_id:student.gradeId!,section_id:student.sectionId!,effective_from:today,effective_until:null});result.enrollmentStatus='enrolled';}
          catch(error){result.enrollmentStatus='failed';result.error='Cuenta creada; no se confirmó su matrícula.';if(error instanceof AcademicApiError&&(error.outcomeUnknown||[401,419,403].includes(error.status??0))){stopUncertain('Importación detenida. Conserva las credenciales y revisa las matrículas no confirmadas.');if([401,419].includes(error.status??0))onExpired();}}
        }
        return result;
      },{concurrency:3,stopped:()=>halt.current!==null,onProgress:current=>setProgress({current,total})});
      setResults(createdCredentials);
      if(isStudent&&table&&savedDrafts.current.has(sheetIndex)){
        const completed=new Set(createdCredentials.filter(row=>['created','existing'].includes(row.accountStatus??'')&&row.enrollmentStatus==='enrolled').map(row=>row.username));
        const completedRows=new Set(validStudents.filter(row=>completed.has(row.username)).map(row=>row.row-2));
        try{await storeDraft(sheetIndex,{headers:table.headers,rows:table.rows.filter((_,index)=>!completedRows.has(index))});await refreshPending();}catch{setGeneralNotice('Las cuentas procesadas se conservaron, pero no se pudo actualizar Pendientes. Descarga los resultados. Al reabrir, se verificarán las cuentas existentes.');}
      }
      if(halt.current==='user')setGeneralNotice('Carga detenida. Las filas en curso finalizaron; descarga los resultados antes de continuar.');
      else if(!uncertainImports.has(client))feedback.success('Procesamiento terminado. Revisa el resultado de cada fila.');
    }catch(error){
      if(error instanceof AcademicApiError&&error.outcomeUnknown)stopUncertain('No se confirmó la creación de un aula. Revisa Catálogo antes de repetir la carga.');
      else{setGeneralNotice(error instanceof Error&&!(error instanceof AcademicApiError)?error.message:'No se pudieron preparar las aulas. Actualiza la vista previa antes de continuar.');if(error instanceof AcademicApiError&&[401,419].includes(error.status??0))onExpired();}
    }finally{writing.current=false;setProcessing(false);setProvisionStep('');setProgress(null);}
  }

  const validCount = importType === 'student' ? validStudents.length : validTeachers.length;

  return (
    <section className="space-y-6" aria-label="Carga masiva institucional" aria-busy={processing||reading}>
      {dniEdit&&<dialog ref={dniDialog} className="vp-area-dialog" aria-labelledby="import-dni-title" onCancel={()=>setDniEdit(null)}>
        <h3 id="import-dni-title">Corregir documento · fila {dniEdit.row}</h3>
        <p>Se corregirá la vista previa antes de importar.</p>
        <label>Tipo de documento<select value={dniEdit.type} onChange={event=>setDniEdit({...dniEdit,type:event.target.value as 'DNI'|'CE'})}><option value="DNI">DNI</option><option value="CE">Carné de extranjería</option></select></label>
        <label>Número de documento<input autoFocus maxLength={dniEdit.type==='DNI'?8:20} value={dniEdit.value} onChange={event=>setDniEdit({...dniEdit,value:event.target.value})}/></label>
        {dniError&&<p role="alert">{dniError}</p>}
        <div className="flex justify-end gap-3 mt-4"><button type="button" className={button} disabled={saving} onClick={()=>setDniEdit(null)}>Cancelar</button><button type="button" className={button} disabled={processing||reading||saving||blocked} onClick={async()=>{
          if(!table)return;
          setSaving(true);try{const corrected=correctImportDni(table,dniEdit.row,dniEdit.value,dniEdit.type);await storeDraft(sheetIndex,corrected);setSheets(current=>current.map((sheet,index)=>index===sheetIndex?{...sheet,table:corrected}:sheet));setDniEdit(null);setDniError('');await refreshPending();}catch{setDniError('No se guardó la corrección. Revisa el documento y la conexión.');}finally{setSaving(false);}
        }}>Guardar corrección</button></div>
      </dialog>}
      {blocked&&<p role="alert">Importación bloqueada para evitar duplicados. Revisa las cuentas y matrículas afectadas antes de continuar.</p>}
      {importType==='student'&&<section aria-label="Cargas pendientes de estudiantes" className="rounded-xl border border-primary/30 bg-surface p-4 space-y-3"><h3>Pendientes</h3><p>Guardados en el servidor. Abre una carga para corregirla y confirmar las filas válidas.</p><button type="button" className={button} disabled={processing||saving||reading} onClick={()=>void refreshPending()}>Actualizar pendientes</button>{pending.map(draft=><div key={draft.id} className="flex items-center justify-between gap-3 border-b border-border py-2"><span>{draft.name} · {draft.row_count} filas · período {draft.period_id??'sin seleccionar'}</span><button type="button" className={button} disabled={processing||saving||reading} onClick={()=>void openPending(draft.id)}>Abrir pendiente</button></div>)}</section>}
      {wrongPeriod&&<p role="alert">Esta carga corresponde a otro período. No se matriculará en el período actual.</p>}
      {/* Vista de pantalla regular */}
      <div className="eval-screen-only space-y-6">
        <header className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-accent bg-accent-soft/60 px-2.5 py-0.5 rounded-full">
                ADMINISTRACIÓN MASIVA
              </span>
              <h3 className="font-serif text-xl sm:text-2xl font-normal text-text mt-1">
                Importación masiva de {importType === 'student' ? 'Estudiantes' : 'Docentes'}
              </h3>
              <p className="text-xs text-text-muted mt-0.5">
                Carga cuentas desde Excel (.xlsx) o CSV y matricula estudiantes según grado y sección.
              </p>
            </div>

            {/* Selector de rol */}
            <div className="flex gap-1.5 p-1 bg-surface-2 border border-border rounded-xl self-start sm:self-auto">
              <button
                type="button"
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  importType === 'student' ? 'bg-primary text-white shadow-xs' : 'text-text-muted hover:text-text'
                }`}
                onClick={() => switchType('student')}
                disabled={processing||reading||saving||blocked}
              >
                <GraduationCap size={18} aria-hidden="true" className="inline-block align-middle mr-1.5"/> Estudiantes
              </button>
              <button
                type="button"
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  importType === 'teacher' ? 'bg-primary text-white shadow-xs' : 'text-text-muted hover:text-text'
                }`}
                onClick={() => switchType('teacher')}
                disabled={processing||reading||saving}
              >
                <Users size={18} aria-hidden="true" className="inline-block align-middle mr-1.5"/> Docentes
              </button>
            </div>
          </div>
        </header>
        {importType==='student'&&<p role="status" className="rounded-xl border border-border bg-surface-2 p-3 text-sm text-text">{activePeriodId?<>Período de matrícula: <strong>{activePeriodName}</strong>. Revisa grado y sección en la vista previa antes de importar.</>: 'No hay un período académico activo. Activa uno antes de importar estudiantes.'}</p>}

        {/* Sección de Descarga de Plantillas Oficiales */}
        <div className="rounded-2xl border border-border/80 bg-surface-2/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h4 className="text-xs font-bold text-text uppercase tracking-wider">Plantilla oficial para Excel / CSV</h4>
            <p className="text-xs text-text-muted">
              Descarga la estructura requerida con ejemplos de datos de la I.E. Nuestra Señora de las Mercedes.
            </p>
          </div>
          <button
            type="button"
            className={button + ' bg-surface hover:bg-surface-2 text-text shrink-0'}
            onClick={() => {
              if (importType === 'student') {
                downloadFile('plantilla-estudiantes-mercedes.csv', generateStudentCsvTemplate());
              } else {
                downloadFile('plantilla-docentes-mercedes.csv', generateTeacherCsvTemplate());
              }
            }}
          >
            <Download size={18} aria-hidden="true"/> Descargar plantilla ({importType === 'student' ? 'Estudiantes' : 'Docentes'})
          </button>
        </div>

        {/* Zona de Subida de Archivo */}
        {!results && (
          <div className="rounded-2xl border-2 border-dashed border-border p-6 sm:p-8 bg-surface text-center space-y-3 hover:border-primary/50 transition-all">
            <div className="w-12 h-12 mx-auto rounded-full bg-primary/10 text-primary flex items-center justify-center text-xl font-bold">
              <FileSpreadsheet size={26} strokeWidth={1.6} aria-hidden="true"/>
            </div>
            <div>
              <label
                htmlFor="csv-upload"
                className="inline-flex items-center justify-center rounded-xl bg-primary hover:bg-primary-hover text-white py-2.5 px-5 text-xs font-semibold transition-all cursor-pointer shadow-xs"
              >
                Seleccionar Excel o CSV
                <input
                  id="csv-upload"
                  type="file"
                  accept=".xlsx,.csv,.txt"
                  className="hidden"
                  onChange={event=>void handleFile(event)}
                  disabled={processing||reading||saving}
                />
              </label>
              <p className="text-xs text-text-muted mt-2">
                {fileName ? `Archivo seleccionado: ${fileName}` : 'Formatos: Excel .xlsx y CSV UTF-8. Máximo 10 MB.'}
              </p>
            </div>
          </div>
        )}

        {reading&&<p role="status">Leyendo archivo en el servidor local…</p>}
        {processing&&<div className="rounded-xl border border-primary/30 bg-surface p-4" aria-live="polite"><p>{provisionStep}</p>{progress&&<><progress aria-label="Filas procesadas" value={progress.current} max={progress.total} className="w-full"/><p>{progress.current} de {progress.total} filas terminadas</p></>}<button type="button" className={button} disabled={stopping} onClick={()=>{halt.current='user';setStopping(true);}}> {stopping?'Terminando filas en curso…':'Detener carga'}</button></div>}
        {sheets.length>1&&!results&&<label>Hoja de Excel<select value={sheetIndex} disabled={processing||reading} onChange={event=>{setValidStudents([]);setValidTeachers([]);setValidationErrors([]);setGeneralNotice('');setSheetIndex(Number(event.target.value));}}>{sheets.map((sheet,index)=><option key={index} value={index}>{sheet.name}</option>)}</select></label>}
        {generalNotice && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
            {generalNotice}
          </div>
        )}

        {importType==='student'&&table&&catalogReady&&!results&&(classroomPlan.grades.length>0||classroomPlan.sections.length>0)&&<section aria-label="Aulas nuevas de la importación" className="rounded-xl border border-primary/30 bg-primary/5 p-4"><h4>Se crearán al confirmar</h4>{classroomPlan.grades.length>0&&<p>Grados: {classroomPlan.grades.join(', ')}</p>}<p>Secciones: {classroomPlan.sections.join(' · ')}</p><small>Las aulas existentes se reutilizan. La creación manual en Catálogo sigue disponible.</small></section>}
        {/* Resumen de Validación Previa (Dry-run) */}
        {!results && table && !reading && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-surface border border-border">
              <div className="flex items-center gap-3">
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  ✓ {validCount} {validCount === 1 ? 'fila válida' : 'filas válidas'}
                </span>
                {validationErrors.length > 0 && (
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                    ✕ {validationErrors.length} {validationErrors.length === 1 ? 'observación' : 'observaciones'}
                  </span>
                )}
              </div>

              {validCount > 0 && (
                <button
                  type="button"
                  disabled={processing||saving||wrongPeriod||blocked||(importType==='student'&&(!catalogReady||!activePeriodId||!academic))}
                  onClick={() => void executeImport()}
                  className={
                    button +
                    ' bg-accent text-navy-950 hover:bg-accent-hover font-bold px-5 py-2 text-xs border-transparent'
                  }
                >
                  {processing
                    ? `Procesando (${progress?.current}/${progress?.total})…`
                    : `🚀 Iniciar importación masiva (${validCount} registros)`}
                </button>
              )}
            </div>

            {/* Tabla de Errores por Fila */}
            {validationErrors.length > 0 && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 space-y-3">
                <h4 className="text-xs font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                  Observaciones detectadas: {validationErrors.length} · mostrando hasta 100
                </h4>
                <div className="overflow-x-auto max-h-60 rounded-lg border border-border bg-surface">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-2 text-text-muted uppercase text-[10px] font-bold border-b border-border">
                      <tr>
                        <th className="p-2.5">Fila</th>
                        <th className="p-2.5">Campo</th>
                        <th className="p-2.5">Valor detectado</th>
                        <th className="p-2.5">Descripción del error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {validationErrors.slice(0,100).map((err, i) => (
                        <tr key={i} className="hover:bg-rose-500/5">
                          <td className="p-2.5 font-bold font-mono">Fila {err.row}</td>
                          <td className="p-2.5 font-semibold text-text">{err.field}</td>
                          <td className="p-2.5 font-mono text-text-muted">{err.value || '—'}{err.field==='DNI'&&<button type="button" className={button+' ml-2'} disabled={processing||reading||blocked} onClick={()=>{setDniError('');setDniEdit({row:err.row,value:err.value,type:'DNI'});}}>Corregir documento</button>}</td>
                          <td className="p-2.5 text-rose-600 dark:text-rose-400">{err.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Vista Previa de Filas Válidas */}
            {validCount > 0 && (
              <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
                <h4 className="text-xs font-bold text-text uppercase tracking-wider">
                  Previsualización: primeros {Math.min(validCount,50)} de {validCount} registros
                </h4>
                <div className="overflow-x-auto max-h-72 rounded-lg border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-2 text-text-muted uppercase text-[10px] font-bold border-b border-border">
                      <tr>
                        <th className="p-2.5">DNI</th>
                        <th className="p-2.5">Nombre Completo</th>
                        <th className="p-2.5">Usuario Asignado</th>
                        {importType === 'student' && (
                          <>
                            <th className="p-2.5">Grado</th>
                            <th className="p-2.5">Sección</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {importType === 'student'
                        ? validStudents.slice(0,50).map((s, idx) => (
                            <tr key={idx} className="hover:bg-surface-2/60">
                              <td className="p-2.5 font-mono text-text-muted">{s.dni}</td>
                              <td className="p-2.5 font-semibold text-text">{s.name}</td>
                              <td className="p-2.5 font-mono text-primary text-[11px]">{s.username}</td>
                              <td className="p-2.5 text-text-muted">{s.gradeName ?? '—'}</td>
                              <td className="p-2.5 text-text-muted">{s.sectionName ?? '—'}</td>
                            </tr>
                          ))
                        : validTeachers.slice(0,50).map((t, idx) => (
                            <tr key={idx} className="hover:bg-surface-2/60">
                              <td className="p-2.5 font-mono text-text-muted">{t.dni}</td>
                              <td className="p-2.5 font-semibold text-text">{t.name}</td>
                              <td className="p-2.5 font-mono text-primary text-[11px]">{t.username}</td>
                            </tr>
                          ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Centro de Distribución de Credenciales Generadas (Resultados) */}
        {results && (
          <div className="rounded-2xl border border-emerald-500/40 bg-surface p-6 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
              <div className="space-y-1">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  {blocked||stopping?'CARGA DETENIDA':results.some(row=>!['created','existing'].includes(row.accountStatus??'')||row.role==='student'&&row.enrollmentStatus!=='enrolled')?'CARGA CON OBSERVACIONES':'CARGA COMPLETADA'}
                </span>
                <h3 className="font-serif text-xl sm:text-2xl font-normal text-text">
                  Resultados procesados ({results.length})
                </h3>
                <p className="text-xs text-text-muted">
                  Imprime las fichas para entregarlas a cada estudiante o descarga el reporte en Excel.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className={button + ' bg-primary text-white hover:bg-primary-hover border-transparent py-2 px-3.5'}
                >
                  <Printer size={18} aria-hidden="true"/> Imprimir fichas recortables
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      `credenciales-${importType}-${new Date().toISOString().slice(0, 10)}.csv`,
                      exportCredentialsCsv(results)
                    )
                  }
                  className={button + ' bg-surface hover:bg-surface-2 text-text py-2 px-3.5'}
                >
                  <FileSpreadsheet size={18} aria-hidden="true"/> Exportar a Excel (CSV)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResults(null);
                    setSheets([]);setSheetIndex(0);
                    setFileName('');
                  }}
                  className={button}
                >
                  Realizar otra carga
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs">
              <strong>Importante:</strong> Por seguridad institucional, las contraseñas generadas solo se muestran en esta pantalla. Imprime o descarga el reporte ahora; no podrás volver a consultar las contraseñas sin restablecerlas.
            </div>

            <p className="text-xs text-text-muted">Mostrando los primeros {Math.min(results.length,50)} de {results.length} resultados. La descarga incluye todas las filas procesadas.</p>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-2 text-text-muted uppercase text-[10px] font-bold border-b border-border">
                  <tr>
                    <th className="p-2.5">Nombre Completo</th>
                    <th className="p-2.5">Usuario</th>
                    <th className="p-2.5">Contraseña Provisional</th>
                    {importType === 'student' && (
                      <>
                        <th className="p-2.5">Aula</th>
                        <th className="p-2.5">Matrícula</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {results.slice(0,50).map((r, i) => (
                    <tr key={i} className="hover:bg-surface-2/60">
                      <td className="p-2.5 font-semibold text-text">{r.name}</td>
                      <td className="p-2.5 font-mono text-primary font-bold text-[11px]">{r.username}</td>
                      <td className="p-2.5 font-mono bg-surface-2/40 text-text font-bold text-xs tracking-wider">
                        {r.password||'No disponible'}{r.error&&<small className="block text-rose-700 dark:text-rose-300">{r.error}</small>}
                      </td>
                      {importType === 'student' && (
                        <>
                          <td className="p-2.5 text-text-muted">
                            {r.gradeName ? `${r.gradeName} - ${r.sectionName}` : '—'}
                          </td>
                          <td className="p-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                r.enrollmentStatus === 'enrolled'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                  : 'bg-surface-2 text-text-muted border-border'
                              }`}
                            >
                              {r.enrollmentStatus === 'enrolled'
                                ? 'Matriculada'
                                : r.enrollmentStatus === 'failed'
                                ? 'Error'
                                : 'Sin aula'}
                            </span>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Vista de Impresión Oficial (Solo se activa al imprimir con window.print()) */}
      {results && (
        <div className="eval-print-only" aria-hidden="true">
          <header className="eval-print-header">
            <h1 className="eval-print-school">I.E. NUESTRA SEÑORA DE LAS MERCEDES - AYACUCHO</h1>
            <h2 className="eval-print-title">CREDENCIALES OFICIALES DE ACCESO INSTITUCIONAL (EVAL v2.1)</h2>
            <p className="eval-print-meta">
              Fichas recortables individuales para estudiantes/docentes · Los estudiantes pueden conservar su contraseña provisional; los docentes deben cambiarla al ingresar.
            </p>
          </header>

          <div className="eval-credential-grid grid grid-cols-2 gap-4 mt-6">
            {results.filter(cred=>cred.accountStatus==='created'&&cred.password).map((cred, idx) => (
              <div
                key={idx}
                className="eval-credential-card border-2 border-dashed border-gray-400 p-4 rounded-xl space-y-2 bg-white text-black break-inside-avoid"
              >
                <div className="border-b border-gray-300 pb-1.5 flex justify-between items-start">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-600">
                      I.E. Nuestra Señora de las Mercedes
                    </p>
                    <h4 className="text-sm font-bold text-black">{cred.name}</h4>
                  </div>
                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border border-gray-300">
                    {cred.role === 'student' ? 'Estudiante' : 'Docente'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs py-1">
                  <div>
                    <span className="text-[10px] text-gray-500 block uppercase font-bold">Usuario:</span>
                    <span className="font-mono font-bold text-sm">{cred.username}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-gray-500 block uppercase font-bold">Contraseña inicial:</span>
                    <span className="font-mono font-bold text-sm bg-gray-100 px-1 py-0.5 rounded border border-gray-200">
                      {cred.password}
                    </span>
                  </div>
                </div>

                {cred.gradeName && (
                  <div className="text-[11px] text-gray-700">
                    <strong>Aula:</strong> {cred.gradeName} · {cred.sectionName}
                  </div>
                )}

                <div className="pt-1.5 border-t border-gray-200 text-[9px] text-gray-500 flex justify-between items-center">
                  <span>Plataforma EVAL: Acceso LAN / WLAN</span>
                  <span className="italic">✂ Recortar por la línea punteada</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
