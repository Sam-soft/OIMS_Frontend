import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { EmployeePortalService, MyAsset, MyIssue, MyPortalSummary } from 'src/app/services/employee-portal.service';
import { ProcurementRequest } from 'src/app/services/oims-crud.service';
import { daysUntil, formatPortalDate, statusBadgeClass } from '../portal-export.util';

/** Warranties inside this many days are worth flagging to the person holding the asset. */
const WARRANTY_WINDOW_DAYS = 30;

/** Mirrors SETTLED_REQUEST_STATUSES in the backend: anything else still needs an answer. */
const SETTLED_REQUEST_STATUSES = ['completed', 'received', 'rejected', 'cancelled', 'delivered'];
const OPEN_ISSUE_STATUSES = ['open', 'in progress', 'pending'];

@Component({
  selector: 'app-my-dashboard',
  imports: [SharedModule, RouterModule],
  templateUrl: './my-dashboard.html',
  styleUrl: './my-dashboard.scss'
})
export class MyDashboard implements OnInit {
  private readonly portal = inject(EmployeePortalService);
  private readonly cd = inject(ChangeDetectorRef);

  /** Used for the employee's name and department; the counts come from the lists below. */
  summary?: MyPortalSummary;
  /** Every asset ever issued to the employee, so returned ones can be counted too. */
  allAssets: MyAsset[] = [];
  requests: ProcurementRequest[] = [];
  issues: MyIssue[] = [];
  isLoading = true;
  loadFailed = false;

  readonly warrantyWindowDays = WARRANTY_WINDOW_DAYS;
  readonly formatDate = formatPortalDate;
  readonly badgeClass = statusBadgeClass;

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.isLoading = true;
    this.loadFailed = false;

    // The tiles are counted from these lists rather than from /summary, so a tile can
    // never disagree with the table printed underneath it.
    this.portal.getMyAssets(true).subscribe({
      next: (assets) => {
        this.allAssets = assets || [];
        this.isLoading = false;
        this.cd.detectChanges();
      },
      error: () => {
        this.allAssets = [];
        this.isLoading = false;
        this.loadFailed = true;
        this.cd.detectChanges();
      }
    });

    this.portal.getMyRequests().subscribe({
      next: (requests) => {
        this.requests = requests || [];
        this.cd.detectChanges();
      },
      error: () => {
        this.requests = [];
        this.cd.detectChanges();
      }
    });

    this.portal.getMyIssues().subscribe({
      next: (issues) => {
        this.issues = issues || [];
        this.cd.detectChanges();
      },
      error: () => {
        this.issues = [];
        this.cd.detectChanges();
      }
    });

    this.portal.getSummary().subscribe({
      next: (summary) => {
        this.summary = summary;
        this.cd.detectChanges();
      },
      error: () => {
        this.summary = undefined;
        this.cd.detectChanges();
      }
    });
  }

  /** Assets in hand right now. */
  get assets(): MyAsset[] {
    return this.allAssets.filter((asset) => !asset.IsReturned);
  }

  get returnedAssets(): MyAsset[] {
    return this.allAssets.filter((asset) => !!asset.IsReturned);
  }

  /** Assets whose warranty has run out or is about to, soonest first. */
  get warrantyWatchlist(): MyAsset[] {
    return this.assets
      .map((asset) => ({ asset, days: daysUntil(asset.WarrantyEnd) }))
      .filter((entry): entry is { asset: MyAsset; days: number } => entry.days !== null && entry.days <= WARRANTY_WINDOW_DAYS)
      .sort((a, b) => a.days - b.days)
      .map((entry) => entry.asset);
  }

  /** The five most recently issued assets, for a quick "what do I hold" glance. */
  get recentAssets(): MyAsset[] {
    return this.assets.slice(0, 5);
  }

  get openRequests(): ProcurementRequest[] {
    return this.requests.filter(
      (request) => !SETTLED_REQUEST_STATUSES.includes((request.Status || '').trim().toLowerCase())
    );
  }

  get openIssues(): MyIssue[] {
    return this.issues.filter((issue) => OPEN_ISSUE_STATUSES.includes((issue.Status || '').trim().toLowerCase()));
  }

  /** The four count tiles, each with the wider total behind it for context. */
  get tiles(): Array<{ value: number; label: string; note: string; modifier: string }> {
    return [
      {
        value: this.assets.length,
        label: 'Assets in my care',
        note: this.returnedAssets.length
          ? `${this.returnedAssets.length} returned previously`
          : 'Nothing returned yet',
        modifier: ''
      },
      {
        value: this.warrantyWatchlist.length,
        label: `Warranties ending in ${WARRANTY_WINDOW_DAYS} days`,
        note: this.assets.length ? `Across ${this.assets.length} asset(s) in hand` : 'No assets in hand',
        modifier: 'stat-tile--warning'
      },
      {
        value: this.openRequests.length,
        label: 'Open equipment requests',
        note: `${this.requests.length} raised in total`,
        modifier: 'stat-tile--info'
      },
      {
        value: this.openIssues.length,
        label: 'Open reported issues',
        note: `${this.issues.length} reported in total`,
        modifier: 'stat-tile--danger'
      }
    ];
  }

  warrantyLabel(asset: MyAsset): string {
    const days = daysUntil(asset.WarrantyEnd);
    if (days === null) return 'No warranty date';
    if (days < 0) return `Expired ${Math.abs(days)} day(s) ago`;
    if (days === 0) return 'Expires today';
    return `Expires in ${days} day(s)`;
  }

  warrantyBadgeClass(asset: MyAsset): string {
    const days = daysUntil(asset.WarrantyEnd);
    if (days === null) return 'bg-secondary';
    return days < 0 ? 'bg-danger' : 'bg-warning text-dark';
  }
}
