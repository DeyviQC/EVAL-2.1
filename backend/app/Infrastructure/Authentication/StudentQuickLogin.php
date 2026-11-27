<?php
declare(strict_types=1);
namespace App\Infrastructure\Authentication;

use App\Application\Accounts\StudentAccess\StudentQrResolver;
use Illuminate\Auth\SessionGuard;
use Illuminate\Database\Connection;
use Illuminate\Session\EncryptedStore;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Student-only sign-in without a memorized password:
 *  - POST /auth/qr-login  {"code": "<text read from the QR>"}
 *  - POST /auth/pin-login {"dni": "12345678", "pin": "1234"}
 * Both work only from the school network origins and never for staff accounts.
 */
final class StudentQuickLogin
{
    public const PIN_FAILURES_BEFORE_LOCK=5;
    public const PIN_LOCK_SECONDS=900;
    /** School-wide brake on PIN guessing across many accounts. */
    public const PIN_GLOBAL_FAILURES=40;
    public const PIN_GLOBAL_WINDOW=300;
    public const QR_FAILURES=30;
    public const QR_WINDOW=60;
    /** @var list<string> */
    private array $lanOrigins;

    /**
     * @param list<string> $lanOrigins scheme://host[:port] values that belong to the school LAN.
     * @param string $passwordLogin student username/password login: "until_card" (default: allowed only until the
     *        student gets a card or PIN, so sections migrate as their cards are printed), "off" or "on".
     */
    public function __construct(private Connection $db,private StudentQrResolver $resolver,array $lanOrigins,
        private ?\Closure $clock=null,private string $passwordLogin='until_card')
    {
        if(!in_array($passwordLogin,['until_card','off','on'],true))throw new \InvalidArgumentException('Invalid student password login policy.');
        $this->lanOrigins=array_values(array_filter(array_map('trim',$lanOrigins)));
        if($this->lanOrigins===[])throw new \InvalidArgumentException('Student quick login needs at least one LAN origin.');
    }

    public function blocksPasswordLogin(string $id):bool
    {
        if($this->passwordLogin==='on'||!$this->isActiveStudent($id))return false;
        if($this->passwordLogin==='off')return true;
        return $this->db->table('student_access_cards')->where('identity_id',$id)->exists()
            ||$this->db->table('student_access_pins')->where('identity_id',$id)->exists();
    }

        public function handles(string $path):bool {return $path==='/auth/qr-login'||$path==='/auth/pin-login';}

    public function handle(Request $request,SessionGuard $guard,EncryptedStore $session,LocalUserProvider $provider):Response
    {
        if(!$request->isMethod('POST'))return $this->error('not_found',404);
        if(!$this->fromSchoolNetwork($request))return $this->error('school_network_required',403);
        try{$body=json_decode($request->getContent(),true,flags:JSON_THROW_ON_ERROR);}
        catch(\JsonException){return $this->error('invalid_request',400);}
        if(!is_array($body))return $this->error('invalid_request',400);
        $id=$request->getPathInfo()==='/auth/qr-login'?$this->qr($request,$body):$this->pin($body);
        if($id instanceof Response)return $id;
        $user=$provider->retrieveById($id);
        if(!$user||!$this->isActiveStudent($id))return $this->error('invalid_credentials',401);
        $guard->login($user,false);
        $session->put('credential_revision',CredentialRevision::current($this->db,(string)$user->getAuthIdentifier(),$user->getAuthPassword()));
        $session->regenerateToken();
        return new JsonResponse(['authenticated'=>true,'csrf_token'=>$session->token()]);
    }

    /** Requests through the Cloudflare tunnel (teachers' outside access) are never student LAN requests. */
    public function fromSchoolNetwork(Request $request):bool
    {
        foreach(['cf-ray','cf-connecting-ip','cf-ipcountry','cf-visitor'] as $header){if($request->headers->has($header))return false;}
        if(str_contains(strtolower((string)$request->headers->get('cdn-loop','')),'cloudflare'))return false;
        return in_array($request->getSchemeAndHttpHost(),$this->lanOrigins,true);
    }

