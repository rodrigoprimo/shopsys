<?php

declare(strict_types=1);

namespace App\Controller\Admin;

use App\Model\Order\Order;
use Override;
use Shopsys\AdministrationBundle\Component\Action\RowAction;
use Shopsys\AdministrationBundle\Component\Attributes\CrudController;
use Shopsys\AdministrationBundle\Component\Config\CrudConfig;
use Shopsys\AdministrationBundle\Component\Datagrid\Datagrid;
use Shopsys\AdministrationBundle\Component\Datagrid\OrderingEnum;
use Shopsys\AdministrationBundle\Controller\AbstractCrudController;

#[CrudController(entityClass: Order::class)]
class OrderController extends AbstractCrudController
{
    #[Override]
    public function configure(CrudConfig $config): void
    {
        $config
            ->setMenuTitle('Test CRUD delete')
            ->setRoutePrefix('crud')
            ->registerHandler(OrderCrudHandler::class)
        ;
    }

    #[Override]
    protected function configureDatagrid(Datagrid $datagrid): void
    {
        $datagrid->add('number');
        $datagrid->add('deleted');

        $datagrid->setDefaultOrder('deleted', OrderingEnum::DESC);

        $datagrid->add('note', [
            'virtual' => true,
            'transform' => function ($value, $row) {
                return match ($row['number']) {
                    '1763472779' => 'Delete action disabled - Custom message',
                    '1763472774' => 'Custom beforeDelete hook message',
                    '1763472775' => 'Custom afterDelete success message',
                    '1763472777' => 'Before hook throws exception - custom error message',
                    '1763472778' => 'After hook throws exception - automatic error message',
                    default => '',
                };
            },
        ]);

        $datagrid->actions()->update('delete', function (RowAction $action) {
            return $action
                ->addCallback(function ($row, RowAction $action): void {
                    if ($row['number'] === '1763472779') {
                        $action->disableWithMessage('This order is protected and cannot be deleted');
                    }

                    if ($row['deleted'] === true) {
                        $action->disableWithMessage('Order is already deleted');
                    }
                });
        });
    }
}
