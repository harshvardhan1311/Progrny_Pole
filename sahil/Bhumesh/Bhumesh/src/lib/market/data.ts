/**
 * Market — curated MSP snapshot.
 *
 * SOURCE OF TRUTH: the MSP table in `docs/SCHEME_FACTS.md`, read on 24 November
 * 2026. Values are ₹ per quintal exactly as printed in the Cabinet press
 * releases; nothing here is projected or interpolated.
 *
 * MSP is a procurement price offered by designated agencies for specified
 * crops and qualities. It is not an entitlement and it does not by itself
 * create a purchase obligation in any particular district.
 */

import type { Crop } from "../types";
import { MSP_UNIT } from "./types";
import type { MspCropYear, MspRow, MandiStatus } from "./types";

/** The agricultural year this build is scoped to. */
export const CURRENT_CROP_YEAR: MspCropYear = "2025-26";

export const MARKET_SNAPSHOT_DATE = "2026-11-24";

export const MARKET_DISCLAIMER =
  "MSP is a procurement price offered by designated agencies for specified crops and qualities. " +
  "It is not an entitlement, not a forecast and does not by itself create a purchase obligation in " +
  "any particular district. Mandi prices were not fetched in this build.";

export const MANDI_NOTE =
  "No mandi price was fetched in this build. Agmarknet was not read, so no modal price is shown " +
  "for any crop and no illustrative price has been substituted. Check Agmarknet for the current " +
  "Jammu district arrivals before quoting a market rate.";

function isCurrent(cropYear: MspCropYear): boolean {
  return cropYear === CURRENT_CROP_YEAR;
}

/** The eight rows of the facts table, in table order. */
export const MSP_ROWS: MspRow[] = [
  {
    id: "paddy-common-kms-2025-26",
    crop: "paddy",
    cropLabel: "Paddy, common",
    grade: "common",
    season: "KMS 2025-26",
    cropYear: "2025-26",
    mspPerQuintalInr: 2369,
    unit: MSP_UNIT,
    announcedOn: "2025-05-28",
    source: "PIB release 2131983",
    url: "https://pib.gov.in/PressReleasePage.aspx?PRID=2131983",
    isCurrentForCropYear: isCurrent("2025-26"),
  },
  {
    id: "paddy-gradea-kms-2025-26",
    crop: "paddy",
    cropLabel: "Paddy, Grade 'A'",
    grade: "gradeA",
    season: "KMS 2025-26",
    cropYear: "2025-26",
    mspPerQuintalInr: 2389,
    unit: MSP_UNIT,
    announcedOn: "2025-05-28",
    source: "PIB release 2131983",
    url: "https://pib.gov.in/PressReleasePage.aspx?PRID=2131983",
    isCurrentForCropYear: isCurrent("2025-26"),
  },
  {
    id: "wheat-rms-2026-27",
    crop: "wheat",
    cropLabel: "Wheat",
    grade: null,
    season: "RMS 2026-27",
    cropYear: "2025-26",
    mspPerQuintalInr: 2585,
    unit: MSP_UNIT,
    announcedOn: "2025-10-01",
    source: "PIB release 2173567",
    url: "https://pib.gov.in/PressReleasePage.aspx?PRID=2173567",
    isCurrentForCropYear: isCurrent("2025-26"),
  },
  {
    id: "mustard-rms-2026-27",
    crop: "mustard",
    cropLabel: "Rapeseed & Mustard",
    grade: null,
    season: "RMS 2026-27",
    cropYear: "2025-26",
    mspPerQuintalInr: 6200,
    unit: MSP_UNIT,
    announcedOn: "2025-10-01",
    source: "PIB release 2173567",
    url: "https://pib.gov.in/PressReleasePage.aspx?PRID=2173567",
    isCurrentForCropYear: isCurrent("2025-26"),
  },
  {
    id: "wheat-rms-2025-26",
    crop: "wheat",
    cropLabel: "Wheat",
    grade: null,
    season: "RMS 2025-26",
    cropYear: "2024-25",
    mspPerQuintalInr: 2425,
    unit: MSP_UNIT,
    announcedOn: "2024-10-16",
    source: "PIB release 2065309",
    url: "https://pib.gov.in/PressReleasePage.aspx?PRID=2065309",
    isCurrentForCropYear: isCurrent("2024-25"),
  },
  {
    id: "mustard-rms-2025-26",
    crop: "mustard",
    cropLabel: "Rapeseed & Mustard",
    grade: null,
    season: "RMS 2025-26",
    cropYear: "2024-25",
    mspPerQuintalInr: 5950,
    unit: MSP_UNIT,
    announcedOn: "2024-10-16",
    source: "PIB release 2065309",
    url: "https://pib.gov.in/PressReleasePage.aspx?PRID=2065309",
    isCurrentForCropYear: isCurrent("2024-25"),
  },
  {
    id: "wheat-rms-2027-28",
    crop: "wheat",
    cropLabel: "Wheat",
    grade: null,
    season: "RMS 2027-28",
    cropYear: "2026-27",
    mspPerQuintalInr: 2610,
    unit: MSP_UNIT,
    announcedOn: "2026-09-30",
    source: "PIB release 2316941",
    url: "https://pib.gov.in/PressReleasePage.aspx?PRID=2316941",
    isCurrentForCropYear: isCurrent("2026-27"),
  },
  {
    id: "mustard-rms-2027-28",
    crop: "mustard",
    cropLabel: "Rapeseed & Mustard",
    grade: null,
    season: "RMS 2027-28",
    cropYear: "2026-27",
    mspPerQuintalInr: 6613,
    unit: MSP_UNIT,
    announcedOn: "2026-09-30",
    source: "PIB release 2316941",
    url: "https://pib.gov.in/PressReleasePage.aspx?PRID=2316941",
    isCurrentForCropYear: isCurrent("2026-27"),
  },
];

/** Current-season rows first, each group in facts-table order. */
export function mspRowsCurrentFirst(rows: readonly MspRow[] = MSP_ROWS): MspRow[] {
  return [
    ...rows.filter((row) => row.isCurrentForCropYear),
    ...rows.filter((row) => !row.isCurrentForCropYear),
  ];
}

/**
 * The row used for a revenue estimate: the current-crop-year price for the crop.
 * Paddy uses the common grade; Grade 'A' is shown separately in the table.
 */
export function currentMspForCrop(crop: Crop): MspRow | null {
  const candidates = MSP_ROWS.filter(
    (row) => row.crop === crop && row.isCurrentForCropYear && (crop !== "paddy" || row.grade === "common"),
  );
  return candidates[0] ?? null;
}

/** Agmarknet was not fetched, so there is no price to show. */
export const MANDI_STATUS: MandiStatus = {
  status: "unavailable",
  source: "Agmarknet",
  url: "https://agmarknet.gov.in",
  note: MANDI_NOTE,
  rows: [],
};
