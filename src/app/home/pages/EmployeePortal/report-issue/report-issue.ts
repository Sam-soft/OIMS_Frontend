import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { NgForm } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { NotificationService } from 'src/app/services/notification.service';
import { EmployeePortalService, MyAsset, MyIssue } from 'src/app/services/employee-portal.service';
import { formatPortalDate, savePortalCsv, savePortalTablePdf, statusBadgeClass } from '../portal-export.util';

const EXPORT_HEADERS = ['Reference', 'Asset', 'Reported On', 'Status', 'Vendor', 'Completed On', 'Details'];

@Component({
  selector: 'app-report-issue',
  imports: [SharedModule],
  templateUrl: './report-issue.html',
  styleUrl: './report-issue.scss'
})
export class ReportIssue implements OnInit {
  private readonly portal = inject(EmployeePortalService);
  private readonly notify = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly cd = inject(ChangeDetectorRef);

  assets: MyAsset[] = [];
  issues: MyIssue[] = [];
  isLoading = true;
  isSaving = false;

  model: { DetailedAssetId: number | null; Notes: string } = { DetailedAssetId: null, Notes: '' };

  readonly formatDate = formatPortalDate;
  readonly badgeClass = statusBadgeClass;

  ngOnInit(): void {
    // My Assets links here with the asset already chosen.
    this.route.queryParams.subscribe((params) => {
      const assetId = params['assetId'] ? Number(params['assetId']) : null;
      if (assetId) {
        this.model.DetailedAssetId = assetId;
      }
    });
    this.loadAssets();
    this.loadIssues();
  }

  private loadAssets(): void {
    this.portal.getMyAssets().subscribe({
      next: (assets) => {
        this.assets = assets || [];
        this.cd.detectChanges();
      },
      error: () => {
        this.assets = [];
        this.cd.detectChanges();
      }
    });
  }

  private loadIssues(): void {
    this.isLoading = true;
    this.portal.getMyIssues().subscribe({
      next: (issues) => {
        this.issues = issues || [];
        this.isLoading = false;
        this.cd.detectChanges();
      },
      error: () => {
        this.issues = [];
        this.isLoading = false;
        this.cd.detectChanges();
      }
    });
  }

  assetLabel(assetId?: number | null): string {
    const asset = this.assets.find((item) => item.DetailedAssetId === assetId);
    if (!asset) return assetId ? `Asset #${assetId}` : '—';
    return [asset.AssetTag, asset.Name].filter(Boolean).join(' · ') || `Asset #${assetId}`;
  }

  submit(form: NgForm): void {
    if (!form.valid || !this.model.DetailedAssetId) {
      form.form.markAllAsTouched();
      return;
    }

    this.isSaving = true;
    this.portal
      .reportIssue({ DetailedAssetId: this.model.DetailedAssetId, Notes: (this.model.Notes || '').trim() })
      .subscribe({
        next: (created) => {
          this.isSaving = false;
          this.notify.success(
            `Issue ${created.Reference || ''} reported. The asset has been taken in for repair, so it is no longer ` +
              'listed against you - you can follow it below until it is resolved.'
          );
          form.resetForm();
          this.model = { DetailedAssetId: null, Notes: '' };
          this.loadIssues();
          // The asset has gone in for repair, so the picker must drop it.
          this.loadAssets();
        },
        error: (error) => {
          this.isSaving = false;
          this.notify.error(error?.error?.detail || 'Unable to report this issue.');
          this.cd.detectChanges();
        }
      });
  }

  private exportRows(): Array<Array<string | number | null>> {
    return this.issues.map((issue) => [
      issue.Reference || '-',
      this.assetLabel(issue.DetailedAssetId),
      formatPortalDate(issue.CreatedAt),
      issue.Status || 'open',
      issue.VendorName || '-',
      formatPortalDate(issue.CompletedAt),
      issue.Notes || '-'
    ]);
  }

  downloadPdf(): void {
    savePortalTablePdf({
      filename: 'My_Reported_Issues.pdf',
      title: 'My Reported Issues',
      subtitle: `${this.issues.length} issue(s) - generated ${formatPortalDate(new Date().toISOString())}`,
      headers: EXPORT_HEADERS,
      rows: this.exportRows()
    });
  }

  downloadCsv(): void {
    savePortalCsv('My_Reported_Issues.csv', EXPORT_HEADERS, this.exportRows());
  }
}
