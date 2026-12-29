"use client";

import { useCallback, useMemo, useState } from "react";

import { FuelReceiptInput } from "@/components/fuel-receipt-input";
import { GasStationMapPicker } from "@/components/gas-station-map-picker";
import { RegisteredGasStationPicker } from "@/components/registered-gas-station-picker";
import {
  MAX_CUSTOM_GAS_STATION_BRAND_LENGTH,
  MAX_GAS_STATION_STORE_NAME_LENGTH,
} from "@/lib/fuel-constants";
import {
  OTHER_GAS_STATION_BRAND_NAME,
  type GasStationBrandRecord,
} from "@/lib/gas-station-brand-types";
import {
  buildSelectionFromKnownStation,
  composeGasStationRegistrationName,
  extractStoreNamePart,
  findPinStation,
  getStationSelectionKey,
  resolveBrandFormState,
  type KnownGasStation,
} from "@/lib/gas-stations";
import {
  formatDistanceKmValue,
  formatFuelAmount,
  formatFuelEfficiency,
} from "@/lib/fuel-display";
import { resolveReceiptStation } from "@/lib/fuel-receipt/match";
import type { FuelReceiptReading } from "@/lib/fuel-receipt/types";
import { computeFuelEfficiencyForLog } from "@/lib/fuel-stats";
import {
  calculateOdometerFromDistance,
  getInitialOdometerState,
  type FuelLogClientRecord,
} from "@/lib/fuel-types";
import { formatDateForInput } from "@/lib/vehicle-display";

const inputClassName = "app-input";
const labelClassName = "app-label";
const receiptInputClassName = "border-amber-500! bg-amber-50! dark:bg-amber-950/30!";
const readOnlyInputClassName =
  "app-input cursor-default bg-slate-50 text-slate-700 dark:bg-slate-800/80 dark:text-slate-300";

/** レシートから値を入れられる欄。入れた欄には印を付け、手で直したら外す。 */
type ReceiptField =
  | "date"
  | "fuelAmount"
  | "pricePerLiter"
  | "totalCost"
  | "brand"
  | "storeName";

function ReceiptMark() {
  return (
    <span className="float-right rounded-full bg-amber-100 px-2 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
      レシート
    </span>
  );
}

type FuelFormFieldsProps = {
  /** 渡すと「レシートから入力」を出す（新規入力で、読み取りが設定済みのときだけ）。 */
  receiptEnabled?: boolean;
  fuelLog?: FuelLogClientRecord;
  /** 同じ車両の保存済みの記録。前回の満タン以降を合算して燃費を出すのに使う。 */
  fuelLogs: FuelLogClientRecord[];
  idPrefix?: string;
  previousOdometer?: number | null;
  knownGasStations?: KnownGasStation[];
  pickerGasStations?: KnownGasStation[];
  gasStationBrands: GasStationBrandRecord[];
};

function getInitialSelectionKey(
  fuelLog: FuelLogClientRecord | undefined,
  knownGasStations: KnownGasStation[],
): string | null {
  if (fuelLog?.gasStationOsmId) {
    return fuelLog.gasStationOsmId;
  }

  if (!fuelLog?.gasStationName) {
    return null;
  }

  const match = knownGasStations.find(
    (station) => station.registeredName === fuelLog.gasStationName,
  );

  return match ? getStationSelectionKey(match) : null;
}

function calculateTotalCost(fuelAmount: string, pricePerLiter: string): string {
  const amount = Number.parseFloat(fuelAmount);
  const price = Number.parseInt(pricePerLiter, 10);

  if (
    Number.isNaN(amount) ||
    Number.isNaN(price) ||
    amount <= 0 ||
    price <= 0
  ) {
    return "";
  }

  return String(Math.round(amount * price));
}

function PencilIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="m2.695 14.762-1.262 3.155a.5.5 0 0 0 .65.65l3.155-1.262a4 4 0 0 0 1.343-.886L17.5 5.501a2.121 2.121 0 0 0-3-3L3.58 13.419a4 4 0 0 0-.885 1.343Z" />
    </svg>
  );
}

