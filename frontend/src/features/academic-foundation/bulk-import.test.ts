import {
  parseCsv,
  validateStudentImport,
  validateTeacherImport,
  generateStudentCsvTemplate,
  generateTeacherCsvTemplate,
  exportCredentialsCsv,
} from './bulk-import.js';
import {correctImportDni,readImportFile,spreadsheetTable} from './import-file.js';
import {plannedImportClassrooms,provisionImportClassrooms} from './import-classrooms.js';
import {AcademicApiError,type AcademicClient} from './api.js';
import {runImportQueue} from './import-queue.js';
import {pendingTable} from './import-pending.js';

const assert = {
  equal: (actual: unknown, expected: unknown) => {
    if (actual !== expected) throw new Error(`Equality failed: ${String(actual)} !== ${String(expected)}`);
  },
  deepEqual: (actual: unknown, expected: unknown) => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(`Structure failed: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
    }
  },
};

export const bulkImportCases: [string, () => unknown][] = [
 ['pending roster drops passwords and CE correction survives reopening and validation',()=>{
  const source={headers:['DNI','NOMBRE','GRADO','SECCION','CONTRASEÑA'],rows:[['123','Alumna Prueba','1','A','private-secret']]};
  const stored=pendingTable(source);assert.equal(JSON.stringify(stored).includes('private-secret'),false);
  const corrected=correctImportDni(stored,2,'CE123456','CE');
  const reopened=JSON.parse(JSON.stringify(corrected));const valid=validateStudentImport(reopened.headers,reopened.rows,[],[],true);
  assert.equal(valid.errors.length,0);assert.equal(valid.valid[0]?.username,'ce123456');assert.equal(reopened.rows[0][5],'CE');assert.equal(stored.rows[0]![5],'DNI');
 }],
 ['teacher credential report skips institutional preamble and ignores old passwords',()=>{
  const csv='Colegio\nPLATAFORMA EDUCATIVA EVAL\nCONFIDENCIAL\n\nTIPO,NOMBRE_COMPLETO,USUARIO,CONTRASENA_PROVISIONAL,GRADO,SECCION,ESTADO_MATRICULA\nDocente,"APELLIDOS, NOMBRES",01234567,old-secret,,,\nEstudiante,Otra Persona,12345678,another-secret,1,A,Activa';
  const parsed=parseCsv(csv);const result=validateTeacherImport(parsed.headers,parsed.rows);
  assert.equal(result.valid.length,1);assert.equal(result.valid[0]?.dni,'01234567');assert.equal(result.valid[0]?.username,'01234567');assert.equal(result.valid[0]?.name,'APELLIDOS, NOMBRES');assert.equal(JSON.stringify(result.valid).includes('old-secret'),false);assert.equal(result.errors[0]?.field,'Tipo');
 }],
 ['DNI preview correction preserves source and revalidates duplicates and linked username',()=>{
  const source={headers:['DNI','NOMBRE','GRADO','SECCION','USUARIO'],rows:[['123','Primera Alumna','1','A','123'],['01234567','Segunda Alumna','1','A','institucional']]};
  const corrected=correctImportDni(source,2,'01234567');
  assert.equal(source.rows[0]![0],'123');assert.equal(corrected.rows[0]![4],'01234567');assert.equal(corrected.rows[1]![4],'institucional');
  assert.equal(validateStudentImport(corrected.headers,corrected.rows,[],[],true).errors.some(error=>error.field==='DNI'),true);
  const unique=correctImportDni(source,2,'00123456');assert.equal(validateStudentImport(unique.headers,unique.rows,[],[],true).valid.length,2);
  for(const dni of ['123','abcdefgh']){let rejected=false;try{correctImportDni(source,2,dni);}catch{rejected=true;}assert.equal(rejected,true);}
 }],
 ['XLSX preview delegates file bytes to the authenticated server reader',async()=>{
  const file=new File(['xlsx bytes'],'alumnos.xlsx');let received:File|undefined;
  const expected=[{name:'Alumnos',table:{headers:['DNI'],rows:[['01234567']]}}];
  const result=await readImportFile(file,async value=>{received=value;return expected;});
  assert.equal(received,file);assert.deepEqual(result,expected);
 }],
  ['automatic classroom preview canonicalizes grades and creates distinct sections per grade',()=>{
    const result=validateStudentImport(['DNI','NOMBRE','GRADO','SECCION'],[
      ['71234567','Primera Alumna','PRIMERO','A'],['72345678','Segunda Alumna','1.º','Sección A'],['73456789','Tercera Alumna','SEGUNDO','A'],
    ],[],[],true);
    assert.equal(result.valid.length,3);assert.deepEqual(plannedImportClassrooms(result.valid),{grades:['1.º','2.º'],sections:['1.º · A','2.º · A']});
  }],
  ['automatic import rejects ambiguous, inactive and unknown classrooms without guessing',()=>{
    const headers=['DNI','NOMBRE','GRADO','SECCION'],row=['71234567','Alumna Prueba','1','A'];
    for(const grades of [[{id:'1',name:'1.º',is_active:false}],[{id:'1',name:'1.º'},{id:'2',name:'PRIMERO'}]])assert.equal(validateStudentImport(headers,[row],grades,[],true).valid.length,0);
    for(const changed of [['71234567','Alumna Prueba','1abc','A'],['71234567','Alumna Prueba','PRIMERO','AAA']])assert.equal(validateStudentImport(headers,[changed],[],[],true).valid.length,0);
  }],
  ['classroom provisioning creates each grade and section once and reuses confirmed IDs',async()=>{
    const rows=validateStudentImport(['DNI','NOMBRE','GRADO','SECCION'],[['71234567','Primera Alumna','PRIMERO','A'],['72345678','Segunda Alumna','1','A'],['73456789','Tercera Alumna','2','A']],[],[],true).valid;
    const writes:{kind:string;name:unknown;grade_id?:unknown}[]=[];let id=10;
    const client={directory:async(path:string)=>({items:path==='periods'?[{id:'1',state:'active'}]:[],next_after:null}),createCatalog:async(kind:string,input:Record<string,unknown>)=>{writes.push({kind,name:input.name,grade_id:input.grade_id});return {id:String(id++)};}} as unknown as AcademicClient;
    const result=await provisionImportClassrooms(client,rows,'1',()=>{});
    assert.equal(writes.length,4);assert.equal(result.rows[0]?.gradeId,result.rows[1]?.gradeId);assert.equal(result.rows[0]?.sectionId,result.rows[1]?.sectionId);assert.equal(result.rows[0]?.sectionId===result.rows[2]?.sectionId,false);
    assert.equal(writes[1]?.grade_id,result.rows[0]?.gradeId);assert.equal(writes[3]?.grade_id,result.rows[2]?.gradeId);
  }],
  ['classroom provisioning refuses a stale preview before allocating any new classroom',async()=>{
    const row={row:2,dni:'71234567',username:'71234567',name:'Prueba Alumna',gradeName:'1.º',sectionName:'A',gradeId:'2',sectionId:'3',newGrade:false,newSection:false};let writes=0;
    const client={directory:async(path:string)=>({items:path==='periods'?[{id:'1',state:'active'}]:[],next_after:null}),createCatalog:async()=>{writes++;return {id:'10'};}} as unknown as AcademicClient;
    let denied=false;try{await provisionImportClassrooms(client,[row],'1',()=>{});}catch{denied=true;}assert.equal(denied,true);assert.equal(writes,0);
  }],
  ['unknown classroom write stops preparation and is never automatically replayed',async()=>{
    const rows=validateStudentImport(['DNI','NOMBRE','GRADO','SECCION'],[['71234567','Prueba Alumna','1','A']],[],[],true).valid;let writes=0;
    const client={directory:async(path:string)=>({items:path==='periods'?[{id:'1',state:'active'}]:[],next_after:null}),createCatalog:async()=>{writes++;throw new AcademicApiError('transport_unavailable',null,null,true);}} as unknown as AcademicClient;
    let denied=false;try{await provisionImportClassrooms(client,rows,'1',()=>{});}catch(error){denied=error instanceof AcademicApiError&&error.outcomeUnknown;}assert.equal(denied,true);assert.equal(writes,1);
  }],
  ['bounded import queue drains in-flight rows before stopping and preserves source order',async()=>{
    let active=0,peak=0,stop=false;const completed:number[]=[];
    const result=await runImportQueue([0,1,2,3,4],async row=>{active++;peak=Math.max(peak,active);await new Promise(resolve=>setTimeout(resolve,row===0?5:1));stop=true;active--;return row;},{concurrency:3,stopped:()=>stop,onProgress:n=>completed.push(n)});
    assert.deepEqual(result,[0,1,2]);assert.equal(peak,3);assert.equal(active,0);assert.deepEqual(completed,[1,2,3]);
  }],
  ['Excel cell conversion preserves text identifiers, blanks and observation rows',()=>{
    const table=spreadsheetTable([['DNI','NOMBRE'],['01234567','Prueba'],[null,null],['12345678','Otra']]);
    assert.equal(table.rows[0]?.[0],'01234567');assert.deepEqual(table.rows[1],['','']);assert.equal(table.rows.length,3);
  }],
  ['file reader accepts CSV and rejects unsupported or oversized files',async()=>{
    const csv=await readImportFile(new File(['DNI,NOMBRE\n01234567,Prueba'],'prueba.csv'));
    assert.equal(csv[0]?.table.rows[0]?.[0],'01234567');
    for(const file of [new File(['data'],'prueba.xls'),new File([new Uint8Array(10*1024*1024+1)],'grande.xlsx')]){
      let denied=false;try{await readImportFile(file);}catch{denied=true;}assert.equal(denied,true);
    }
  }],
  ['institutional Excel headers and grade names map to the correct classroom',()=>{
    const result=validateStudentImport(['ID','ALUMNO','GRADO','SECCION','DNI','ESTADO'],[['1','Estudiante de prueba','PRIMERO','A','01234567','1']],[{id:'2',name:'1.º'},{id:'1',name:'2.º'}],[{id:'3',name:'A',grade_id:'2'}]);
    assert.equal(result.valid.length,1);assert.equal(result.valid[0]?.gradeId,'2');assert.equal(result.valid[0]?.username,'01234567');
  }],
  [
    'parseCsv handles commas, semicolons, tabs, and quoted strings',
    () => {
      // 1. Comma with BOM and quotes
      const csv1 = '\uFEFFDNI,NOMBRE,GRADO\r\n"71234567","QUISPE, MARIA",1\r\n72345678,LUCIA,1';
      const parsed1 = parseCsv(csv1);
      assert.deepEqual(parsed1.headers, ['DNI', 'NOMBRE', 'GRADO']);
      assert.equal(parsed1.rows.length, 2);
      assert.equal(parsed1.rows[0]?.[1], 'QUISPE, MARIA');

      // 2. Semicolon
      const csv2 = 'DNI;NOMBRE;GRADO\n71234567;MARIA;1\n72345678;LUCIA;1';
      const parsed2 = parseCsv(csv2);
      assert.deepEqual(parsed2.headers, ['DNI', 'NOMBRE', 'GRADO']);
      assert.equal(parsed2.rows.length, 2);

      // 3. Tab delimited
      const csv3 = 'DNI\tNOMBRE\r\n71234567\tMARIA';
      const parsed3 = parseCsv(csv3);
      assert.deepEqual(parsed3.headers, ['DNI', 'NOMBRE']);
      assert.equal(parsed3.rows.length, 1);
    },
  ],
  [
    'validateStudentImport correctly identifies valid rows and reports row errors',
    () => {
      const grades = [
        { id: '1', name: '1° de Secundaria' },
        { id: '2', name: '2° de Secundaria' },
      ];
      const sections = [
        { id: '10', name: 'Sección A' },
        { id: '11', name: 'Sección B' },
      ];

      const headers = ['DNI', 'APELLIDOS_Y_NOMBRES', 'GRADO', 'SECCION'];
      const rows = [
        ['71234567', 'QUISPE FLORES, MARIA', '1', 'A'], // Valid
        ['123', 'CORTO', '1', 'A'],                     // Invalid DNI (too short)
        ['71234567', 'DUPLICADA', '1', 'A'],             // Duplicate DNI
        ['72345678', 'X', '1', 'A'],                     // Name too short
        ['73456789', 'MENDOZA, BEATRIZ', '9', 'A'],      // Invalid Grade 9
        ['74567890', 'ROJAS, CARMEN', '1', 'Z'],         // Invalid Section Z
      ];

      const result = validateStudentImport(headers, rows, grades, sections);

      assert.equal(result.valid.length, 1);
      const student = result.valid[0];
      if (!student) throw new Error('Expected student to be defined');
      assert.equal(student.dni, '71234567');
      assert.equal(student.username, '71234567');
      assert.equal(student.gradeId, '1');
      assert.equal(student.sectionId, '10');

      assert.equal(result.errors.length, 6);
      // Row numbers start at 2 (Row 1 is header)
      assert.equal(result.errors[0]?.row, 3); // row index 1 -> fila 3
      assert.equal(result.errors[0]?.field, 'DNI');
      assert.equal(result.errors[1]?.row, 4); // duplicate DNI
      assert.equal(result.errors[2]?.row, 4); // duplicate username
      assert.equal(result.errors[3]?.row, 5); // short name
      assert.equal(result.errors[4]?.row, 6); // invalid grade
      assert.equal(result.errors[5]?.row, 7); // invalid section
    },
  ],
  [
    'student import requires a grade and a section belonging to that grade',
    () => {
      const grades=[{id:'1',name:'1° de Secundaria'},{id:'2',name:'2° de Secundaria'}];
      const sections=[{id:'10',name:'Sección A',grade_id:'1'},{id:'20',name:'Sección B',grade_id:'2'}];
      const result=validateStudentImport(['DNI','NOMBRE','GRADO','SECCION'],[
        ['71234567','María Quispe','1',''],
        ['72345678','Lucía Rojas','1','B'],
        ['73456789','Ana Huamán','1','A'],
      ],grades,sections);
      assert.equal(result.valid.length,1);
      assert.equal(result.valid[0]?.sectionId,'10');
      assert.equal(result.errors.some(error=>error.row===2&&error.field==='Sección'),true);
      assert.equal(result.errors.some(error=>error.row===3&&error.field==='Sección'),true);
    },
  ],
  [
    'validateTeacherImport validates teacher roster and generates usernames',
    () => {
      const headers = ['DNI', 'APELLIDOS_Y_NOMBRES', 'USUARIO'];
      const rows = [
        ['41234567', 'SALAZAR MEDINA, JORGE', 'jorge.salazar'],
        ['42345678', 'CARDENAS HUAMAN, ROSA', ''], // Auto-generates docente.42345678
        ['abc', 'DOCENTE INVALIDO', 'usuario.invalido'], // Invalid DNI
      ];

      const result = validateTeacherImport(headers, rows);
      assert.equal(result.valid.length, 2);
      assert.equal(result.valid[0]?.username, 'jorge.salazar');
      assert.equal(result.valid[1]?.username, 'docente.42345678');
      assert.equal(result.errors.length, 1);
      assert.equal(result.errors[0]?.field, 'DNI');
    },
  ],
  [
    'templates and credentials export contain institutional headers and UTF-8 BOM',
    () => {
      const studentTpl = generateStudentCsvTemplate();
      assert.equal(studentTpl.startsWith('\uFEFF'), true);
      assert.equal(studentTpl.includes('DNI,APELLIDOS_Y_NOMBRES'), true);

      const teacherTpl = generateTeacherCsvTemplate();
      assert.equal(teacherTpl.startsWith('\uFEFF'), true);
      assert.equal(teacherTpl.includes('DNI,APELLIDOS_Y_NOMBRES,USUARIO'), true);

      const exported = exportCredentialsCsv([
        {
          name: 'QUISPE FLORES, MARIA',
          username: 'estudiante.71234567',
          password: 'XyZ1234567890AbCdEf!',
          role: 'student',
          gradeName: '1° de Secundaria',
          sectionName: 'Sección A',
          enrollmentStatus: 'enrolled',
        },
      ]);
      assert.equal(exported.startsWith('\uFEFF'), true);
      assert.equal(exported.includes('I.E. NUESTRA SEÑORA DE LAS MERCEDES - AYACUCHO'), true);
      assert.equal(exported.includes('REPORTE OFICIAL DE CREDENCIALES INICIALES'), true);
      assert.equal(exported.includes('"estudiante.71234567"'), true);
      assert.equal(exported.includes('"XyZ1234567890AbCdEf!"'), true);
      assert.equal(exported.includes('"Matriculada"'), true);
    },
  ],
];
