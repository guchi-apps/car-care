export function formatCurrency(yen: number): string {
  return `¥${yen.toLocaleString("ja-JP")}`;
}

export function formatFuelAmount(liters: number): string {
  return `${liters.toLocaleString("ja-JP", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} L`;
}

export function formatPricePerLiter(yen: number): string {
  return `¥${yen.toLocaleString("ja-JP")}/L`;
}

export function formatFuelEfficiency(kmPerLiter: number): string {
  return `${kmPerLiter.toLocaleString("ja-JP", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} km/L`;
}

export function formatDistanceKmValue(km: number): string {
  return `${km.toLocaleString("ja-JP", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} km`;
}

export function formatDistanceSinceLastFill(km: number): string {
  const value = km.toLocaleString("ja-JP", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });

  return `前回から ${value} km`;
}

export function formatDistanceMeters(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }

  return `${(meters / 1000).toLocaleString("ja-JP", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} km`;
}

/**
 * 比較値との差。表示桁に丸めてから符号を決めるので、丸めて0になる差は「±0」。
 * `direction` は丸めた後の増減。
 */
export function formatSignedDiff(
  diff: number,
  fractionDigits: number,
): { text: string; direction: -1 | 0 | 1 } {
  const scale = 10 ** fractionDigits;
  const rounded = Math.round(Math.abs(diff) * scale) / scale;
  const direction = rounded === 0 ? 0 : diff > 0 ? 1 : -1;
  const sign = direction === 0 ? "±" : direction > 0 ? "+" : "−";

  return {
    text: `${sign}${rounded.toLocaleString("ja-JP", {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    })}`,
    direction,
  };
}
