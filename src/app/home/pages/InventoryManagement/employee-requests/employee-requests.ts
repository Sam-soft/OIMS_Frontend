import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { NotificationService } from 'src/app/services/notification.service';
import { DetailedAsset, EmployeeDetail, OimsCrudService, ProcurementRequest } from 'src/app/services/oims-crud.service';
import { statusBadgeClass } from '../../EmployeePortal/portal-export.util';
import { parseApiDate } from 'src/app/shared/api-date.util';

/** A work order raised by an employee, joined to the asset it concerns. */
interface ReportedIssue {
  WorkOrderId: number;
  Reference?: string | null;
  DetailedAssetId: number;
  ReportedByEmployeeId?: number | null;
  ReportedByName?: string | null;
  Status?: string | null;
  Notes?: string | null;
  RepairCost?: number | null;
  VendorName?: string | null;
  ResolvedByName?: string | null;
  Resolution?: string | null;
  CreatedAt?: string | null;
  CompletedAt?: string | null;
  asset?: DetailedAsset;
}

const OPEN_ISSUE_STATUSES = ['open', 'in progress', 'pending'];
const SETTLED_REQUEST_STATUSES = ['completed', 'received', 'rejected', 'cancelled', 'delivered'];

/**
 * Where an administrator answers what employees raise from their own workspace: faults
 * reported against the equipment they hold, and requests for new equipment.
 */
@Component({
  selector: 'app-employee-requests',
  imports: [SharedModule],
  templateUrl: './employee-requests.html',
  styleUrl: './employee-requests.scss'
})
export class EmployeeRequests implements OnInit {
  private readonly crud = inject(OimsCrudService);
  private readonly notify = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly cd = inject(ChangeDetectorRef);

  activeTab: 'issues' | 'requests' = 'issues';
  isLoading = true;

  issues: ReportedIssue[] = [];
  requests: ProcurementRequest[] = [];
  employees: EmployeeDetail[] = [];
  private assets: DetailedAsset[] = [];

  /** Hide issues and requests that have already been dealt with. */
  showResolved = false;
  issueSearch = '';
  requestSearch = '';

  /** The issue currently being closed off, and the note going with it. */
  resolvingId: number | null = null;
  resolutionNote = '';
  repairCost: number | null = null;

