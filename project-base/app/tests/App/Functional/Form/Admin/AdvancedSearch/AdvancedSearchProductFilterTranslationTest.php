<?php

declare(strict_types=1);

namespace Tests\App\Functional\Form\Admin\AdvancedSearch;

use Shopsys\FrameworkBundle\Model\AdvancedSearch\Exception\AdvancedSearchTranslationNotFoundException;
use Shopsys\FrameworkBundle\Model\Product\AdvancedSearch\ProductAdvancedSearchConfig;
use Shopsys\FrameworkBundle\Model\Product\AdvancedSearch\ProductAdvancedSearchFilterTranslation;
use Tests\App\Test\FunctionalTestCase;

class AdvancedSearchProductFilterTranslationTest extends FunctionalTestCase
{
    /**
     * @inject
     */
    private ProductAdvancedSearchConfig $advancedSearchConfig;

    /**
     * @inject
     */
    private ProductAdvancedSearchFilterTranslation $productAdvancedSearchFilterTranslation;

    public function testTranslateFilterName(): void
    {
        foreach ($this->advancedSearchConfig->getAllFilters() as $filter) {
            $this->assertNotEmpty(
                $this->productAdvancedSearchFilterTranslation->translateFilterName($filter->getName()),
            );
        }
    }

    public function testTranslateFilterNameNotFoundException(): void
    {
        $advancedSearchTranslator = new ProductAdvancedSearchFilterTranslation();

        $this->expectException(AdvancedSearchTranslationNotFoundException::class);
        $advancedSearchTranslator->translateFilterName('nonexistingFilterName');
    }
}
