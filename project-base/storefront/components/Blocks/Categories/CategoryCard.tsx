import { ExtendedNextLink } from 'components/Basic/ExtendedNextLink/ExtendedNextLink';
import { Image } from 'components/Basic/Image/Image';
import { getLinkType } from 'components/Blocks/SimpleNavigation/simpleNavigationUtils';
import { TIDs } from 'cypress/tids';
import { TypeImageFragment } from 'graphql/requests/images/fragments/ImageFragment.generated';
import { twJoin } from 'tailwind-merge';
import useTranslation from 'utils/i18n/useTranslationWrapper';
import { getStringWithoutTrailingSlash } from 'utils/parsing/stringWIthoutSlash';
import { twMergeCustom } from 'utils/twMerge';

export type CategoryCardCategory = {
    __typename?: 'Category';
    name: string;
    slug: string;
    mainImage?: TypeImageFragment | null;
    children?: CategoryCardCategory[];
};

type CategoryCardProps = {
    category: CategoryCardCategory;
    showChildren?: boolean;
    isLarge?: boolean;
};

export const CategoryCard: FC<CategoryCardProps> = ({ category, isLarge = false }) => {
    const { t } = useTranslation();
    const itemImage = category.mainImage ?? null;
    const href = getStringWithoutTrailingSlash(category.slug) + '/';
    const linkType = getLinkType(category.__typename);

    return (
        <ExtendedNextLink
            href={href}
            type={linkType}
            aria-label={t('Go to category {{ categoryName }}', {
                ns: 'accessibility',
                categoryName: category.name,
            })}
            className={twMergeCustom(
                'flex cursor-pointer flex-col items-center gap-5 rounded-xl text-center no-underline transition',
                'border-background-more bg-background-more text-text-default border',
                'hover:border-border-less hover:bg-background-default hover:text-text-default hover:no-underline',
                'vl:px-10 px-6 py-2.5 md:py-4',
                'aspect-square size-full max-h-[150px] lg:max-h-[200px]',
                isLarge ? 'vl:max-h-[590px] vl:py-5' : 'vl:max-h-[285px] vl:py-7',
            )}
        >
            {itemImage && (
                <div
                    data-tid={TIDs.simple_navigation_image}
                    className={twJoin(
                        'relative flex items-center justify-center',
                        'vl:size-full size-[60px] lg:size-[100px]',
                        isLarge ? 'vl:max-h-[500px] vl:max-w-[500px]' : 'lg:max-h-[180px] lg:max-w-[180px]',
                    )}
                >
                    <Image
                        fill
                        alt={itemImage.name || category.name}
                        className="object-contain mix-blend-multiply"
                        src={itemImage.url}
                        sizes={
                            isLarge
                                ? '(max-width: 768px) 60px, (max-width: 1023px) 100px, 500px'
                                : '(max-width: 768px) 60px, (max-width: 1023px) 100px, 180px'
                        }
                    />
                </div>
            )}

            <h3 className="h4 vl:line-clamp-1 line-clamp-2">{category.name}</h3>

            {category.children && category.children.length > 0 && (
                <ul className="flex flex-col gap-1">
                    {category.children.map((child) => (
                        <li key={child.slug}>
                            <ExtendedNextLink href={child.slug}>{child.name}</ExtendedNextLink>
                        </li>
                    ))}
                </ul>
            )}
        </ExtendedNextLink>
    );
};
