<?php
declare(strict_types=1);
namespace App\Application\Accounts;
use App\Application\Academic\AcademicCommandFailure;
use App\Infrastructure\Authentication\AuthenticatedActor;
use Illuminate\Database\Connection;
final class StudentImportDrafts {
 public function __construct(private Connection $db){}
 public function handle(AuthenticatedActor $actor,string $method,?string $id,array $input):array{
  if(!(new LocalAccountService($this->db))->own($actor)['can_manage'])throw new AcademicCommandFailure('forbidden');
  $query=$this->db->table('student_import_drafts')->where('actor_id',$actor->identityId);
  if($method==='GET'){
   if($id===null)return $query->where('row_count','>',0)->orderByDesc('updated_at')->limit(100)->get(['id','name','period_id','version','row_count','updated_at'])->map(fn($r)=>(array)$r)->all();
   $row=$query->where('id',$id)->first();if(!$row)throw new AcademicCommandFailure('not_found');return ['id'=>$row->id,'name'=>$row->name,'period_id'=>$row->period_id===null?null:(string)$row->period_id,'version'=>(int)$row->version,'table'=>json_decode($row->payload,true,512,JSON_THROW_ON_ERROR)];
  }
  if($method!=='POST'||$id===null||array_diff(array_keys($input),['name','period_id','version','table'])||!is_string($input['name']??null)||mb_strlen($input['name'])>255||!is_int($input['version']??null)||$input['version']<0)throw new AcademicCommandFailure('invalid_input');
  $table=$input['table']??null;$headers=['DNI','NOMBRE','GRADO','SECCION','USUARIO','TIPO_DOCUMENTO'];
  if(!is_array($table)||array_keys($table)!==['headers','rows']||$table['headers']!==$headers||!is_array($table['rows'])||!array_is_list($table['rows'])||count($table['rows'])>20000)throw new AcademicCommandFailure('invalid_input');
  foreach($table['rows'] as $row){if(!is_array($row)||!array_is_list($row)||count($row)!==6)throw new AcademicCommandFailure('invalid_input');foreach($row as $cell)if(!is_string($cell)||!mb_check_encoding($cell,'UTF-8')||mb_strlen($cell)>255)throw new AcademicCommandFailure('invalid_input');}
  $period=$input['period_id']??null;if($period!==null&&(!is_string($period)||!preg_match('/^[1-9][0-9]*$/D',$period)||!$this->db->table('academic_periods')->where('id',$period)->exists()))throw new AcademicCommandFailure('invalid_input');
  return $this->db->transaction(function()use($query,$id,$input,$table,$period,$actor){
   $row=$query->where('id',$id)->lockForUpdate()->first();
   if(($row===null&&$input['version']!==0)||($row!==null&&(int)$row->version!==$input['version']))throw new AcademicCommandFailure('stale_draft');
   if($row!==null&&$row->period_id!==null&&(string)$row->period_id!==$period)throw new AcademicCommandFailure('invalid_input');
   $values=['name'=>$input['name'],'period_id'=>$period,'payload'=>json_encode($table,JSON_THROW_ON_ERROR),'version'=>$input['version']+1,'row_count'=>count($table['rows']),'updated_at'=>gmdate('Y-m-d H:i:s')];
   if($row)$query->update($values);else $this->db->table('student_import_drafts')->insert(['id'=>$id,'actor_id'=>$actor->identityId]+$values);
   return ['version'=>$values['version']];
  });
 }
}
