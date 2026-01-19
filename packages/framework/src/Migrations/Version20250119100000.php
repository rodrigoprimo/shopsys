<?php

declare(strict_types=1);

namespace Shopsys\FrameworkBundle\Migrations;

use Doctrine\DBAL\Schema\Schema;
use Override;
use Shopsys\MigrationBundle\Component\Doctrine\Migrations\AbstractMigration;
use Symfony\Component\DependencyInjection\ContainerAwareInterface;

class Version20250119100000 extends AbstractMigration implements ContainerAwareInterface
{
    use MultidomainMigrationTrait;

    private const PAGE_SLUGS_BY_LOCALE = [
        'cs' => 'katalog',
        'sk' => 'katalog',
        'en' => 'catalog',
    ];

    /**
     * @param \Doctrine\DBAL\Schema\Schema $schema
     */
    #[Override]
    public function up(Schema $schema): void
    {
        $this->sql('INSERT INTO seo_pages (page_name, default_page) VALUES (:pageName, true)', [
            'pageName' => 'Catalog',
        ]);
        $seoPageId = $this->connection->lastInsertId('seo_pages_id_seq');

        foreach ($this->getAllDomainIds() as $domainId) {
            $locale = $this->getDomainLocale($domainId);

            $pageSlug = self::PAGE_SLUGS_BY_LOCALE[$locale] ?? self::PAGE_SLUGS_BY_LOCALE['en'];

            $this->sql('
                INSERT INTO seo_page_domains (
                    seo_page_id,
                    domain_id,
                    page_slug,
                    seo_title,
                    seo_meta_description,
                    canonical_url,
                    seo_og_title,
                    seo_og_description
                )
                VALUES (:seoPageId, :domainId, :pageSlug, null, null, null, null, null)
            ', [
                'seoPageId' => $seoPageId,
                'domainId' => $domainId,
                'pageSlug' => $pageSlug,
            ]);

            $this->sql('
                INSERT INTO friendly_urls (
                    domain_id,
                    slug,
                    route_name,
                    entity_id,
                    main,
                    redirect_to,
                    redirect_code,
                    last_modification
                )
                VALUES (:domainId, :pageSlug, :routeName, :entityId, true, null, null, null)
            ', [
                'domainId' => $domainId,
                'pageSlug' => $pageSlug,
                'routeName' => 'front_page_seo',
                'entityId' => $seoPageId,
            ]);
        }
    }
}
