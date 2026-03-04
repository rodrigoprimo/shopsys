import { CategoryCard } from 'components/Blocks/Categories/CategoryCard';
import { SkeletonPageCatalog } from 'components/Blocks/Skeleton/SkeletonPageCatalog';
import { Webline } from 'components/Layout/Webline/Webline';
import { useNavigationQuery } from 'graphql/requests/navigation/queries/NavigationQuery.generated';

export const CatalogContent: FC = () => {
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
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
                {uniqueL1Categories.map((category) => (
                    <CategoryCard key={category.uuid} showChildren category={category} />
                ))}
            </div>
        </Webline>
    );
};
