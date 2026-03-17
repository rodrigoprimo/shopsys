<?php

declare(strict_types=1);

namespace Shopsys\McpBundle;

use Override;
use Shopsys\McpBundle\DependencyInjection\Compiler\McpRouteLoaderCompilerPass;
use Symfony\Component\DependencyInjection\ContainerBuilder;
use Symfony\Component\HttpKernel\Bundle\Bundle;

class ShopsysMcpBundle extends Bundle
{
    #[Override]
    public function build(ContainerBuilder $container): void
    {
        parent::build($container);

        $container->addCompilerPass(new McpRouteLoaderCompilerPass());
    }
}
