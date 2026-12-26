import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { CommunityTabs } from "@/features/community/components/community-tabs";
import { ShareReviewButton } from "@/features/community/components/share-review-button";

/**
 * Where reviews and discoveries are shared: everyone's, the ones by people
 * someone follows, and their own.
 */
export default function CommunityLayout({ children }: LayoutProps<"/community">) {
  return (
    <PageContainer>
      <div className="mx-auto w-full max-w-5xl">
        <PageHeader title="Community" actions={<ShareReviewButton />} />
        <CommunityTabs className="mt-3" />
        {children}
      </div>
    </PageContainer>
  );
}
