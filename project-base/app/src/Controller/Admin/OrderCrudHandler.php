<?php

declare(strict_types=1);

namespace App\Controller\Admin;

use Override;
use Shopsys\AdministrationBundle\Component\Crud\Handler\CrudHandlerInterface;
use Shopsys\FrameworkBundle\Model\Order\OrderFacade;

class OrderCrudHandler implements CrudHandlerInterface
{
    /**
     * @param \App\Model\Order\OrderFacade $orderFacade
     */
    public function __construct(private readonly OrderFacade $orderFacade)
    {
    }

    #[Override]
    public function delete(object $entity): void
    {
        $this->orderFacade->deleteById($entity->getId());
    }

    #[Override]
    public function getById(int $id): object
    {
        return $this->orderFacade->getById($id);
    }
}
