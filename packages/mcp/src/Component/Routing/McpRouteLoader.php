<?php

declare(strict_types=1);

namespace Shopsys\McpBundle\Component\Routing;

use Symfony\Component\Config\Loader\Loader;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Route;
use Symfony\Component\Routing\RouteCollection;

class McpRouteLoader extends Loader
{
    public function __construct(
        protected readonly bool $httpTransportEnabled,
        protected readonly string $httpPath,
    ) {
        parent::__construct();
    }

    public function load(mixed $resource, ?string $type = null): RouteCollection
    {
        if (!$this->httpTransportEnabled) {
            return new RouteCollection();
        }

        $collection = new RouteCollection();

        // Shopsys constructs multiple routers in one kernel lifecycle, so the loader must stay stateless.
        $collection->add(
            '_mcp_endpoint',
            new Route(
                $this->httpPath,
                ['_controller' => 'mcp.server.controller::handle'],
                methods: [
                    Request::METHOD_GET,
                    Request::METHOD_POST,
                    Request::METHOD_DELETE,
                    Request::METHOD_OPTIONS,
                ],
            ),
        );

        return $collection;
    }

    public function supports(mixed $resource, ?string $type = null): bool
    {
        return 'mcp' === $type;
    }
}