    private function qr(Request $request,array $body):string|Response
    {
        if(array_keys($body)!==['code']||!is_string($body['code']))return $this->error('invalid_request',400);
        $bucket='student-qr|'.($request->getClientIp()??'unknown');
        if(!$this->bucketOpen($bucket,self::QR_FAILURES,self::QR_WINDOW))return $this->error('too_many_attempts',429);
        $id=$this->resolver->resolve($body['code']);
        if($id===null||!$this->isActiveStudent($id)){$this->bucketFailure($bucket,self::QR_WINDOW);return $this->error('invalid_credentials',401);}
        return $id;
    }

    private function pin(array $body):string|Response
    {
        $keys=array_keys($body);sort($keys);
        if($keys!==['dni','pin']||!is_string($body['dni'])||!is_string($body['pin']))return $this->error('invalid_request',400);
        $dni=trim($body['dni']);$pin=trim($body['pin']);
        if(!preg_match('/^[0-9]{8}$/D',$dni)||!preg_match('/^[0-9]{4}$/D',$pin))return $this->error('invalid_credentials',401);
        if(!$this->bucketOpen('student-pin|school',self::PIN_GLOBAL_FAILURES,self::PIN_GLOBAL_WINDOW))return $this->error('too_many_attempts',429);
        return $this->db->transaction(function()use($dni,$pin){
            $id=$this->db->table('local_credentials')->where('login',$dni)->value('id');
            $row=$id===null?null:$this->db->table('student_access_pins')->where('identity_id',$id)->lockForUpdate()->first();
            $now=$this->now();
            if($row!==null&&$row->locked_until!==null&&(int)$row->locked_until>$now)return $this->error('too_many_attempts',429);
            // Always pay the hash cost so unknown DNIs and wrong PINs look the same.
            $ok=password_verify($pin,$row->pin_hash??'$2y$10$RlsuqhXUFRmC4zPqBBQZIuN9RAvRUzWOtcOFCw2xt3hMxBqg.J/SK');
            if(!$ok||!$this->isActiveStudent((string)$id)){
                if($row!==null){
                    $failed=(int)$row->failed_attempts+1;
                    $this->db->table('student_access_pins')->where('identity_id',$id)->update($failed>=self::PIN_FAILURES_BEFORE_LOCK
                        ?['failed_attempts'=>0,'locked_until'=>$now+self::PIN_LOCK_SECONDS]:['failed_attempts'=>$failed]);
                }
                $this->bucketFailure('student-pin|school',self::PIN_GLOBAL_WINDOW);
                return $this->error('invalid_credentials',401);
            }
            $this->db->table('student_access_pins')->where('identity_id',$id)->update(['failed_attempts'=>0,'locked_until'=>null]);
            return (string)$id;
        });
    }

    private function isActiveStudent(string $id):bool
    {
        $roles=$this->db->table('local_role_grants')->where('identity_id',$id)->pluck('role')->all();
        return $roles===['student']&&$this->db->table('retained_identities')->where('id',$id)->value('credential_status')==='active';
    }

    private function bucketOpen(string $bucket,int $max,int $window):bool
    {
        $row=$this->db->table('local_login_limits')->where('id',hash('sha256',$bucket))->first();
        return $row===null||$this->now()-(int)$row->window_started>=$window||(int)$row->attempts<$max;
    }

    private function bucketFailure(string $bucket,int $window):void
    {
        $id=hash('sha256',$bucket);$now=$this->now();
        $this->db->transaction(function()use($id,$now,$window){
            $table=$this->db->table('local_login_limits');
            $table->insertOrIgnore(['id'=>$id,'attempts'=>0,'window_started'=>$now]);
            $row=$this->db->table('local_login_limits')->where('id',$id)->lockForUpdate()->first();
            $expired=$now-(int)$row->window_started>=$window;
            $this->db->table('local_login_limits')->where('id',$id)->update(['attempts'=>$expired?1:(int)$row->attempts+1,'window_started'=>$expired?$now:$row->window_started]);
        });
    }

    private function now():int {return $this->clock?($this->clock)():time();}
    private function error(string $category,int $status):Response {return new JsonResponse(['error'=>$category],$status);}
}
