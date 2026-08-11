import { Injectable, signal } from '@angular/core';

/**
 * Whether the pending-submissions alert may appear, and until when it is snoozed.
 *
 * Kept out of the alert component so the Notifications screen can turn it back on: the
 * alert only renders when there is something waiting, so once it was hidden there was no
 * way to bring it back from the alert itself.
 */

const ENABLED_KEY = 'oims_pending_alert_enabled';
const SNOOZED_UNTIL_KEY = 'oims_pending_alert_snoozed_until';
/** "Later" hides the alert for this long, rather than for good. */
export const SNOOZE_HOURS = 4;

@Injectable({ providedIn: 'root' })
export class PendingAlertSettingsService {
  /** Off means the alert never appears, until it is switched back on. */
  readonly enabled = signal<boolean>(true);
  /** Epoch milliseconds; 0 when not snoozed. */
  readonly snoozedUntil = signal<number>(0);

  constructor() {
    this.enabled.set(this.read(ENABLED_KEY) !== '0');
    this.snoozedUntil.set(Number(this.read(SNOOZED_UNTIL_KEY) || 0) || 0);
  }

  private read(key: string): string | null {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  }

  private write(key: string, value: string | null): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  }

  /** True while a snooze is still running. */
  isSnoozed(): boolean {
    const until = this.snoozedUntil();
    return until > Date.now();
  }

  /** The alert may show: switched on, and not snoozed. */
  canShow(): boolean {
    return this.enabled() && !this.isSnoozed();
  }

  setEnabled(enabled: boolean): void {
    this.enabled.set(enabled);
    this.write(ENABLED_KEY, enabled ? '1' : '0');
    if (enabled) {
      // Turning it back on should show it now, not after the snooze runs out.
      this.clearSnooze();
    }
  }

  snooze(hours = SNOOZE_HOURS): void {
    const until = Date.now() + hours * 60 * 60 * 1000;
    this.snoozedUntil.set(until);
    this.write(SNOOZED_UNTIL_KEY, String(until));
  }

  clearSnooze(): void {
    this.snoozedUntil.set(0);
    this.write(SNOOZED_UNTIL_KEY, null);
  }

  /** "14:30" style time the snooze ends, for the settings line. */
  snoozedUntilLabel(): string {
    const until = this.snoozedUntil();
    return until ? new Date(until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  }
}
