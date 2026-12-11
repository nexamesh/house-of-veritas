/** Query param the marketplace page reads to preselect an asset for listing. */
export const SELL_ASSET_PARAM = "asset"

/** Deep link into the marketplace flow for one asset (generate -> price -> publish). */
export function marketplaceSellHref(assetId: string): string {
  return `/dashboard/hans/marketplace?${SELL_ASSET_PARAM}=${encodeURIComponent(assetId)}`
}
