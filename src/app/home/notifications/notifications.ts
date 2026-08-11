import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { DetailedAsset, OimsCrudService, ProcurementRequest } from 'src/app/services/oims-crud.service';
import { PendingAlertSettingsService, SNOOZE_HOURS } from 'src/app/services/pending-alert-settings.service';
import { PendingActionsAlert } from '../dashboard/pending-actions-alert/pending-actions-alert';
import { apiTimestamp } from 'src/app/shared/api-date.util';

/** How often new activity is pulled in, and how often the "x ago" labels are redrawn. */
const REFRESH_INTERVAL_MS = 60_000;
const TICK_INTERVAL_MS = 30_000;

/** What a notification is about, which decides its icon, colour and filter chip. */
type NotificationKind = 'added' | 'assigned' | 'returned' | 'reported' | 'resolved' | 'requested' | 'other';

interface NotificationItem {
  kind: NotificationKind;
  title: string;
  detail: string;
  actor: string;
  timestamp: number;
  /** Where clicking through takes you, when there is somewhere sensible to go. */
  link?: { path: string; query?: Record<string, string> };
}

interface NotificationGroup {
  label: string;
  items: NotificationItem[];
}

const KIND_META: Record<NotificationKind, { label: string; icon: string; tone: string }> = {
  added: { label: 'Asset added', icon: 'icon-plus-circle', tone: 'added' },
  assigned: { label: 'Assigned', icon: 'icon-user-check', tone: 'assigned' },
  returned: { label: 'Returned', icon: 'icon-corner-down-left', tone: 'returned' },
  reported: { label: 'Issue reported', icon: 'icon-alert-triangle', tone: 'reported' },
  resolved: { label: 'Issue resolved', icon: 'icon-check-circle', tone: 'resolved' },
  requested: { label: 'Equipment requested', icon: 'icon-shopping-cart', tone: 'requested' },
  other: { label: 'Other activity', icon: 'icon-activity', tone: 'other' }
};

/**
 * One timeline of everything that has happened to the inventory: assets added, handed
 * out, given back, reported faulty, repaired, and equipment asked for. Assembled from
 * the records the API already exposes, newest first.
 */
@Component({
  selector: 'app-notifications',
  imports: [SharedModule, RouterModule, PendingActionsAlert],
  templateUrl: './notifications.html',
  styleUrl: './notifications.scss'
})
export class Notifications implements OnInit, OnDestroy {
  private readonly crud = inject(OimsCrudService);
  private readonly cd = inject(ChangeDetectorRef);

  all: NotificationItem[] = [];
  isLoading = true;
  loadFailed = false;
  /** True during a background refresh, so the page does not fall back to a spinner. */
  isRefreshing = false;
  lastUpdated = 0;
  liveUpdates = true;

  search = '';
  activeKinds = new Set<NotificationKind>();
  limit = 60;

  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private readonly onVisibilityChange = () => {
    // Nothing is polled while the tab is in the background; catch up on return.
    if (typeof document !== 'undefined' && !document.hidden && this.liveUpdates) {
      this.load(true);
    }
  };

  readonly kindMeta = KIND_META;
  readonly kinds = Object.keys(KIND_META) as NotificationKind[];

  /** The bottom-right pending-submissions alert is switched on and off from here. */
  readonly alertSettings = inject(PendingAlertSettingsService);
  readonly snoozeHours = SNOOZE_HOURS;

  toggleAlert(): void {
    this.alertSettings.setEnabled(!this.alertSettings.enabled());
    this.cd.detectChanges();
  }

  resumeAlertNow(): void {
    this.alertSettings.clearSnooze();
    this.cd.detectChanges();
  }

