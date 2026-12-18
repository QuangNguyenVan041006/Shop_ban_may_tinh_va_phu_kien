import React from "react";
import { getStorefront } from "../services/catalog.js";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { PageState } from "../components/common/PageState.jsx";
import { HeroSection } from "../components/home/HeroSection.jsx";
import { DealsSection } from "../components/home/DealsSection.jsx";
import { QuickCategories } from "../components/home/QuickCategories.jsx";
import { ServiceBar } from "../components/home/ServiceBar.jsx";
import { ProductSection } from "../components/products/ProductSection.jsx";
import { Recommendations } from "../components/home/Recommendations.jsx";
import { useMockData } from "../config/runtime.js";
export function HomePage() {
  const result = useAsyncResource(getStorefront, "storefront");
  if (result.loading) return <PageState kind="loading" />;
  if (result.error)
    return (
      <PageState
        kind="error"
        title="Không tải được trang chủ"
        onRetry={result.retry}
      >
        {result.error.message}
      </PageState>
    );
  const data = result.data;
  return (
    <>
      <HeroSection banners={data.banners} />
      <DealsSection
        collections={data.deals}
        headingImage={data.dealHeadingImage}
      />
      <QuickCategories categories={data.featuredCategories} />
      {data.sections.map((s) => (
        <ProductSection
          key={s.category.slug}
          title={s.category.name.toUpperCase()}
          category={s.category.slug}
          items={s.products}
        />
      ))}
      {!data.sections.length && !data.deals.length && (
        <PageState title="Chưa có sản phẩm mở bán" />
      )}
      <ServiceBar />
      {!useMockData && <Recommendations />}
    </>
  );
}