export function FuelFormFields({
  receiptEnabled = false,
  fuelLog,
  fuelLogs,
  idPrefix = "fuel",
  previousOdometer = null,
  knownGasStations = [],
  pickerGasStations,
  gasStationBrands,
}: FuelFormFieldsProps) {
  const initialOdometerState = getInitialOdometerState(fuelLog, previousOdometer);
  const [date, setDate] = useState(() =>
    formatDateForInput(fuelLog ? fuelLog.date : new Date()),
  );
  const [fuelAmount, setFuelAmount] = useState(
    fuelLog ? String(fuelLog.fuelAmount) : "",
  );
  const [pricePerLiter, setPricePerLiter] = useState(
    fuelLog ? String(fuelLog.pricePerLiter) : "",
  );
  const [manualTotalCost, setManualTotalCost] = useState(
    fuelLog ? String(fuelLog.totalCost) : "",
  );
  const [totalCostEdited, setTotalCostEdited] = useState(Boolean(fuelLog));
  const [distanceKm, setDistanceKm] = useState(
    fuelLog ? String(fuelLog.distanceKm) : "",
  );
  const [manualOdometer, setManualOdometer] = useState(
    initialOdometerState.manualOdometer,
  );
  const [odometerManuallySet, setOdometerManuallySet] = useState(
    initialOdometerState.odometerManuallySet,
  );
  const [odometerEditing, setOdometerEditing] = useState(false);
  const initialBrandState = resolveBrandFormState(
    fuelLog?.gasStationBrands,
    gasStationBrands,
  );
  const [brandSelect, setBrandSelect] = useState(initialBrandState.brandSelect);
  const [customBrand, setCustomBrand] = useState(initialBrandState.customBrand);
  const [storeName, setStoreName] = useState(
    fuelLog?.gasStationName
      ? extractStoreNamePart(
          fuelLog.gasStationName,
          initialBrandState.effectiveBrand,
          gasStationBrands,
        )
      : "",
  );
  const [selectedStationId, setSelectedStationId] = useState<string | null>(
    fuelLog?.gasStationOsmId ?? null,
  );
  const [selectedStationKey, setSelectedStationKey] = useState<string | null>(
    () => getInitialSelectionKey(fuelLog, knownGasStations),
  );
  const [mapStationName, setMapStationName] = useState("");
  const [isFull, setIsFull] = useState(fuelLog?.isFull ?? true);
  /** 地図で選んだ位置。isCenter は「地図の中心を店舗として登録」で、保存時に送る */
  const [picked, setPicked] = useState<{
    lat: number;
    lon: number;
    isCenter: boolean;
  } | null>(null);
  const [selectionNonce, setSelectionNonce] = useState(0);
  const [resolvedStations, setResolvedStations] = useState<KnownGasStation[]>([]);
  const [receiptFields, setReceiptFields] = useState<ReadonlySet<ReceiptField>>(
    () => new Set(),
  );
  const visiblePickerStations = pickerGasStations ?? knownGasStations;

  // 距離の取得で初めて位置が分かった店舗があるので、重ねてから地図へ渡す
  const handleStationsResolved = useCallback((stations: KnownGasStation[]) => {
    setResolvedStations(stations);
  }, []);
  const withResolvedPosition = useCallback(
    (station: KnownGasStation): KnownGasStation => {
      if (station.latitude != null && station.longitude != null) {
        return station;
      }

      const resolved = resolvedStations.find(
        (candidate) => candidate.id === station.id,
      );

      return resolved
        ? {
            ...station,
            latitude: resolved.latitude,
            longitude: resolved.longitude,
          }
        : station;
    },
    [resolvedStations],
  );
  const pinnedStations = useMemo(
    () => visiblePickerStations.map(withResolvedPosition),
    [visiblePickerStations, withResolvedPosition],
  );

  const effectiveBrand =
    brandSelect === OTHER_GAS_STATION_BRAND_NAME
      ? customBrand.trim()
      : brandSelect.trim();
  const registrationName = composeGasStationRegistrationName(
    effectiveBrand,
    storeName,
  );
  const selectedKnown =
    selectedStationKey == null
      ? undefined
      : knownGasStations.find(
          (station) =>
            getStationSelectionKey(station) === selectedStationKey ||
            (selectedStationId != null && station.osmId === selectedStationId),
        );
  const pinStation = findPinStation(
    selectedKnown,
    selectedStationId,
    registrationName,
    knownGasStations,
    gasStationBrands,
  );
  const selectedPosition = pinStation
    ? withResolvedPosition(pinStation)
    : undefined;
  const focusStation =
    selectedStationKey == null
      ? null
      : {
          nonce: selectionNonce,
          // 保存する名前を出す。空なら地図側が「選択中の店舗」にする
          label: registrationName,
          osmId: selectedStationId,
          lat: picked?.lat ?? selectedPosition?.latitude ?? null,
          lon: picked?.lon ?? selectedPosition?.longitude ?? null,
        };
  // 中心を指したあと店舗名を別の登録店舗の名前へ直した場合は送らない（その店舗へ位置が付くため）
  const centerLocation =
    selectedStationKey != null &&
    picked?.isCenter &&
    !knownGasStations.some(
      (station) => station.registeredName === registrationName,
    )
      ? picked
      : null;
  const autoTotalCost = calculateTotalCost(fuelAmount, pricePerLiter);
  const totalCost = totalCostEdited ? manualTotalCost : autoTotalCost;
  const autoOdometer = calculateOdometerFromDistance(distanceKm, previousOdometer);
  const displayOdometer = odometerManuallySet ? manualOdometer : autoOdometer;
  const fuelEfficiency = computeFuelEfficiencyForLog(
    {
      id: fuelLog?.id,
      createdAt: fuelLog?.createdAt,
      // 保存時（actions.ts の parseDate）と同じく、その日の正午（日本時間）にそろえる
      date: new Date(`${date}T12:00:00+09:00`),
      odometer: displayOdometer === "" ? null : Number(displayOdometer),
      isFull,
      distanceKm: Number.parseFloat(distanceKm),
      fuelAmount: Number.parseFloat(fuelAmount),
    },
    fuelLogs,
  );

  // 以前の満タンが無い区間は「前回の満タンから」とは言えない
  const efficiencyBasisLabel = fuelEfficiency?.hasPreviousFull
    ? "前回の満タンから"
    : (fuelEfficiency?.fillCount ?? 0) > 1
      ? "最初の記録からの合計"
      : "今回の給油分";

  function clearReceiptMarks(...fields: ReceiptField[]) {
    setReceiptFields((current) => {
      if (!fields.some((field) => current.has(field))) return current;
      const next = new Set(current);
      for (const field of fields) next.delete(field);
      return next;
    });
  }

  function inputClass(field: ReceiptField, base = inputClassName) {
    return receiptFields.has(field) ? `${base} ${receiptInputClassName}` : base;
  }

  function handleReceiptRead(reading: FuelReceiptReading) {
    // 読み直しで読めなかった欄に、前のレシートの値を残さない。手で直した欄は印が無いので残る
    const staleBrand = receiptFields.has("brand");
    const staleStoreName = receiptFields.has("storeName");
    const filled = new Set<ReceiptField>();

    if (reading.date !== null) {
      setDate(reading.date);
      filled.add("date");
    } else if (receiptFields.has("date")) {
      setDate(formatDateForInput(new Date()));
    }

    if (reading.fuelAmount !== null) {
      setFuelAmount(String(reading.fuelAmount));
      filled.add("fuelAmount");
    } else if (receiptFields.has("fuelAmount")) {
      setFuelAmount("");
    }

    if (reading.pricePerLiter !== null) {
      setPricePerLiter(String(reading.pricePerLiter));
      filled.add("pricePerLiter");
    } else if (receiptFields.has("pricePerLiter")) {
      setPricePerLiter("");
    }

    if (reading.totalCost !== null) {
      setTotalCostEdited(true);
      setManualTotalCost(String(reading.totalCost));
      filled.add("totalCost");
    } else if (receiptFields.has("totalCost")) {
      setTotalCostEdited(false);
      setManualTotalCost("");
    }

    const station = resolveReceiptStation(
      reading,
      gasStationBrands,
      knownGasStations,
    );

    if (station?.kind === "registered") {
      handleSelectRegisteredStation(station.station);
      filled.add("brand");
      filled.add("storeName");
    } else if (station) {
      // 選んでいたスタンドの OSM ID を残すと、保存時に別店舗の登録行を書き換える。
      // 片方しか読めなかったときに、前の店舗のもう片方と組み合わせることもしない
      const hadSelection = selectedStationKey !== null;
      setSelectedStationId(null);
      setSelectedStationKey(null);
      setMapStationName("");
      setPicked(null);

      if (station.brand) {
        setBrandSelect(station.brand.select);
        setCustomBrand(station.brand.custom);
        filled.add("brand");
      } else if (hadSelection || staleBrand) {
        setBrandSelect("");
        setCustomBrand("");
      }

      if (station.storeName) {
        setStoreName(station.storeName);
        filled.add("storeName");
      } else if (hadSelection || staleStoreName) {
        setStoreName("");
      }
    } else if (staleBrand || staleStoreName) {
      setSelectedStationId(null);
      setSelectedStationKey(null);
      setMapStationName("");
      setPicked(null);
      if (staleBrand) {
        setBrandSelect("");
        setCustomBrand("");
      }
      if (staleStoreName) {
        setStoreName("");
      }
    }

    setReceiptFields(filled);

    if (distanceKm === "") {
      document.getElementById(`${idPrefix}-distance`)?.focus();
    }
  }

  function handleToggleOdometerEdit() {
    if (odometerEditing) {
      if (!odometerManuallySet || manualOdometer === autoOdometer) {
        setOdometerManuallySet(false);
        setManualOdometer(autoOdometer);
      }

      setOdometerEditing(false);
      return;
    }

    setManualOdometer(displayOdometer);
    setOdometerEditing(true);
  }

  function handleManualOdometerChange(value: string) {
    setManualOdometer(value);
    setOdometerManuallySet(true);
  }

  function handleSelectStation(station: {
    id: string;
    mapName: string;
    brandSelect: string;
    customBrand: string;
    storeName: string;
    registrationName: string;
    lat?: number;
    lon?: number;
  }) {
    setPicked(
      station.lat != null && station.lon != null
        ? { lat: station.lat, lon: station.lon, isCenter: !station.id }
        : null,
    );
    setSelectionNonce((current) => current + 1);
    setSelectedStationId(station.id || null);
    setSelectedStationKey(station.id || station.registrationName);
    setMapStationName(station.mapName);
    setBrandSelect(station.brandSelect);
    setCustomBrand(station.customBrand);
    setStoreName(station.storeName);
    clearReceiptMarks("brand", "storeName");
  }

  function handleSelectRegisteredStation(station: KnownGasStation) {
    const selection = buildSelectionFromKnownStation(station, gasStationBrands);
    setSelectedStationId(selection.id || null);
    setSelectedStationKey(getStationSelectionKey(station));
    setMapStationName("");
    setPicked(null);
    setSelectionNonce((current) => current + 1);
    setBrandSelect(selection.brandSelect);
    setCustomBrand(selection.customBrand);
    setStoreName(selection.storeName);
    clearReceiptMarks("brand", "storeName");
  }

  function handleBrandSelectChange(value: string) {
    setBrandSelect(value);
    clearReceiptMarks("brand");

    if (value !== OTHER_GAS_STATION_BRAND_NAME) {
      setCustomBrand("");
    }
  }

  return (
    <div className="space-y-4">
      {receiptEnabled && <FuelReceiptInput onRead={handleReceiptRead} />}

      <div className="min-w-0 w-full max-w-full sm:max-w-xs">
        <label htmlFor={`${idPrefix}-date`} className={labelClassName}>
          {receiptFields.has("date") && <ReceiptMark />}
          給油日 <span className="text-red-500">*</span>
        </label>
        <input
          id={`${idPrefix}-date`}
          name="date"
          type="date"
          required
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
            clearReceiptMarks("date");
          }}
          className={inputClass("date", "app-input-date")}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${idPrefix}-distance`} className={labelClassName}>
            前回給油からの距離（km） <span className="text-red-500">*</span>
          </label>
          <input
            id={`${idPrefix}-distance`}
            name="distanceKm"
            type="number"
            inputMode="decimal"
            required
            min={0.01}
            max={3000}
            step={0.01}
            value={distanceKm}
            onChange={(event) => setDistanceKm(event.target.value)}
            placeholder="例: 430.5"
            className={inputClassName}
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`${idPrefix}-odometer`} className={labelClassName}>
              総走行距離（km）
            </label>
            <button
              type="button"
              onClick={handleToggleOdometerEdit}
              className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-xs font-medium transition active:scale-[0.97] ${
                odometerEditing
                  ? "bg-accent/10 text-accent-text dark:bg-accent/20"
                  : "text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
              }`}
              aria-label={odometerEditing ? "総走行距離の編集を終了" : "総走行距離を編集"}
              aria-pressed={odometerEditing}
            >
              <PencilIcon />
              {odometerEditing ? "完了" : "編集"}
            </button>
          </div>
          <input
            id={`${idPrefix}-odometer`}
            name="odometer"
            type="number"
            inputMode="numeric"
            min={1}
            max={9_999_999}
            step={1}
            value={displayOdometer}
            readOnly={!odometerEditing}
            onChange={(event) => handleManualOdometerChange(event.target.value)}
            placeholder={previousOdometer != null ? "自動計算" : "手動入力が必要"}
            className={odometerEditing ? inputClassName : readOnlyInputClassName}
          />
          <p className="mt-1 text-xs text-slate-500">
            {previousOdometer != null ? (
              <>
                前回 {previousOdometer.toLocaleString("ja-JP")} km + 距離で自動計算
                {odometerManuallySet && !odometerEditing && "（手動設定）"}
              </>
            ) : (
              "前回の記録がないため、「編集」を押して入力してください"
            )}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor={`${idPrefix}-fuel-amount`} className={labelClassName}>
            {receiptFields.has("fuelAmount") && <ReceiptMark />}
            給油量（L） <span className="text-red-500">*</span>
          </label>
          <input
            id={`${idPrefix}-fuel-amount`}
            name="fuelAmount"
            type="number"
            inputMode="decimal"
            required
            min={0.01}
            max={999.99}
            step={0.01}
            value={fuelAmount}
            onChange={(event) => {
              setFuelAmount(event.target.value);
              clearReceiptMarks("fuelAmount");
            }}
            placeholder="例: 35.5"
            className={inputClass("fuelAmount")}
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-price`} className={labelClassName}>
            {receiptFields.has("pricePerLiter") && <ReceiptMark />}
            単価（円/L） <span className="text-red-500">*</span>
          </label>
          <input
            id={`${idPrefix}-price`}
            name="pricePerLiter"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={999}
            step={1}
            value={pricePerLiter}
            onChange={(event) => {
              setPricePerLiter(event.target.value);
              clearReceiptMarks("pricePerLiter");
            }}
            placeholder="例: 168"
            className={inputClass("pricePerLiter")}
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-total-cost`} className={labelClassName}>
            {receiptFields.has("totalCost") && <ReceiptMark />}
            合計金額（円） <span className="text-red-500">*</span>
          </label>
          <input
            id={`${idPrefix}-total-cost`}
            name="totalCost"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={999_999}
            step={1}
            value={totalCost}
            onChange={(event) => {
              setTotalCostEdited(true);
              setManualTotalCost(event.target.value);
              clearReceiptMarks("totalCost");
            }}
            placeholder="自動計算"
            className={inputClass("totalCost")}
          />
        </div>
      </div>

      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            name="isFull"
            checked={isFull}
            onChange={(event) => setIsFull(event.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-accent"
          />
          満タン給油（燃費計算に使用）
        </label>

        {fuelEfficiency !== null ? (
          <p className="inline-flex items-center rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">
            燃費 {formatFuelEfficiency(fuelEfficiency.kmPerLiter)}
            <span className="ml-2 text-xs font-normal text-emerald-700/80 dark:text-emerald-300/80">
              （{efficiencyBasisLabel} {formatDistanceKmValue(fuelEfficiency.distanceKm)} ÷{" "}
              {formatFuelAmount(fuelEfficiency.fuelAmount)}）
            </span>
          </p>
        ) : (
          !isFull && (
            <p className="text-xs text-slate-500">
              今回の分は、次の満タン給油の燃費にまとめて計算します
            </p>
          )
        )}
      </div>

      <div className="space-y-4">
        <div>
          <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
            スタンド情報 <span className="text-red-500">*</span>
          </h3>
        </div>

        <GasStationMapPicker
          selectedStationId={selectedStationId}
          selectedStationKey={selectedStationKey}
          gasStationBrands={gasStationBrands}
          knownStations={knownGasStations}
          onSelectStation={handleSelectStation}
          focusStation={focusStation}
          pinnedStations={pinnedStations}
          onSelectPinnedStation={handleSelectRegisteredStation}
        >
          <RegisteredGasStationPicker
            knownStations={visiblePickerStations}
            selectedStationKey={selectedStationKey}
            onSelectStation={handleSelectRegisteredStation}
            onStationsResolved={handleStationsResolved}
          />
        </GasStationMapPicker>

        <input
          type="hidden"
          name="gasStationOsmId"
          value={selectedStationId ?? ""}
        />
        <input type="hidden" name="gasStationName" value={registrationName} />
        {centerLocation && (
          <>
            <input
              type="hidden"
              name="gasStationLatitude"
              value={centerLocation.lat}
            />
            <input
              type="hidden"
              name="gasStationLongitude"
              value={centerLocation.lon}
            />
          </>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-4">
            <div>
              <label htmlFor={`${idPrefix}-brand`} className={labelClassName}>
                {receiptFields.has("brand") && <ReceiptMark />}
                ブランド <span className="text-red-500">*</span>
              </label>
              <select
                id={`${idPrefix}-brand`}
                name="gasStationBrands"
                required
                value={brandSelect}
                onChange={(event) => handleBrandSelectChange(event.target.value)}
                className={inputClass("brand")}
              >
                <option value="" disabled>
                  選択してください
                </option>
              {gasStationBrands.map((option) => (
                <option key={option.id} value={option.name}>
                  {option.name}
                </option>
              ))}
              </select>
            </div>

            {brandSelect === OTHER_GAS_STATION_BRAND_NAME && (
              <div>
                <label htmlFor={`${idPrefix}-custom-brand`} className={labelClassName}>
                  ブランド名 <span className="text-red-500">*</span>
                </label>
                <input
                  id={`${idPrefix}-custom-brand`}
                  name="gasStationBrandOther"
                  type="text"
                  required
                  maxLength={MAX_CUSTOM_GAS_STATION_BRAND_LENGTH}
                  value={customBrand}
                  onChange={(event) => {
                    setCustomBrand(event.target.value);
                    clearReceiptMarks("brand");
                  }}
                  placeholder="例: ヒューテック"
                  className={inputClassName}
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor={`${idPrefix}-store-name`} className={labelClassName}>
              {receiptFields.has("storeName") && <ReceiptMark />}
              店舗名 <span className="text-red-500">*</span>
            </label>
            <input
              id={`${idPrefix}-store-name`}
              name="gasStationStoreName"
              type="text"
              required
              maxLength={MAX_GAS_STATION_STORE_NAME_LENGTH}
              value={storeName}
              onChange={(event) => {
                setStoreName(event.target.value);
                clearReceiptMarks("storeName");
              }}
              placeholder={
                selectedStationId != null || mapStationName
                  ? "例: 寺町通店"
                  : "地図から選択するか直接入力"
              }
              className={inputClass("storeName")}
            />
          {mapStationName && (
              <p className="mt-1 text-xs text-slate-500">
                地図上の名称: {mapStationName}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
