// Inventario manual cotejado con migraciones: no es un parser general de Laravel.
// Ejecutar desde la raíz real del repositorio. Solo escribe el borrador indicado.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = 'backend/database/migrations/';
const files = [
  '2026_10_07_000001_create_academic_write_guard.php',
  '2026_10_07_000006_create_local_authentication.php',
  '2026_10_07_000009_create_retained_identity_profiles.php',
  '2026_10_08_000011_create_local_account_events.php',
  '2026_11_27_000023_create_student_access_credentials.php',
];
// Los tipos son declaraciones Blueprint/SQL, no el resultado observado en un servidor.
// Formato: nombre | tipo | significado | restricciones de columna.
const tables = [
 ['academic_write_guard', 0, [
  ['id','unsignedTinyInteger','identificador del registro único','PK; CHECK id=1'],
  ['last_ordinal','unsignedBigInteger','último ordinal','default 0; CHECK ≤ 9223372036854775807'],
 ], 'Se inicializa con (1,0). Trigger `ordinal_monotonic` BEFORE UPDATE rechaza disminuciones.'],
 ['retained_identities', 0, [
  ['id','id()','identificador local asignado automáticamente','PK'],
  ['credential_status','string(32)','estado de credencial','default active; CHECK active/deactivated/removed'],
  ['deactivated_at','timestamp','fecha de desactivación','nullable'],
 ], 'Triggers `retained_identity_delete` (BEFORE DELETE, rechaza), `retained_identity_update` (BEFORE UPDATE, impide cambiar id) y `retained_identity_insert` (BEFORE INSERT, exige NEW.id=0).'],
 ['academic_identity_references', 0, [
  ['id','id()','identificador','PK'],
  ['retained_identity_id','foreignId','identidad retenida','FK retained_identities.id; RESTRICT update/delete'],
  ['reference_context','string(32)','contexto de referencia','CHECK actor/student/teacher'],
 ], ''],
 ['local_credentials', 1, [
  ['id','foreignId','identidad de la credencial','PK; FK retained_identities.id; RESTRICT update/delete'],
  ['login','binary(255)','identificador opaco de acceso','UNIQUE'],
  ['password','string(255)','credencial de contraseña','nullable'],
 ], ''],
 ['local_role_grants', 1, [
  ['identity_id','foreignId','identidad','PK compuesta; FK retained_identities.id; RESTRICT update/delete'],
  ['role',"enum('director_admin','vice_principal','teacher','student')",'rol local','PK compuesta'],
 ], 'PK (`identity_id`, `role`).'],
 ['local_sessions', 1, [
  ['id','string(40)','identificador de sesión','PK; collation ascii_bin'],
  ['payload','text','contenido de sesión',''],
  ['last_activity','integer','última actividad; unidad no especificada por migración','índice'],
  ['revoked_at','dateTime(6)','revocación','nullable'],
 ], ''],
 ['local_login_limits', 1, [
  ['id','char(64)','identificador del límite; derivación no especificada por migración','PK; collation ascii_bin'],
  ['attempts','unsignedInteger','intentos',''],
  ['window_started','unsignedBigInteger','inicio de ventana; unidad no especificada por migración',''],
 ], ''],
 ['retained_identity_profiles', 2, [
  ['identity_id','foreignId','identidad del perfil','PK; FK retained_identities.id; RESTRICT update/delete'],
  ['display_name','string(255)','nombre visible','CHECK CHAR_LENGTH(TRIM(display_name))>0'],
 ], ''],
 ['local_account_events', 3, [
  ['id','id()','identificador','PK'],
  ['actor_id','foreignId','identidad del actor','FK retained_identities.id; RESTRICT update/delete'],
  ['target_id','foreignId','identidad objetivo','FK retained_identities.id; RESTRICT update/delete'],
  ['operation',"enum('created','deactivated','reactivated','password_reset','password_changed')",'operación de cuenta',''],
  ['operation_key','unsignedBigInteger','clave operacional','UNIQUE'],
  ['recorded_at','dateTime(6)','instante registrado',''],
 ], ''],
 ['student_access_cards', 4, [
  ['id','id()','identificador de tarjeta','PK'],
  ['identity_id','foreignId','identidad','FK retained_identities.id; RESTRICT update/delete'],
  ['token_hash','char(64)','SHA-256 del secreto de tarjeta','UNIQUE; collation ascii_bin'],
  ['source','string(32)','emisor/resolvedor de tarjeta','default eval; collation ascii_bin'],
  ['issued_by','foreignId','identidad emisora','FK retained_identities.id; RESTRICT update/delete'],
  ['issued_at','dateTime(6)','emisión',''],
  ['revoked_at','dateTime(6)','revocación','nullable'],
  ['active_identity','BIGINT UNSIGNED GENERATED STORED','identity_id si revoked_at es NULL; de lo contrario NULL','nullable; UNIQUE uq_student_access_card_active'],
 ], 'La columna generada y su índice proceden del ALTER SQL de la misma migración.'],
 ['student_access_pins', 4, [
  ['identity_id','foreignId','identidad','PK; FK retained_identities.id; RESTRICT update/delete'],
  ['pin_hash','string(255)','hash de PIN',''],
  ['failed_attempts','unsignedInteger','intentos fallidos','default 0'],
  ['locked_until','unsignedBigInteger','fin del bloqueo; unidad no especificada por migración','nullable'],
  ['issued_by','foreignId','identidad emisora','FK retained_identities.id; RESTRICT update/delete'],
  ['issued_at','dateTime(6)','emisión',''],
 ], ''],
];
const relationships = [
 ['academic_identity_references','retained_identity_id','o{'],
 ['local_credentials','id','o|'], ['local_role_grants','identity_id','o{'],
 ['retained_identity_profiles','identity_id','o|'],
 ['local_account_events','actor_id','o{'], ['local_account_events','target_id','o{'],
 ['student_access_cards','identity_id','o{'], ['student_access_cards','issued_by','o{'],
 ['student_access_pins','identity_id','o|'], ['student_access_pins','issued_by','o{'],
];

