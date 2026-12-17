import {
  matchGasStationBrandFromList,
  OTHER_GAS_STATION_BRAND_NAME,
  type GasStationBrandRecord,
} from "@/lib/gas-station-brand-types";
import {
  extractStoreNameFromMapName,
  extractStoreNamePart,
  type KnownGasStation,
} from "@/lib/gas-stations";

/**
 * 読み取ったスタンド情報を、フォームへどう入れるか。
 *
 * ブランド・店舗名と、選択中のスタンド（OSM ID・選択キー）はひとまとまりで扱う。名前だけを
 * 差し替えて OSM ID を残すと、保存時の upsert が別店舗の登録行を書き換えてしまう（#412）。
 * `registered` は登録済み店舗を選んだのと同じ、`manual` は選択を外して欄へ入れる、の意味。
 */
export type ReceiptStationResolution =
  | { kind: "registered"; station: KnownGasStation }
  | {
      kind: "manual";
      /** null は「読めなかった」 */
      brand: { select: string; custom: string } | null;
      storeName: string | null;
    };

function comparable(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s・･]/g, "");
}

export function resolveReceiptStation(
  read: { brand: string | null; storeName: string | null },
  brands: GasStationBrandRecord[],
  knownStations: KnownGasStation[],
): ReceiptStationResolution | null {
  const { brand, storeName } = read;

  if (!brand && !storeName) {
    return null;
  }

  const matchedBrand = matchGasStationBrandFromList(
    brand,
    brands,
    storeName ? [storeName] : [],
  );
  const brandFound = matchedBrand !== OTHER_GAS_STATION_BRAND_NAME;

  if (storeName) {
    const target = comparable(storeName);
    const matches = knownStations.filter((station) => {
      const full = station.registeredName;
      const part = extractStoreNamePart(full, station.brand ?? "", brands);
      return comparable(full) === target || comparable(part) === target;
    });
    // 同じ店舗名が系列違いで並んでいることがある。1件に決まらなければ選ばない。
    // 一覧に無い系列が読めたときは、同じ名前で登録された系列だけを候補にする
    const candidates = brandFound
      ? matches.filter((station) => station.brand === matchedBrand)
      : brand
        ? matches.filter((station) => comparable(station.brand ?? "") === comparable(brand))
        : matches;

    if (candidates.length === 1) {
      return { kind: "registered", station: candidates[0] };
    }
  }

  const resolvedBrand = brandFound
    ? { select: matchedBrand, custom: "" }
    : brand
      ? { select: OTHER_GAS_STATION_BRAND_NAME, custom: brand }
      : null;

  return {
    kind: "manual",
    brand: resolvedBrand,
    storeName: storeName
      ? extractStoreNameFromMapName(
          storeName,
          brandFound ? matchedBrand : (brand ?? ""),
          brands,
        ) || storeName
      : null,
  };
}
