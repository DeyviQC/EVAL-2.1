<?php

declare(strict_types=1);

namespace App\Http\Controllers\Academic;

use App\Application\Academic\AcademicCommandFailure;
use App\Application\Academic\Commands\ActivityDelivery;
use App\Application\Academic\Commands\DeliveryAssessment;
use App\Application\Academic\Commands\FoundationCommandChecks;
use App\Http\StoredFileResponse;
use App\Infrastructure\Authentication\AuthenticatedActor;
use App\Infrastructure\Persistence\Academic\AcademicLockSet;
use App\Infrastructure\Persistence\Academic\AcademicTransactionFailure;
use App\Infrastructure\Persistence\Academic\LocalMaterialStorage;
use Illuminate\Database\Connection;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

final class ActivityDeliveryController
{
    public function __construct(private Connection $db, private LocalMaterialStorage $storage, private ?LocalMaterialStorage $materialStorage = null) {}

    public function handle(Request $r, AuthenticatedActor $actor): Response
    {
        try {
            $service = new ActivityDelivery($this->db, $this->storage, $this->materialStorage);
            $path = $r->getPathInfo();
            if ($r->isMethod('GET')) {
                FoundationCommandChecks::fields($r->query->all(), $path === '/education/courses' ? ['after', 'grade_id', 'section_id'] : (preg_match('#^/education/(?:versions|activity-attachments)/[1-9][0-9]*/file$#D', $path) ? ['disposition'] : ['after']));
                if ($r->getContent() !== '' || $r->files->all() || $r->request->all()) {
                    throw new AcademicCommandFailure('invalid_input');
                }$after = $r->query->all()['after'] ?? null;
                if ($after !== null) {
                    $after = AcademicLockSet::id($after);
                }
                if ($path === '/education/courses') {
                    $data = $service->courses($actor, $after, array_diff_key($r->query->all(), ['after' => true]));
                } elseif ($path === '/education/classrooms') {
                    if ($after !== null) {
                        throw new AcademicCommandFailure('invalid_input');
                    }$data = $service->classrooms($actor);
                } elseif (preg_match('#^/education/activities/([1-9][0-9]*)/pending-students$#D', $path, $m)) {
                    $data = $service->pendingStudents($actor, $m[1], $after);
                } elseif (preg_match('#^/education/activities/([1-9][0-9]*)/attachments$#D', $path, $m)) {
                    if ($after !== null) {
                        throw new AcademicCommandFailure('invalid_input');
                    }$data = $service->attachments($actor, $m[1]);
                } elseif (preg_match('#^/education/activities/([1-9][0-9]*)$#D', $path, $m)) {
                    if ($after !== null) {
                        throw new AcademicCommandFailure('invalid_input');
                    }$data = $service->view($actor, $service->activity($actor, $m[1]));
                } elseif (preg_match('#^/education/courses/([1-9][0-9]*)/activities$#D', $path, $m)) {
                    $data = $service->activities($actor, $m[1], $after);
                } elseif (preg_match('#^/education/activities/([1-9][0-9]*)/deliveries$#D', $path, $m)) {
                    $data = $service->deliveries($actor, $m[1], $after);
                } elseif (preg_match('#^/education/deliveries/([1-9][0-9]*)/assessments$#D', $path, $m)) {
                    $data = (new DeliveryAssessment($this->db))->history($actor, $m[1], $after);
                } elseif (preg_match('#^/education/deliveries/([1-9][0-9]*)/versions$#D', $path, $m)) {
                    $data = $service->versions($actor, $m[1], $after);
                } elseif (preg_match('#^/education/activity-attachments/([1-9][0-9]*)/file$#D', $path, $m)) {
                    $disposition = $r->query->all()['disposition'] ?? 'attachment';
                    if (! in_array($disposition, ['attachment', 'inline'], true)) {
                        throw new AcademicCommandFailure('invalid_input');
                    }[$file,$row] = $service->attachmentFile($actor, $m[1]);
                    if ($disposition === 'inline' && ! in_array($row['mime'], ['application/pdf', 'image/jpeg', 'image/png', 'video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'], true)) {
                        $disposition = 'attachment';
                    }

                    return StoredFileResponse::make($r, $file, $row, $disposition, 'material', str_starts_with($row['mime'], 'video/') ? "sandbox; default-src 'none'; media-src 'self'" : "sandbox; default-src 'none'");
                } elseif (preg_match('#^/education/versions/([1-9][0-9]*)/file$#D', $path, $m)) {
                    $disposition = $r->query->all()['disposition'] ?? 'attachment';
                    if (! in_array($disposition, ['attachment', 'inline'], true)) {
                        throw new AcademicCommandFailure('invalid_input');
                    }[$file,$row] = $service->file($actor, $m[1]);
                    if ($disposition === 'inline' && ! in_array($row['mime'], ['application/pdf', 'image/jpeg', 'image/png'], true)) {
                        $disposition = 'attachment';
                    }

                    return StoredFileResponse::make($r, $file, $row, $disposition, 'evidence', "sandbox; default-src 'none'");
                } else {
                    throw new AcademicCommandFailure('not_found');
                }

                return new JsonResponse(['data' => $data]);
            }
            if (! $r->isMethod('POST') || $r->query->all()) {
                throw new AcademicCommandFailure('invalid_input');
            }
            if (preg_match('#^/education/activities/([1-9][0-9]*)/attachments$#D', $path, $m)) {
                FoundationCommandChecks::fields($r->files->all(), ['file'], ['file']);
                $file = $r->files->get('file');
                if (! $file instanceof UploadedFile || ! $file->isValid()) {
                    throw new AcademicCommandFailure('invalid_file');
                }
                if ($r->request->all()) {
                    throw new AcademicCommandFailure('invalid_input');
                }
                $data = $service->addAttachment($actor, $m[1], $file->getPathname(), $file->getClientOriginalName());
            } elseif (preg_match('#^/education/activities/([1-9][0-9]*)/deliveries$#D', $path, $m)) {
                FoundationCommandChecks::fields($r->files->all(), ['file']);
                $file = $r->files->get('file');
                if ($file !== null && (! $file instanceof UploadedFile || ! $file->isValid())) {
                    throw new AcademicCommandFailure('invalid_file');
                }$input = $r->request->all();
                if ($r->getContent() !== '' && ! str_starts_with($r->headers->get('Content-Type', ''), 'multipart/form-data')) {
                    throw new AcademicCommandFailure('invalid_input');
                }
                $data = $service->write($actor, 'submit', $m[1], $input, $file?->getPathname(), $file?->getClientOriginalName());
            } else {
                if ($r->files->all()) {
                    throw new AcademicCommandFailure('invalid_input');
                }$raw = trim($r->getContent());
                try {
                    $input = json_decode($raw, true, flags: JSON_THROW_ON_ERROR);
                } catch (\JsonException) {
                    throw new AcademicCommandFailure('invalid_input');
                }if (! str_starts_with($raw, '{') || ! is_array($input)) {
                    throw new AcademicCommandFailure('invalid_input');
                }
                if (preg_match('#^/education/courses/([1-9][0-9]*)/activities$#D', $path, $m)) {
                    $data = $service->write($actor, 'publish', $m[1], $input);
                } elseif (preg_match('#^/education/deliveries/([1-9][0-9]*)/assessments$#D', $path, $m)) {
                    $data = (new DeliveryAssessment($this->db))->assess($actor, $m[1], $input);
                } elseif (preg_match('#^/education/activities/([1-9][0-9]*)/close$#D', $path, $m)) {
                    $data = $service->write($actor, 'close', $m[1], $input);
                } else {
                    throw new AcademicCommandFailure('not_found');
                }
            }

            return new JsonResponse(['data' => $data], 201);
        } catch (\InvalidArgumentException) {
            return FoundationController::failure(new AcademicCommandFailure('invalid_input'));
        } catch (AcademicCommandFailure|AcademicTransactionFailure $e) {
            return FoundationController::failure($e);
        } catch (\Throwable $e) {
            return FoundationController::failure(new AcademicTransactionFailure('database_unavailable', bin2hex(random_bytes(16)), $e));
        }
    }
}