  ngOnInit(): void {
    this.load();
    this.startTimers();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  ngOnDestroy(): void {
    this.stopTimers();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  private startTimers(): void {
    this.stopTimers();
    // Pull new activity in on an interval, and redraw the relative stamps in between so
    // "2 min ago" does not sit there frozen until the next refresh.
    this.refreshTimer = setInterval(() => {
      if (this.liveUpdates && (typeof document === 'undefined' || !document.hidden)) {
        this.load(true);
      }
    }, REFRESH_INTERVAL_MS);
    this.tickTimer = setInterval(() => this.cd.detectChanges(), TICK_INTERVAL_MS);
  }

  private stopTimers(): void {
    if (this.refreshTimer !== null) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  toggleLiveUpdates(): void {
    this.liveUpdates = !this.liveUpdates;
    if (this.liveUpdates) {
      this.load(true);
    }
  }

  /** `background` keeps the current list on screen while the refresh is in flight. */
  load(background = false): void {
    this.isLoading = !background;
    this.isRefreshing = background;
    this.loadFailed = false;

    // A page size well above the default 100, so the feed is not silently cut short.
    const pageSize = 1000;
    forkJoin({
      history: this.crud.getDetailedHistory(undefined, pageSize).pipe(catchError(() => of([]))),
      assets: this.crud.getDetailedAssets(pageSize).pipe(catchError(() => of([]))),
      workorders: this.crud.getWorkOrders(pageSize).pipe(catchError(() => of([]))),
      procurements: this.crud.getProcurements(pageSize).pipe(catchError(() => of([])))
    }).subscribe({
      next: (data) => {
        this.all = [
          ...this.fromHistory(data.history || []),
          ...this.fromAssets(data.assets || []),
          ...this.fromWorkOrders(data.workorders || [], data.assets || []),
          ...this.fromProcurements(data.procurements || [])
        ].sort((a, b) => b.timestamp - a.timestamp);
        this.isLoading = false;
        this.isRefreshing = false;
        this.lastUpdated = Date.now();
        this.cd.detectChanges();
      },
      error: () => {
        this.isLoading = false;
        this.isRefreshing = false;
        this.loadFailed = true;
        this.cd.detectChanges();
      }
    });
  }

  /** API timestamps are naive UTC; see api-date.util for why they need saying so. */
  private timeOf(value?: string | null): number {
    return apiTimestamp(value);
  }

  /** History carries assignments, returns and anything else recorded against an asset. */
  private fromHistory(history: any[]): NotificationItem[] {
    return history.map((row) => {
      const action = String(row.Action || '').toLowerCase();
      let kind: NotificationKind = 'other';
      if (action.includes('assign')) kind = 'assigned';
      else if (action.includes('return')) kind = 'returned';
      else if (action.includes('resolv')) kind = 'resolved';
      else if (action.includes('issue') || action.includes('damag')) kind = 'reported';

      const asset = [row.AssetTag, row.AssetName].filter(Boolean).join(' · ') || `Asset #${row.DetailedAssetId}`;
      return {
        kind,
        title: `${row.Action || 'Activity'} — ${asset}`,
        detail: row.Notes || '',
        actor: row.EmployeeName || 'System',
        timestamp: this.timeOf(row.ActionDate),
        link: { path: '/inventory/detailed-asset/' + row.DetailedAssetId }
      };
    });
  }

  private fromAssets(assets: DetailedAsset[]): NotificationItem[] {
    return assets
      .filter((asset: any) => asset.CreatedAt)
      .map((asset: any) => ({
        kind: 'added' as NotificationKind,
        title: `Asset added — ${[asset.AssetTag, asset.Name].filter(Boolean).join(' · ')}`,
        detail: [asset.MakeModel, asset.SerialNo ? `SN ${asset.SerialNo}` : '', asset.Status]
          .filter(Boolean)
          .join(' · '),
        actor: 'Inventory',
        timestamp: this.timeOf(asset.CreatedAt),
        link: { path: '/inventory/detailed-asset/' + asset.DetailedAssetId }
      }));
  }

  private fromWorkOrders(workorders: any[], assets: DetailedAsset[]): NotificationItem[] {
    const items: NotificationItem[] = [];
    for (const workorder of workorders) {
      const asset = assets.find((item) => item.DetailedAssetId === workorder.DetailedAssetId);
      const assetLabel = asset
        ? [asset.AssetTag, asset.Name].filter(Boolean).join(' · ')
        : `Asset #${workorder.DetailedAssetId}`;

      items.push({
        kind: 'reported',
        title: `${workorder.Reference || 'Work order'} raised — ${assetLabel}`,
        detail: workorder.Notes || '',
        actor: workorder.ReportedByName || 'System',
        timestamp: this.timeOf(workorder.CreatedAt),
        link: { path: '/inventory/employee-requests', query: { tab: 'issues' } }
      });

      if (workorder.CompletedAt) {
        items.push({
          kind: 'resolved',
          title: `${workorder.Reference || 'Work order'} resolved — ${assetLabel}`,
          detail: workorder.Resolution || `Status: ${workorder.Status || 'closed'}`,
          actor: workorder.ResolvedByName || workorder.VendorName || 'Maintenance',
          timestamp: this.timeOf(workorder.CompletedAt),
          link: { path: '/inventory/employee-requests', query: { tab: 'issues' } }
        });
      }
    }
    return items;
  }

  private fromProcurements(requests: ProcurementRequest[]): NotificationItem[] {
    return requests.map((request) => ({
      kind: 'requested' as NotificationKind,
      title: `${request.Reference || 'Request'} — ${request.Item} × ${request.Quantity}`,
      detail: [request.Justification, `Status: ${request.Status || 'Pending'}`].filter(Boolean).join(' · '),
      actor: request.RequestedByName || 'Procurement team',
      timestamp: this.timeOf(request.CreatedAt),
      link: request.RequestedByEmployeeId
        ? { path: '/inventory/employee-requests', query: { tab: 'requests' } }
        : { path: '/inventory/procurement' }
    }));
  }

  countOf(kind: NotificationKind): number {
    return this.all.filter((item) => item.kind === kind).length;
  }

  toggleKind(kind: NotificationKind): void {
    if (this.activeKinds.has(kind)) {
      this.activeKinds.delete(kind);
    } else {
      this.activeKinds.add(kind);
    }
    this.limit = 60;
  }

  isKindActive(kind: NotificationKind): boolean {
    return this.activeKinds.has(kind);
  }

  clearFilters(): void {
    this.activeKinds.clear();
    this.search = '';
    this.limit = 60;
  }

  get hasFilters(): boolean {
    return this.activeKinds.size > 0 || !!this.search.trim();
  }

  get filtered(): NotificationItem[] {
    const query = this.search.trim().toLowerCase();
    return this.all.filter((item) => {
      if (this.activeKinds.size && !this.activeKinds.has(item.kind)) {
        return false;
      }
      if (!query) {
        return true;
      }
      return [item.title, item.detail, item.actor].some((value) => value.toLowerCase().includes(query));
    });
  }

  /** Filtered items bucketed into Today / Yesterday / a date, newest bucket first. */
  get groups(): NotificationGroup[] {
    const groups: NotificationGroup[] = [];
    for (const item of this.filtered.slice(0, this.limit)) {
      const label = this.dayLabel(item.timestamp);
      const last = groups[groups.length - 1];
      if (last && last.label === label) {
        last.items.push(item);
      } else {
        groups.push({ label, items: [item] });
      }
    }
    return groups;
  }

  get hasMore(): boolean {
    return this.filtered.length > this.limit;
  }

  showMore(): void {
    this.limit += 60;
  }

  private dayLabel(timestamp: number): string {
    if (!timestamp) return 'Undated';
    const date = new Date(timestamp);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    const sameDay = (a: Date, b: Date) =>
      a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (sameDay(date, today)) return 'Today';
    if (sameDay(date, yesterday)) return 'Yesterday';
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  }

  /**
   * "4 hours ago" style stamp, falling back to the date for anything older than a week.
   * Truncated rather than rounded, so 90 minutes reads as an hour ago and not two.
   */
  relativeTime(timestamp: number): string {
    if (!timestamp) return '—';
    const seconds = Math.floor((Date.now() - timestamp) / 1000);
    if (seconds < 0) return 'just now';
    if (seconds < 60) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
    const days = Math.floor(hours / 24);
    if (days <= 7) return days === 1 ? 'yesterday' : `${days} days ago`;
    return new Date(timestamp).toLocaleDateString();
  }

  exactTime(timestamp: number): string {
    return timestamp ? new Date(timestamp).toLocaleString() : '';
  }
}
