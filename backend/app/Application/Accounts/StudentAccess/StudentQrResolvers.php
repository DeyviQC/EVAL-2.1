<?php

declare(strict_types=1);

namespace App\Application\Accounts\StudentAccess;

use Illuminate\Database\Connection;

/** Tries each configured QR source in order, so EVAL cards and a school QR can both work during a transition. */
final class StudentQrResolvers implements StudentQrResolver
{
    /** @param list<StudentQrResolver> $resolvers */
    public function __construct(private array $resolvers)
    {
        if ($resolvers === []) {
            throw new \InvalidArgumentException('At least one QR source is required.');
        }
    }

    /** @param string $sources comma separated, e.g. "eval" (default) or later "school,eval". */
    public static function fromConfiguration(Connection $db, string $sources = 'eval'): self
    {
        $resolvers = [];
        foreach (array_filter(array_map('trim', explode(',', $sources))) as $source) {
            $resolvers[] = match ($source) {
                'eval' => new EvalCardQrResolver($db),
                // 'school'=>new SchoolQrResolver($db), // pending: format of the school's own student QR.
                default => throw new \InvalidArgumentException('Unknown student QR source.'),
            };
        }

        return new self($resolvers === [] ? [new EvalCardQrResolver($db)] : $resolvers);
    }

    public function source(): string
    {
        return implode(',', array_map(fn ($r) => $r->source(), $this->resolvers));
    }

    public function resolve(#[\SensitiveParameter] string $scanned): ?string
    {
        if ($scanned === '' || strlen($scanned) > 1024) {
            return null;
        }
        foreach ($this->resolvers as $resolver) {
            $id = $resolver->resolve($scanned);
            if ($id !== null) {
                return $id;
            }
        }

        return null;
    }
}
