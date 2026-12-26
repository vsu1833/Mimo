import type { Metadata } from "next";
import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-header";
import { FromElsewhere, OneMoment } from "@/features/save/components/from-elsewhere";
import { handedOver } from "@/features/save/handed-over";

export const metadata: Metadata = { title: "Save" };

/**
 * Where other apps hand something over to be saved: `/save?url=…&title=…&text=…`.
 * The Save window opens with it; it's only saved when the person says so.
 */
export default function SaveRoute({ searchParams }: PageProps<"/save">) {
  return (
    <PageContainer>
      <h1 className="sr-only">Save</h1>
      <Suspense fallback={<OneMoment />}>
        <Handed searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}

async function Handed({ searchParams }: Pick<PageProps<"/save">, "searchParams">) {
  const said = await searchParams;
  const one = (key: string) => [said[key]].flat()[0];
  return (
    <FromElsewhere
      start={handedOver({ url: one("url"), title: one("title"), text: one("text") })}
    />
  );
}
