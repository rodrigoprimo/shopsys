import { SkeletonModuleBreadcrumbs } from './SkeletonModuleBreadcrumbs';
import { Skeleton } from 'components/Basic/Skeleton/Skeleton';
import { VerticalStack } from 'components/Layout/VerticalStack/VerticalStack';
import { Webline } from 'components/Layout/Webline/Webline';

export const SkeletonPageOrderDetailPublic: FC = () => (
    <>
        <SkeletonModuleBreadcrumbs count={2} />

        <Webline width="lg">
            <VerticalStack gap="sm">
                <div className="flex flex-col items-center gap-4">
                    <Skeleton className="size-14 rounded-full" />
                    <Skeleton className="h-8 w-72 lg:h-10" />
                    <Skeleton className="h-6 w-2/3 max-w-140" />
                    <Skeleton className="h-12 w-44 rounded-md" />
                </div>

                <div className="bg-skeleton-less mt-3 rounded-xl p-5 lg:p-6">
                    <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                        <div className="space-y-2">
                            <Skeleton className="h-5 w-2/3" />
                            <Skeleton className="h-7 w-3/4" />
                        </div>
                        <div className="space-y-2">
                            <Skeleton className="h-5 w-2/3" />
                            <Skeleton className="h-7 w-3/4" />
                        </div>
                        <div className="space-y-2">
                            <Skeleton className="h-5 w-2/3" />
                            <Skeleton className="h-7 w-3/4" />
                        </div>
                        <div className="space-y-2">
                            <Skeleton className="h-5 w-2/3" />
                            <Skeleton className="h-7 w-3/4" />
                        </div>
                        <div className="space-y-2 lg:text-right">
                            <Skeleton className="ml-auto h-12 w-12 rounded-full" />
                            <Skeleton className="ml-auto h-7 w-24" />
                        </div>
                    </div>
                </div>

                <Skeleton className="mt-2 h-10 w-full max-w-155" />

                <div className="space-y-2">
                    {Array.from({ length: 5 }).map((_, index) => (
                        <div key={index} className="border-border-less flex items-center gap-4 border-b py-4">
                            <Skeleton className="size-7 rounded-full" />
                            <div className="flex-1 space-y-2">
                                <Skeleton className="h-7 w-2/5" />
                                <Skeleton className="h-5 w-3/5" />
                            </div>
                            <Skeleton className="h-7 w-16" />
                        </div>
                    ))}
                </div>
            </VerticalStack>
        </Webline>
    </>
);
