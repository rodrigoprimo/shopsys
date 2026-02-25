<?php

declare(strict_types=1);

namespace Shopsys\FrameworkBundle\Model\Blog\Article;

use Shopsys\FrameworkBundle\Component\Enum\AbstractEnum;

class BlogArticleStatusEnum extends AbstractEnum
{
    public const string STATUS_DRAFT = 'draft';
    public const string STATUS_PREVIEW = 'preview';
    public const string STATUS_PUBLISHED = 'published';

    /**
     * @return array<string, string>
     */
    public function getAllIndexedByTranslations(): array
    {
        return [
            t('Draft') => static::STATUS_DRAFT,
            t('Preview') => static::STATUS_PREVIEW,
            t('Published') => static::STATUS_PUBLISHED,
        ];
    }
}
