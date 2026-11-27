<?php
declare(strict_types=1);
// Development-only upstream. Never serve files or infer TLS from client forwarding headers.
$secret=getenv('EVAL_PROXY_KEY');
if(!in_array(getenv('EVAL_UNIT'),['U11','Dev'],true) || getenv('EVAL_DB_ROLE')!=='runtime' || $_SERVER['REMOTE_ADDR']!=='127.0.0.1'
    || !is_string($secret) || strlen($secret)!==64 || !hash_equals($secret,$_SERVER['HTTP_X_EVAL_PROXY_KEY']??'')){
    http_response_code(403);header('Content-Type: application/json');echo '{"error":"invalid_proxy_request"}';return;
}
try{
    require dirname(__DIR__).'/bootstrap.php';
    $origin=getenv('EVAL_RUNTIME_ORIGIN')?:'';
    $origins=array_values(array_filter(array_map('trim',explode(',',$origin))));
    if(empty($origins))throw new RuntimeException('Invalid isolated origin');
    $parts=parse_url($origins[0]);
    if(($parts['scheme']??null)!=='https'||empty($parts['host'])||empty($parts['port']))throw new RuntimeException('Invalid isolated origin');
    $reqHost=$_SERVER['HTTP_X_FORWARDED_HOST']??($_SERVER['HTTP_HOST']??($parts['host'].':'.$parts['port']));
    $_SERVER['HTTPS']='on';$_SERVER['HTTP_HOST']=$reqHost;$_SERVER['SERVER_PORT']=(string)$parts['port'];
    \Illuminate\Http\Request::setTrustedProxies([],0);
    $request=\Illuminate\Http\Request::capture();
    $db=\Illuminate\Database\Capsule\Manager::connection();
    $sessionMinutes=(int)(getenv('EVAL_SESSION_MINUTES')?:30);
    $auth=new \App\Infrastructure\Authentication\LocalSessionAuthentication($db,
        new \Illuminate\Encryption\Encrypter(base64_decode(getenv('EVAL_RUNTIME_KEY')?:'',true),'AES-256-CBC'),
        $origin,$sessionMinutes,5,60,new \Illuminate\Hashing\BcryptHasher(['rounds'=>4]),
        // Student QR/PIN sign-in: only on school LAN origins (defaults to every runtime origin except the
        // EVAL_EXTERNAL_HOSTS teacher subdomain). Cloudflare requests are always refused.
        new \App\Infrastructure\Authentication\StudentQuickLogin($db,
            \App\Application\Accounts\StudentAccess\StudentQrResolvers::fromConfiguration($db,getenv('EVAL_STUDENT_QR_SOURCES')?:'eval'),
            getenv('EVAL_STUDENT_LOGIN_ORIGINS')?explode(',',getenv('EVAL_STUDENT_LOGIN_ORIGINS'))
                :array_values(array_filter($origins,static fn($o)=>!in_array(parse_url($o,PHP_URL_HOST),array_map('trim',explode(',',getenv('EVAL_EXTERNAL_HOSTS')?:'')),true))),null,
            getenv('EVAL_STUDENT_PASSWORD_LOGIN')?:'until_card'));
    // Retained local profiles support authorized history; no public U10/U11 writer is exposed.
    $compose=require dirname(__DIR__).'/routes/academic.php';
    $handler=$compose($auth,new \App\Http\Controllers\Academic\FoundationController($db,new \App\Infrastructure\Persistence\Academic\PersistedAcademicReferences($db),
        new \App\Infrastructure\Persistence\Academic\LocalIdentityLabels($db)));
    $app=new \Illuminate\Foundation\Application(dirname(__DIR__));
    // Explicit harness providers only; do not auto-discover packages or write repository caches.
    $manifest=new \Illuminate\Foundation\PackageManifest(new \Illuminate\Filesystem\Filesystem,dirname(__DIR__),null);
    $manifest->manifest=[];$app->instance(\Illuminate\Foundation\PackageManifest::class,$manifest);
    $app->instance('config',new \Illuminate\Config\Repository(['app'=>['name'=>'EVAL','env'=>'testing','debug'=>false,'providers'=>[]]]));
    $app->instance(\Illuminate\Contracts\Debug\ExceptionHandler::class,new class implements \Illuminate\Contracts\Debug\ExceptionHandler {
        public function report(\Throwable $e){}
        public function shouldReport(\Throwable $e){return false;}
        public function render($request,\Throwable $e){return new \Symfony\Component\HttpFoundation\JsonResponse(['error'=>'local_runtime_unavailable','correlation_id'=>bin2hex(random_bytes(16)),'automatic_retry'=>false],503);}
        public function renderForConsole($output,\Throwable $e){$output->writeln('Isolated runtime unavailable');}
    });
    $router=$app->make('router');
    $router->any('/{path?}',static fn(\Illuminate\Http\Request $request)=>$handler($request))->where('path','.*');
    $kernel=new class($app,$router) extends \Illuminate\Foundation\Http\Kernel {
        protected $bootstrappers=[\Illuminate\Foundation\Bootstrap\RegisterFacades::class,\Illuminate\Foundation\Bootstrap\BootProviders::class];
    };
    $response=$kernel->handle($request);$response->send();$kernel->terminate($request,$response);
}catch(\Throwable $e){
    http_response_code(503);header('Content-Type: application/json');
    echo json_encode(['error'=>'local_runtime_unavailable','correlation_id'=>bin2hex(random_bytes(16)),'automatic_retry'=>false]);
}
