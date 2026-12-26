import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { APP_NAME } from "@/config/name";
import { DesignSystemShowcase } from "./showcase";

export const metadata: Metadata = { title: "Design system", robots: { index: false } };

/**
 * Living component reference for developers. Available in development only;
 * it returns 404 in production builds.
 */
export default function DesignSystemPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Development only"
        title="Design system"
        description={`The colors, type and parts that every ${APP_NAME} screen is built from.`}
      />
      <DesignSystemShowcase />
    </PageContainer>
  );
}