// Canonicalizar únicamente finales de línea para comparar y publicar hashes portables.
const sources = files.map(f => readFileSync(root + f, 'utf8').replace(/\r\n/g, '\n'));
const reviewedHashes = [
 'c8ddf256daeebdc2b18385843ce8581e0c91a101ca41ec4675638f9e3ff1384d',
 '87b48bd1d9649768131ca6140074e62c07e209fe535199e21295407ee41bfb76',
 '144967e9b1c74df3a4604af9d404d3ef1b96d78a8d612029b33e6a424869cb73',
 '6606f365643ff251e64f2401b2786fe6a594bafd2759714feb1cdebcb8713048',
 'ceab36ff5ad0de7deda053717f05c7224181d3f2f457b2b755e1ee8e17c35857',
];
for (let i = 0; i < sources.length; i++) {
 const hash = createHash('sha256').update(sources[i]).digest('hex');
 if (hash !== reviewedHashes[i]) throw Error(`Migración modificada; revisar inventario y hash: ${files[i]}`);
}
// Detectar diferencias de columnas declaradas en create(), incluidas declaraciones
// en una sola línea. La comprobación no verifica tipo, SQL ni semántica: se revisan.
for (const [name, index, fields] of tables) {
 const source = sources[index];
 const start = source.indexOf(`->create('${name}'`);
 if (start < 0) throw Error(`Tabla ausente: ${name}`);
 const end = source.indexOf('});', start);
 if (end < 0) throw Error(`Cierre ausente: ${name}`);
 const body = source.slice(start, end);
 const observed = [...body.matchAll(/\$(?:table|t)->(id|foreignId|unsignedTinyInteger|unsignedBigInteger|unsignedInteger|string|binary|timestamp|dateTime|text|integer|char|enum)\s*\(\s*(?:'([^']+)')?/g)].map(m => m[1] === 'id' ? (m[2] || 'id') : m[2]);
 if (name === 'student_access_cards') {
  if (!/ADD active_identity BIGINT UNSIGNED GENERATED ALWAYS AS/.test(source)) throw Error('Falta ALTER active_identity');
  observed.push('active_identity');
 }
 const expected = fields.map(f => f[0]);
 if (observed.join('|') !== expected.join('|')) throw Error(`${name}: migración=${observed} inventario=${expected}`);
}
const writers = {
 academic_write_guard: [['id', 'Inicializado por la migración.'], ['last_ordinal', 'Inicializado por la migración; `AcademicWriteGuard::allocateNextBoundary` lo incrementa.']],
 retained_identities: [['id', 'Asignado por la base al crear; `LocalAccountService::execute` y bootstrap crean identidades.'], ['credential_status', '`LocalAccountService::execute` crea y cambia el estado; bootstrap crea.'], ['deactivated_at', 'Nullable; no se identificó escritura en los servicios de cuentas revisados.']],
 academic_identity_references: [['id retained_identity_id reference_context', 'La migración declara la tabla; no se identificó escritor de aplicación en la búsqueda revisada.']],
 local_credentials: [['id login password', '`LocalAccountService::execute` y bootstrap insertan; el servicio actualiza `password`.']],
 local_role_grants: [['identity_id role', '`LocalAccountService::execute` y bootstrap insertan.']],
 local_sessions: [['id payload last_activity revoked_at', '`LocalSessionHandler::write` inserta o actualiza la carga; `destroy` inserta o actualiza la marca de revocación.']],
 local_login_limits: [['id attempts window_started', '`LoginLimits` crea y actualiza contadores y ventanas.']],
 retained_identity_profiles: [['identity_id display_name', '`LocalAccountService::execute` y bootstrap insertan el perfil.']],
 local_account_events: [['id', 'La base asigna el identificador al insertar.'], ['actor_id target_id operation operation_key recorded_at', '`LocalAccountService::execute` inserta el evento.']],
 student_access_cards: [['id', 'La base asigna el identificador al insertar.'], ['identity_id token_hash source issued_by issued_at revoked_at', '`StudentAccessService::issue` inserta tarjetas y revoca anteriores; `revoke` actualiza `revoked_at`.'], ['active_identity', 'Columna generada por la base a partir de identidad y revocación; no la escribe el servicio.']],
 student_access_pins: [['identity_id pin_hash failed_attempts locked_until issued_by issued_at', '`StudentAccessService::issue` inserta o actualiza; `revoke` cambia hash y contadores; `StudentQuickLogin` actualiza intentos y bloqueo.']],
};
const writerSources = [
 'backend/app/Domain/Academic/AcademicWriteGuard.php',
 'backend/app/Application/Accounts/LocalAccountService.php',
 'backend/scripts/bootstrap-institucional.php',
 'backend/app/Infrastructure/Authentication/LocalSessionHandler.php',
 'backend/app/Infrastructure/Authentication/LoginLimits.php',
 'backend/app/Application/Accounts/StudentAccess/StudentAccessService.php',
 'backend/app/Infrastructure/Authentication/StudentQuickLogin.php',
];
const target = join(dirname(fileURLToPath(import.meta.url)), 'identidad-acceso.md');
const link = path => `../../${path}`;
for (const [name, , fields] of tables) {
 const groups = writers[name];
 if (!groups) throw Error(`Faltan escritores: ${name}`);
 const covered = groups.flatMap(([columns]) => columns.split(' '));
 const expected = fields.map(([field]) => field);
 if (covered.length !== expected.length || new Set(covered).size !== expected.length || expected.some(field => !covered.includes(field))) throw Error(`Cobertura de escritores incorrecta: ${name}`);
}
let out = `<!-- generated by node docs/datos/generar-identidad.mjs; do not edit by hand -->\n\n# Identidad y acceso: diccionario físico y ER\n\nBase revisada: commit \`2292392\`. Inventario de estas cinco migraciones, no de toda la base. Los tipos son las declaraciones Blueprint o SQL; no se consultó una instancia y el tipo físico final depende del motor y de la versión. Salvo indicación contraria, las columnas se declaran no nullable. Los escritores indicados son los identificados en servicios y persistencia revisados, no un inventario exhaustivo de pruebas o utilidades. No se muestran datos reales.\n\n## ER lógico\n\nSolo claves foráneas de estas tablas. La notación indica cardinalidades derivadas de FK, nulabilidad y unicidad, no reglas adicionales del dominio. Las tablas sin FK se incluyen como entidades aisladas.\n\n\`\`\`mermaid\nerDiagram\n`;
for (const [child, col, card] of relationships) out += `    retained_identities ||--${card} ${child} : ${col}\n`;
for (const [name] of tables) out += `    ${name} {\n        string _referencia "ver diccionario"\n    }\n`;
out += '\`\`\`\n\nEl atributo `_referencia` es un marcador gráfico, no una columna.\n\n## Tablas y columnas\n\n';
for (const [name, index, fields, notes] of tables) {
 out += `### \`${name}\`\n\nFuente: [migración](${link(root + files[index])}).\n\n| Campo | Tipo declarado | Significado | Restricciones |\n| --- | --- | --- | --- |\n`;
 for(const [field, type, meaning, rules] of fields) out += `| \`${field}\` | \`${type}\` | ${meaning} | ${rules || 'No se declara ninguna adicional'} |\n`;
 if(notes) out += `\n${notes}\n`;
 out += '\nEscritura por grupo de columnas:\n\n';
 for (const [columns, description] of writers[name]) out += `- ${columns.split(' ').map(c => `\`${c}\``).join(', ')}: ${description}\n`;
 out += '\n';
}
out += `## Fuentes de escritura revisadas\n\n${writerSources.map(path => `- [\`${path}\`](${link(path)})`).join('\n')}\n\nNo se afirma ausencia de escritores fuera de los servicios y rutas de persistencia revisados. La cobertura automática comprueba que cada columna del inventario aparece exactamente una vez en los grupos; no verifica que las descripciones sigan vigentes.\n\n## Regeneración y comprobación\n\nDesde la raíz del repositorio: \`node docs/datos/generar-identidad.mjs\`. El programa exige que los hashes de las cinco migraciones coincidan con los revisados, compara nombres y orden de columnas de los bloques create con el inventario y comprueba la presencia del ALTER de la columna generada. No detecta migraciones nuevas ni valida automáticamente tipos, restricciones, triggers o relaciones: revise estos elementos y actualice el inventario y los hashes revisados antes de regenerar. Los hashes siguientes identifican el texto con CRLF normalizado a LF; no prueban que una base tenga ese estado.\n\n`;
for(let i=0;i<files.length;i++) out += `- \`${files[i]}\`: SHA-256 \`${createHash('sha256').update(sources[i]).digest('hex')}\`\n`;
if (Buffer.byteLength(out) >= 45000) throw Error('Borrador excede 45 KB');
writeFileSync(target, out);
console.log(`${target}: ${tables.length} tablas, ${tables.reduce((n,t)=>n+t[2].length,0)} columnas; ${Buffer.byteLength(out)} bytes; ${files.length} migraciones`);
