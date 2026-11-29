<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Application\Academic\AcademicCommandFailure;
use App\Application\Accounts\StudentAccess\StudentAccessService;
use App\Http\Controllers\Academic\FoundationController;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Persistence\Academic\AcademicTransactionFailure;
use Illuminate\Database\Connection;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;

/**
 * GET  /student-access/sections              sections the actor may manage
 * GET  /student-access/sections/{id}         students of the section and their card status
 * POST /student-access/sections/{id}/issue   new cards for all (or {"student_ids":[...]}); secrets returned once
 * POST /student-access/students/{id}/revoke  lost card: QR and PIN stop working
 */
final class StudentAccessController
{
    public function __construct(private Connection $db) {}

    public static function matches(string $path): bool
    {
        return str_starts_with($path, '/student-access/');
    }

    public function handle(Request $request, AuthenticatedActor $actor): JsonResponse
    {
        try {
            $service = new StudentAccessService($this->db);
            $path = $request->getPathInfo();
            if ($request->query->all() !== []) {
                throw new AcademicCommandFailure('invalid_input');
            }
            if ($request->isMethod('GET') && $path === '/student-access/sections') {
                $data = $service->sections($actor);
            } elseif ($request->isMethod('GET') && preg_match('#^/student-access/sections/([1-9][0-9]*)$#D', $path, $m)) {
                $data = $service->classroom($actor, $m[1]);
            } elseif ($request->isMethod('POST') && preg_match('#^/student-access/sections/([1-9][0-9]*)/issue$#D', $path, $m)) {
                $data = $service->issue($actor, $m[1], $this->input($request));
            } elseif ($request->isMethod('POST') && preg_match('#^/student-access/students/([1-9][0-9]*)/revoke$#D', $path, $m)) {
                $this->input($request);
                $data = $service->revoke($actor, $m[1]);
            } else {
                throw new AcademicCommandFailure('not_found');
            }
            $response = new JsonResponse(['data' => $data]);
            $response->headers->set('Cache-Control', 'no-store, private');

            return $response;
        } catch (AcademicCommandFailure|AcademicTransactionFailure $e) {
            return FoundationController::failure($e);
        } catch (\Throwable) {
            return FoundationController::failure(new AcademicTransactionFailure('database_unavailable', bin2hex(random_bytes(16))));
        }
    }

    private function input(Request $request): array
    {
        $raw = trim($request->getContent());
        if ($raw === '') {
            return [];
        }
        try {
            $input = json_decode($raw, true, flags: JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new AcademicCommandFailure('invalid_input');
        }
        if (! str_starts_with($raw, '{') || ! is_array($input)) {
            throw new AcademicCommandFailure('invalid_input');
        }

        return $input;
    }
}
