<?php

declare(strict_types=1);

namespace Tests\FrontendApiBundle\Functional\PhonePrefix;

use Shopsys\FrameworkBundle\Component\Domain\Domain;
use Shopsys\FrameworkBundle\Model\PhonePrefix\Settings\PhonePrefixSettingsFacade;
use Symfony\Component\Intl\Countries;
use Tests\FrontendApiBundle\Test\GraphQlTestCase;

class PhonePrefixesQueryTest extends GraphQlTestCase
{
    /**
     * @inject
     */
    private PhonePrefixSettingsFacade $phonePrefixSettingsFacade;

    public function testPhonePrefixesQueryReturnsEnabledPhonePrefixes(): void
    {
        $responseData = $this->getResponseDataForGraphQlType(
            $this->getResponseContentForGql(__DIR__ . '/graphql/PhonePrefixesQuery.graphql'),
            'phonePrefixes',
        );

        $domainLocale = $this->getLocaleForFirstDomain();

        self::assertCount(2, $responseData);
        self::assertSame('CZ', $responseData[0]['code']);
        self::assertSame('+420', $responseData[0]['dialCode']);
        self::assertSame(Countries::getName('CZ', $domainLocale), $responseData[0]['countryName']);
        self::assertSame('SK', $responseData[1]['code']);
        self::assertSame('+421', $responseData[1]['dialCode']);
        self::assertSame(Countries::getName('SK', $domainLocale), $responseData[1]['countryName']);

        $domainId = Domain::FIRST_DOMAIN_ID;
        $settingsData = $this->phonePrefixSettingsFacade->getByDomainId($domainId);
        $originalDefaultCode = $settingsData->defaultCode;

        try {
            $settingsData->defaultCode = 'SK';
            $this->phonePrefixSettingsFacade->edit($settingsData, $domainId);

            $responseDataWithUpdatedDefault = $this->getResponseDataForGraphQlType(
                $this->getResponseContentForGql(__DIR__ . '/graphql/PhonePrefixesQuery.graphql'),
                'phonePrefixes',
            );

            self::assertSame('SK', $responseDataWithUpdatedDefault[0]['code']);
        } finally {
            $settingsData->defaultCode = $originalDefaultCode;
            $this->phonePrefixSettingsFacade->edit($settingsData, $domainId);
        }
    }
}
