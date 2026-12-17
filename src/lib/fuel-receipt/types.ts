/** レシートから読み取れた値。読めなかった項目は null。 */
export type FuelReceiptReading = {
  /** YYYY-MM-DD */
  date: string | null;
  fuelAmount: number | null;
  pricePerLiter: number | null;
  /** 給油代。燃料の明細額を優先し、無ければレシートの合計。 */
  totalCost: number | null;
  /** 燃料の明細額とレシートの合計が違うときだけ、その合計。 */
  receiptTotal: number | null;
  brand: string | null;
  storeName: string | null;
};
