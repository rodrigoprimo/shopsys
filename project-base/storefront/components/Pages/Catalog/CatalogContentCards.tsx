import { ExtendedNextLink } from 'components/Basic/ExtendedNextLink/ExtendedNextLink';
import { CategoryCard } from 'components/Blocks/Categories/CategoryCard';
import { SkeletonPageCatalog } from 'components/Blocks/Skeleton/SkeletonPageCatalog';
import { Webline } from 'components/Layout/Webline/Webline';
import { useNavigationQuery } from 'graphql/requests/navigation/queries/NavigationQuery.generated';

export const CatalogContentCards: FC = () => {
    const [{ data: navigationData, fetching: isNavigationFetching }] = useNavigationQuery();

    if (isNavigationFetching) {
        return <SkeletonPageCatalog />;
    }

    if (!navigationData) {
        return null;
    }

    const l1Categories = navigationData.navigation.flatMap((navItem) =>
        navItem.categoriesByColumns.flatMap((column) => column.categories),
    );

    const uniqueL1Categories = l1Categories.filter(
        (category, index, self) => index === self.findIndex((c) => c.uuid === category.uuid),
    );

    return (
        <Webline>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {uniqueL1Categories.map((category) => (
                    <div key={category.uuid} className="flex flex-col">
                        <CategoryCard
                            category={{
                                __typename: 'Category',
                                slug: category.slug,
                                name: category.name,
                                mainImage: category.mainImage,
                            }}
                        />

                        {category.children.length > 0 && (
                            <ul className="mt-3 flex flex-col gap-1 pl-2">
                                {category.children.map((child) => (
                                    <li key={child.slug}>
                                        <ExtendedNextLink
                                            className="text-textSecondary hover:text-textPrimary text-sm no-underline hover:underline"
                                            href={child.slug}
                                            type="category"
                                        >
                                            {child.name}
                                        </ExtendedNextLink>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                ))}
            </div>
        </Webline>
    );
};
