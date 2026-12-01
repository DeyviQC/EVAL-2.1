<?php

declare(strict_types=1);
use App\Application\Academic\AcademicCommandFailure;
use App\Http\Controllers\Academic\AcademicNotificationsController;
use App\Http\Controllers\Academic\ActivityDeliveryController;
use App\Http\Controllers\Academic\ClassroomReportController;
use App\Http\Controllers\Academic\CourseWeeksController;
use App\Http\Controllers\Academic\FoundationController;
use App\Http\Controllers\Academic\MaterialController;
use App\Http\Controllers\Academic\MaterialObservationsController;
use App\Http\Controllers\Academic\ResourceWeekController;
use App\Http\Controllers\Academic\SchoolCalendarController;
use App\Http\Controllers\LocalAccountController;
use App\Http\Controllers\StudentAccessController;
use App\Infrastructure\Authentication\LocalSessionAuthentication;
use App\Infrastructure\Persistence\Academic\AcademicTransactionFailure;
use App\Infrastructure\Persistence\Academic\LocalMaterialStorage;
use Illuminate\Database\Capsule\Manager;
use Symfony\Component\HttpFoundation\Request;

/** Explicit composition port for the isolated adapter; no Laravel kernel/listener is installed. */
return static function (LocalSessionAuthentication $authentication, FoundationController $controller): Closure {
    return static fn (Request $request) => $authentication->handle($request, function ($actor) use ($request, $controller) {
        // The director is an observer. Authentication is handled outside this
        // dispatch; every business mutation is denied before any controller runs.
        if (! in_array($request->getMethod(), ['GET', 'HEAD'], true) && in_array('director_admin', $actor->roles, true)) {
            return FoundationController::failure(new AcademicCommandFailure('forbidden'));
        }
        if (preg_match('#^/academic/my-courses/[1-9][0-9]*/weeks(?:/(?:material|activity))?$#', $request->getPathInfo())) {
            $root = getenv('EVAL_MATERIAL_ROOT');
            if (! $root) {
                return FoundationController::failure(new AcademicTransactionFailure('storage_unavailable', bin2hex(random_bytes(16))));
            }
            try {
                return (new CourseWeeksController(Manager::connection(), new LocalMaterialStorage($root)))->handle($request, $actor);
            } catch (Throwable $e) {
                return FoundationController::failure(new AcademicTransactionFailure('storage_unavailable', bin2hex(random_bytes(16)), $e));
            }
        }
        if (str_starts_with($request->getPathInfo(), '/academic/resource-weeks/')) {
            $root = getenv('EVAL_MATERIAL_ROOT');
            if (! $root) {
                return FoundationController::failure(new AcademicTransactionFailure('storage_unavailable', bin2hex(random_bytes(16))));
            }
            try {
                return (new ResourceWeekController(Manager::connection(), new LocalMaterialStorage($root)))->handle($request, $actor);
            } catch (Throwable $e) {
                return FoundationController::failure(new AcademicTransactionFailure('storage_unavailable', bin2hex(random_bytes(16)), $e));
            }
        }
        if (preg_match('#^/academic/(?:periods/[1-9][0-9]*/(?:calendar|calendar-drafts)|calendar-drafts/[1-9][0-9]*(?:/(?:edit|publish))?|calendar-revisions/[1-9][0-9]*)$#', $request->getPathInfo())) {
            return (new SchoolCalendarController(Manager::connection()))->handle($request, $actor);
        }
        if (str_starts_with($request->getPathInfo(), '/supervision/')) {
            $root = getenv('EVAL_MATERIAL_ROOT');
            if (! $root) {
                return FoundationController::failure(new AcademicTransactionFailure('storage_unavailable', bin2hex(random_bytes(16))));
            }

            return (new MaterialObservationsController(Manager::connection(), new LocalMaterialStorage($root)))->handle($request, $actor);
        }
        if ($request->getPathInfo() === '/notifications' || str_starts_with($request->getPathInfo(), '/notifications/')) {
            return (new AcademicNotificationsController(Manager::connection()))->handle($request, $actor);
        }
        if (str_starts_with($request->getPathInfo(), '/reports/')) {
            return (new ClassroomReportController(Manager::connection()))->handle($request, $actor);
        }
        if (str_starts_with($request->getPathInfo(), '/education/')) {
            $root = getenv('EVAL_MATERIAL_ROOT');
            if (! $root) {
                return FoundationController::failure(new AcademicTransactionFailure('storage_unavailable', bin2hex(random_bytes(16))));
            }
            try {
                return (new ActivityDeliveryController(Manager::connection(), new LocalMaterialStorage(dirname($root).DIRECTORY_SEPARATOR.'deliveries'), new LocalMaterialStorage($root)))->handle($request, $actor);
            } catch (Throwable $e) {
                return FoundationController::failure(new AcademicTransactionFailure('storage_unavailable', bin2hex(random_bytes(16)), $e));
            }
        }
        if (StudentAccessController::matches($request->getPathInfo())) {
            return (new StudentAccessController(Manager::connection()))->handle($request, $actor);
        }
        if (preg_match('#^/(?:users(?:/.*)?|account(?:/.*)?)$#', $request->getPathInfo())) {
            return (new LocalAccountController(Manager::connection()))->handle($request, $actor);
        }
        if (preg_match('#^/academic/(?:my-courses/[1-9][0-9]*/(?:materials|library)|materials/[1-9][0-9]*(?:/(?:file|file-versions|replace-file|maintenance|revisions|edit|withdraw|restore))?)$#', $request->getPathInfo())) {
            $root = getenv('EVAL_MATERIAL_ROOT');
            if (! $root) {
                return FoundationController::failure(new AcademicTransactionFailure('storage_unavailable', bin2hex(random_bytes(16))));
            }
            try {
                $storage = new LocalMaterialStorage($root);

                return (new MaterialController(Manager::connection(), $storage))->handle($request, $actor);
            } catch (Throwable $e) {
                return FoundationController::failure(new AcademicTransactionFailure('storage_unavailable', bin2hex(random_bytes(16)), $e));
            }
        }

        return $controller->handle($request, $actor);
    });
};
