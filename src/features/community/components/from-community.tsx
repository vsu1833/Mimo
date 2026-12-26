import { SectionHeader } from "@/components/layout/page-header";
import { Rail } from "@/components/layout/rail";
import { attempt } from "@/features/discovery/attempt";
import { RecommendationTile } from "@/features/publishing/components/recommendation-grid";
import { COMMUNITY_PATH, FOLLOWING_PATH } from "../paths";
import { readForHome } from "../reads";

/**
 * On Home, a few posts to read: from the people someone follows when they've
 * shared enough lately, or else the ones that suit them best. Nothing at all
 * where nobody has shared anything.
 */
export async function FromCommunity() {
  const found = await attempt("posts for Home", readForHome);
  if (!found?.posts.length) return null;
  const title = found.following ? "New from people you follow" : "From Community";
  return (
    <section aria-labelledby="from-community">
      <SectionHeader
        id="from-community"
        title={title}
        href={found.following ? FOLLOWING_PATH : COMMUNITY_PATH}
      />
      <Rail label={title} className="items-stretch">
        {found.posts.map((post) => (
          <RecommendationTile
            key={post.id}
            recommendation={post}
            engagement={{ likedIds: found.likedIds, signedIn: true }}
            showAuthor
            wall="covers"
            className="w-40 sm:w-48"
          />
        ))}
      </Rail>
    </section>
  );
}
