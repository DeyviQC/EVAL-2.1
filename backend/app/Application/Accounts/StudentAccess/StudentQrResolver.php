<?php

declare(strict_types=1);

namespace App\Application\Accounts\StudentAccess;

/**
 * Turns the text read from a scanned QR into a student identity.
 *
 * This is the only piece that knows what a QR contains. EVAL ships its own
 * random-secret card ({@see EvalCardQrResolver}). When the school's existing
 * student QR format is known, add another implementation and register it in
 * {@see StudentQrResolvers::fromConfiguration()}; login, revocation, LAN-only
 * checks and throttling do not change.
 */
interface StudentQrResolver
{
    /** Stable short name stored with issued cards, e.g. "eval". */
    public function source(): string;

    /** Returns the retained identity id, or null when this resolver does not recognize the QR. */
    public function resolve(#[\SensitiveParameter] string $scanned): ?string;
}
