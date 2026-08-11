import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { AuthService } from 'src/app/services/auth.service';
import { OimsCrudService, ProcurementRequest } from 'src/app/services/oims-crud.service';
import { PendingAlertSettingsService, SNOOZE_HOURS } from 'src/app/services/pending-alert-settings.service';

const OPEN_ISSUE_STATUSES = ['open', 'in progress', 'pending'];
const SETTLED_REQUEST_STATUSES = ['completed', 'received', 'rejected', 'cancelled', 'delivered'];

/**
 * Standing reminder, bottom right, of what employees are waiting on: faults they have
 * reported and equipment they have asked for. It keeps coming back until the last item
 * has been handled, and links straight to the screen that handles them.
 *
 * "Later" only snoozes it for a few hours - it is never switched off for good from here,
 * because the alert cannot show itself again to be turned back on. That switch lives on
 * the Notifications screen.
 */
@Component({
  selector: 'app-pending-actions-alert',
  imports: [SharedModule, RouterModule],
  templateUrl: './pending-actions-alert.html',
  styleUrl: './pending-actions-alert.scss'
})
export class PendingActionsAlert implements OnInit {
  private readonly crud = inject(OimsCrudService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly cd = inject(ChangeDetectorRef);

  private readonly settings = inject(PendingAlertSettingsService);

  openIssues: Array<{ Reference?: string | null; ReportedByName?: string | null; Notes?: string | null }> = [];
  openRequests: ProcurementRequest[] = [];

  readonly snoozeHours = SNOOZE_HOURS;

  get isHandler(): boolean {
    const role = (this.auth.role || '').toLowerCase();
    return role === 'admin' || role === 'hr';
  }

  get total(): number {
    return this.openIssues.length + this.openRequests.length;
  }

  get visible(): boolean {
    return this.isHandler && this.settings.canShow() && this.total > 0;
  }

  ngOnInit(): void {
    if (!this.isHandler) {
      return;
    }

    forkJoin({
      // Above the default page size, so an older unhandled item is not missed.
      workorders: this.crud.getWorkOrders(1000).pipe(catchError(() => of([]))),
      procurements: this.crud.getProcurements(1000).pipe(catchError(() => of([])))
    }).subscribe((data) => {
      // Only what employees raised themselves - work orders opened automatically by a
      // status change are the maintenance screen's business, not a pending request.
      this.openIssues = (data.workorders || []).filter(
        (workorder: any) =>
          workorder.ReportedByEmployeeId && OPEN_ISSUE_STATUSES.includes(String(workorder.Status || '').trim().toLowerCase())
      );
      this.openRequests = (data.procurements || []).filter(
        (request: any) =>
          request.RequestedByEmployeeId &&
          !SETTLED_REQUEST_STATUSES.includes(String(request.Status || '').trim().toLowerCase())
      );
      this.cd.detectChanges();
    });
  }

  /**
   * Snoozed, not switched off: it comes back in a few hours if anything is still
   * waiting. Turning it off for good is a setting on the Notifications screen.
   */
  dismiss(): void {
    this.settings.snooze();
    this.cd.detectChanges();
  }

  handle(tab: 'issues' | 'requests'): void {
    this.router.navigate(['/inventory/employee-requests'], { queryParams: { tab } });
  }
}
