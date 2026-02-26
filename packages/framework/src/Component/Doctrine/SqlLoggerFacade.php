<?php

declare(strict_types=1);

namespace Shopsys\FrameworkBundle\Component\Doctrine;

use Doctrine\ORM\EntityManagerInterface;
use Shopsys\FrameworkBundle\Component\Doctrine\Exception\SqlLoggerAlreadyDisabledException;
use Shopsys\FrameworkBundle\Component\Doctrine\Exception\SqlLoggerAlreadyEnabledException;
use Symfony\Bridge\Doctrine\Middleware\Debug\DebugDataHolder;

class SqlLoggerFacade
{
    protected bool $isLoggerTemporarilyDisabled;

    public function __construct(
        protected readonly EntityManagerInterface $em,
        protected readonly DebugDataHolder $debugDataHolder,
    ) {
        $this->isLoggerTemporarilyDisabled = false;
    }

    public function temporarilyDisableLogging(): void
    {
        if ($this->isLoggerTemporarilyDisabled) {
            $message = 'Trying to disable already disabled SQL logger.';

            throw new SqlLoggerAlreadyDisabledException($message);
        }

        $this->debugDataHolder->reset();
        $this->isLoggerTemporarilyDisabled = true;
    }

    public function reenableLogging(): void
    {
        if (!$this->isLoggerTemporarilyDisabled) {
            $message = 'Trying to reenable already enabled SQL logger.';

            throw new SqlLoggerAlreadyEnabledException($message);
        }

        $this->isLoggerTemporarilyDisabled = false;
    }
}
