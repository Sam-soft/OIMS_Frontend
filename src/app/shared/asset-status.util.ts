/**
 * Asset status rules, matching the backend's.
 *
 * Statuses are free text - they come from the Asset Status list plus the ones the system
 * sets itself (Assigned, Available, Maintenance) - so they are matched loosely. Exact
 * comparisons used to be spread across the assign screens, which meant a status like
 * "Under Maintenance" or "Under Repair" slipped past them and the asset looked
 * assignable even though the API refused it.
 *
 * Mirrors OUT_OF_SERVICE_STATUS_PATTERN in the backend (app/crud.py) - keep the two in step.
 */

/** What the system sets while an asset is being repaired. */
export const MAINTENANCE_STATUS = 'Maintenance';

const MAINTENANCE_PATTERN = /damag|maintenance|repair/i;
const SOLD_PATTERN = /sold/i;

/** In for repair, or damaged and awaiting one. */
export function isMaintenanceStatus(status?: string | null): boolean {
  return MAINTENANCE_PATTERN.test(String(status ?? ''));
}

export function isSoldStatus(status?: string | null): boolean {
  return SOLD_PATTERN.test(String(status ?? ''));
}

/** Cannot be issued to anyone while its status reads like this. */
export function isOutOfServiceStatus(status?: string | null): boolean {
  return isMaintenanceStatus(status) || isSoldStatus(status);
}
