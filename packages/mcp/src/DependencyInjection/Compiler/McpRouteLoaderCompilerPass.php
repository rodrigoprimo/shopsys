<?php

declare(strict_types=1);

namespace Shopsys\McpBundle\DependencyInjection\Compiler;

use Shopsys\McpBundle\Component\Routing\McpRouteLoader;
use Symfony\Component\DependencyInjection\Compiler\CompilerPassInterface;
use Symfony\Component\DependencyInjection\ContainerBuilder;

class McpRouteLoaderCompilerPass implements CompilerPassInterface
{
    public function process(ContainerBuilder $container): void
    {
        if (!$container->hasDefinition('mcp.server.route_loader')) {
            return;
        }

        $container->getDefinition('mcp.server.route_loader')->setClass(McpRouteLoader::class);
    }
}
