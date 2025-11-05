<?php

declare(strict_types=1);

namespace App\Controller\Admin;

use Exception;
use Override;
use Shopsys\AdministrationBundle\Component\Attributes\CrudControllerExtension;
use Shopsys\AdministrationBundle\Component\Crud\Extension\CrudDeleteHookExtensionInterface;
use Shopsys\AdministrationBundle\Controller\AbstractCrudControllerExtension;
use Throwable;

#[CrudControllerExtension(crudController: OrderController::class)]
class OrderControllerExtension extends AbstractCrudControllerExtension implements CrudDeleteHookExtensionInterface
{
    #[Override]
    public function beforeDelete(object $entity): void
    {
        if ($entity->getNumber() === '1763472774') {
            $this->addInfoFlash(sprintf('Running pre-delete validation for order #%s...', $entity->getNumber()));
        }

        if ($entity->getNumber() === '1763472777') {
            throw new Exception(sprintf('Cannot delete order #%s - business rule violation', $entity->getNumber()));
        }
    }

    #[Override]
    public function afterDelete(object $entity): void
    {
        if ($entity->getNumber() === '1763472775') {
            $this->addSuccessFlash(sprintf('Order #%s deleted successfully with special cleanup performed', $entity->getNumber()));
        }

        if ($entity->getNumber() === '1763472778') {
            throw new Exception(sprintf('Cannot delete order #%s - business rule violation', $entity->getNumber()));
        }
    }

    #[Override]
    public function onDeleteError(object $entity, Throwable $e): void
    {
        if ($entity->getNumber() === '1763472777') {
            $this->addErrorFlash('Custom error message');
        }
    }
}
