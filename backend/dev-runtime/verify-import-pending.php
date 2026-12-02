<?php
declare(strict_types=1);
require __DIR__.'/config.php';if(!evalDevBinding(getenv())||getenv('EVAL_DB_ROLE')!=='runtime')exit(2);
require dirname(__DIR__).'/bootstrap.php';$db=Illuminate\Database\Capsule\Manager::connection();
$credential=$db->table('local_credentials')->where('login','subdirector')->first();
$actor=new App\Infrastructure\Authentication\AuthenticatedActor((string)$credential->id,['vice_principal'],App\Infrastructure\Authentication\CredentialRevision::current($db,(string)$credential->id,$credential->password));
$service=new App\Application\Accounts\StudentImportDrafts($db);$id=bin2hex(random_bytes(16));$db->beginTransaction();
try{
 $table=['headers'=>['DNI','NOMBRE','GRADO','SECCION','USUARIO','TIPO_DOCUMENTO'],'rows'=>[['123','Alumna de prueba','1','A','','DNI']]];
 $input=['name'=>'Verification only','period_id'=>null,'version'=>0,'table'=>$table];
 if($service->handle($actor,'POST',$id,$input)['version']!==1)throw new RuntimeException('Create');
 if($service->handle($actor,'GET',$id,[])['table']!=$table)throw new RuntimeException('Reload');
 try{$service->handle($actor,'POST',$id,$input);throw new RuntimeException('Stale write accepted');}catch(App\Application\Academic\AcademicCommandFailure $e){if($e->category!=='stale_draft')throw $e;}
 $input['version']=1;$input['table']['rows'][0][0]='CE123456';$input['table']['rows'][0][5]='CE';
 $service->handle($actor,'POST',$id,$input);
 if($service->handle($actor,'GET',$id,[])['table']['rows'][0][5]!=='CE')throw new RuntimeException('CE persistence');
 $input['version']=2;$input['table']['headers'][]='PASSWORD';
 try{$service->handle($actor,'POST',$id,$input);throw new RuntimeException('Secret column accepted');}catch(App\Application\Academic\AcademicCommandFailure $e){if($e->category!=='invalid_input')throw $e;}
 echo "Pending storage: create, reload, optimistic conflict, CE persistence and secret-column rejection passed; transaction rolled back.\n";
}finally{$db->rollBack();}