  readonly badgeClass = statusBadgeClass;

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      const tab = params['tab'];
      if (tab === 'requests' || tab === 'issues') {
        this.activeTab = tab;
      }
    });
    this.loadAll();
  }

  setTab(tab: 'issues' | 'requests'): void {
    this.activeTab = tab;
    this.router.navigate([], { relativeTo: this.route, queryParams: { tab }, queryParamsHandling: 'merge' });
  }

  loadAll(): void {
    this.isLoading = true;

    this.crud.getDetailedAssets(1000).subscribe({
      next: (assets) => {
        this.assets = assets || [];
        this.attachAssets();
        this.cd.detectChanges();
      },
      error: () => {
        this.assets = [];
        this.cd.detectChanges();
      }
    });

    this.crud.getEmployees().subscribe({
      next: (employees) => {
        this.employees = employees || [];
        this.cd.detectChanges();
      },
      error: () => {
        this.employees = [];
        this.cd.detectChanges();
      }
    });

    this.crud.getWorkOrders(1000).subscribe({
      next: (workorders) => {
        // Only what an employee raised: work orders the system opened on a status change
        // carry no reporter and belong on the maintenance screen.
        this.issues = (workorders || [])
          .filter((workorder: any) => workorder.ReportedByEmployeeId)
          .sort((a: any, b: any) => Number(b.WorkOrderId) - Number(a.WorkOrderId));
        this.attachAssets();
        this.isLoading = false;
        this.cd.detectChanges();
      },
      error: () => {
        this.issues = [];
        this.isLoading = false;
        this.cd.detectChanges();
      }
    });

    this.crud.getProcurements(1000).subscribe({
      next: (requests) => {
        this.requests = (requests || [])
          .filter((request) => !!request.RequestedByEmployeeId)
          .sort((a, b) => Number(b.ProcurementId) - Number(a.ProcurementId));
        this.cd.detectChanges();
      },
      error: () => {
        this.requests = [];
        this.cd.detectChanges();
      }
    });
  }

  private attachAssets(): void {
    if (!this.assets.length || !this.issues.length) {
      return;
    }
    this.issues = this.issues.map((issue) => ({
      ...issue,
      asset: this.assets.find((asset) => asset.DetailedAssetId === issue.DetailedAssetId)
    }));
  }

  employeeDetail(employeeId?: number | null): EmployeeDetail | undefined {
    return this.employees.find((employee) => employee.EmployeeId === employeeId);
  }

  isIssueOpen(issue: ReportedIssue): boolean {
    return OPEN_ISSUE_STATUSES.includes((issue.Status || '').trim().toLowerCase());
  }

  isRequestOpen(request: ProcurementRequest): boolean {
    return !SETTLED_REQUEST_STATUSES.includes((request.Status || '').trim().toLowerCase());
  }

  get openIssueCount(): number {
    return this.issues.filter((issue) => this.isIssueOpen(issue)).length;
  }

  get openRequestCount(): number {
    return this.requests.filter((request) => this.isRequestOpen(request)).length;
  }

  get filteredIssues(): ReportedIssue[] {
    const query = this.issueSearch.trim().toLowerCase();
    return this.issues.filter((issue) => {
      if (!this.showResolved && !this.isIssueOpen(issue)) {
        return false;
      }
      if (!query) {
        return true;
      }
      return [issue.Reference, issue.ReportedByName, issue.Notes, issue.asset?.AssetTag, issue.asset?.Name, issue.Status]
        .map((value) => String(value ?? '').toLowerCase())
        .some((value) => value.includes(query));
    });
  }

  get filteredRequests(): ProcurementRequest[] {
    const query = this.requestSearch.trim().toLowerCase();
    return this.requests.filter((request) => {
      if (!this.showResolved && !this.isRequestOpen(request)) {
        return false;
      }
      if (!query) {
        return true;
      }
      return [request.Reference, request.RequestedByName, request.Item, request.Status, request.Justification]
        .map((value) => String(value ?? '').toLowerCase())
        .some((value) => value.includes(query));
    });
  }

  /**
   * Take the asset in for repair. It is collected from the employee holding it - their
   * assignment is closed and the asset moves into Maintenance - so this is confirmed
   * first, then the reporter can see the job has started.
   */
  startIssue(issue: ReportedIssue): void {
    const holder = issue.ReportedByName || 'the employee';
    const asset = issue.asset?.AssetTag || issue.asset?.Name || `asset #${issue.DetailedAssetId}`;
    this.notify
      .confirmModal(
        `Take ${asset} in for repair?\n\nIt will be returned from ${holder} and marked as Maintenance, ` +
          'so it cannot be assigned to anyone until you resolve this issue.'
      )
      .then((ok) => {
        if (!ok) {
          return;
        }
        this.crud.startWorkOrder(issue.WorkOrderId).subscribe({
          next: () => {
            this.notify.success(`${issue.Reference} started. The asset is now in maintenance.`);
            this.loadAll();
          },
          error: (error) => this.notify.error(error?.error?.detail || 'Unable to start work on this issue.')
        });
      });
  }

  openResolve(issue: ReportedIssue): void {
    this.resolvingId = issue.WorkOrderId;
    this.resolutionNote = '';
    this.repairCost = issue.RepairCost ?? null;
  }

  cancelResolve(): void {
    this.resolvingId = null;
    this.resolutionNote = '';
    this.repairCost = null;
  }

  /** Close the issue off. The backend stamps who resolved it, and when, from the token. */
  confirmResolve(issue: ReportedIssue): void {
    const note = this.resolutionNote.trim();
    if (!note) {
      this.notify.error('Say what was done to resolve the issue.');
      return;
    }

    this.crud
      .resolveWorkOrder(issue.WorkOrderId, {
        Resolution: note,
        RepairCost: this.repairCost ?? undefined
      })
      .subscribe({
        next: (resolved) => {
          this.notify.success(
            `${resolved.Reference || 'Issue'} resolved. The asset has gone back to ` +
              `${issue.ReportedByName || 'its holder'}, or is Available if nobody was holding it.`
          );
          this.cancelResolve();
          this.loadAll();
        },
        error: (error) => this.notify.error(error?.error?.detail || 'Unable to resolve this issue.')
      });
  }

  /** Approve, reject or complete an equipment request. */
  setRequestStatus(request: ProcurementRequest, status: string): void {
    if (!request.ProcurementId) {
      return;
    }
    this.crud.updateProcurement(request.ProcurementId, { Status: status }).subscribe({
      next: () => {
        this.notify.success(`${request.Reference || 'Request'} marked as ${status}.`);
        this.loadAll();
      },
      error: (error) => this.notify.error(error?.error?.detail || 'Unable to update this request.')
    });
  }

  /** API timestamps are naive UTC, so they are read as UTC and shown in local time. */
  formatDate(value?: string | null): string {
    const date = parseApiDate(value);
    if (!date) return value ? String(value) : '—';
    return date.toLocaleString();
  }
}
