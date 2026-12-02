<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Application\Academic\AcademicCommandFailure;
use App\Application\Academic\Queries\AcademicNavigationQuery;
use App\Application\Academic\Queries\DashboardOverview;
use App\Application\Academic\Queries\StudentDashboardQuery;
use App\Application\Academic\Queries\StudentTasksQuery;
use App\Application\Accounts\LocalAccountService;
use App\Http\Controllers\Academic\FoundationController;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Persistence\Academic\AcademicLockSet;
use App\Infrastructure\Persistence\Academic\AcademicTransactionFailure;
use App\Infrastructure\Persistence\Academic\LocalIdentityLabels;
use Illuminate\Database\Connection;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;

final class LocalAccountController
{
    public function __construct(private Connection $db) {}

    public function handle(Request $request, ?AuthenticatedActor $actor): JsonResponse
    {
        try {
            if($request->getPathInfo()==='/users/import-preview'){
                if(!$actor)throw new AcademicCommandFailure('unauthenticated');
                $own=(new LocalAccountService($this->db))->own($actor);
                if(!$own['can_manage'])throw new AcademicCommandFailure('forbidden');
                if(!$request->isMethod('POST')||$request->query->all()||$request->request->all()||array_keys($request->files->all())!==['file'])throw new AcademicCommandFailure('invalid_input');
                $file=$request->files->get('file');
                if(!$file instanceof \Symfony\Component\HttpFoundation\File\UploadedFile||!$file->isValid()||strtolower($file->getClientOriginalExtension())!=='xlsx'||$file->getSize()>10*1024*1024)throw new AcademicCommandFailure('invalid_xlsx');
                $data=(new \App\Application\Accounts\XlsxPreview())->read($file->getPathname());
                $response=new JsonResponse(['data'=>$data]);$response->headers->set('Cache-Control','no-store, private');return $response;
            }
            if (! $actor) {
                throw new AcademicCommandFailure('unauthenticated');
            }$service = new LocalAccountService($this->db);
            $path = $request->getPathInfo();
            $raw = trim($request->getContent());
            $input = [];
            if ($raw !== '') {
                try {
                    $input = json_decode($raw, true, flags: JSON_THROW_ON_ERROR);
                } catch (\JsonException) {
                    throw new AcademicCommandFailure('invalid_input');
                }if (! str_starts_with($raw, '{') || ! is_array($input)) {
                    throw new AcademicCommandFailure('invalid_input');
                }
            }
            if(preg_match('#^/users/import-drafts(?:/([a-f0-9]{32}))?$#D',$path,$draftMatch)&&$request->query->all()===[]){
                $data=(new \App\Application\Accounts\StudentImportDrafts($this->db))->handle($actor,$request->getMethod(),$draftMatch[1]??null,$input);
            } elseif ($request->isMethod('GET') && $input === []) {
                if ($path === '/account' && $request->query->all() === []) {
                    $data = $service->own($actor);
                } elseif ($path === '/account/bootstrap' && $request->query->all() === []) {
                    $data = ['account' => $service->own($actor), 'role' => $service->dashboardRole($actor)['role'], 'navigation' => (new AcademicNavigationQuery($this->db))->get($actor)];
                } elseif ($path === '/account/role' && $request->query->all() === []) {
                    $data = $service->dashboardRole($actor);
                } elseif ($path === '/account/overview' && $request->query->all() === []) {
                    $data = (new DashboardOverview($this->db))->get($actor);
                } elseif ($path === '/account/student-dashboard' && $request->query->all() === []) {
                    $data = (new StudentDashboardQuery($this->db, new LocalIdentityLabels($this->db)))->get($actor);
                } elseif ($path === '/account/student-tasks' && $request->query->all() === []) {
                    $data = (new StudentTasksQuery($this->db, new LocalIdentityLabels($this->db)))->get($actor);
                } elseif ($path === '/users') {
                    $data = $service->directory($actor, $request->query->all());
                } else {
                    throw new AcademicCommandFailure('not_found');
                }
            } elseif ($request->isMethod('POST') && $request->query->all() === []) {
                if ($path === '/users') {
                    $data = $service->execute($actor, 'created', null, $input);
                } elseif ($path === '/account/password') {
                    $data = $service->execute($actor, 'password_changed', null, $input);
                } elseif (preg_match('#^/users/([1-9][0-9]*)/(reset-password|deactivate|reactivate)$#D', $path, $m)) {
                    try {
                        $id = AcademicLockSet::id($m[1]);
                    } catch (\InvalidArgumentException) {
                        throw new AcademicCommandFailure('invalid_input');
                    }
                    $data = $service->execute($actor, match ($m[2]) {
                        'reset-password' => 'password_reset','deactivate' => 'deactivated','reactivate' => 'reactivated'
                    }, $id, $input);
                } else {
                    throw new AcademicCommandFailure('not_found');
                }
            } else {
                throw new AcademicCommandFailure('invalid_input');
            }
            $response = new JsonResponse(['data' => $data]);
            $response->headers->set('Cache-Control', 'no-store, private');

            return $response;
        } catch (AcademicCommandFailure|AcademicTransactionFailure $e) {
            return FoundationController::failure($e);
        } catch (\Throwable $e) {
            return FoundationController::failure(new AcademicTransactionFailure('database_unavailable', bin2hex(random_bytes(16)), $e));
        }
    }
}
