import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { NotificationService } from 'src/app/services/notification.service';
import { EmployeePortalService, MyAsset, MyIssue } from 'src/app/services/employee-portal.service';
import { DetailedAssetHistory, ProcurementRequest } from 'src/app/services/oims-crud.service';
import {
  formatPortalDate,
  savePortalCsv,
  savePortalSectionsPdf,
  savePortalTablePdf
} from '../portal-export.util';

/** One downloadable report: how it is titled, and how its rows are built. */
interface PortalReport {
  key: 'assets' | 'history' | 'requests' | 'issues';
  title: string;
  description: string;
  filename: string;
  headers: string[];
  rows: () => Array<Array<string | number | null>>;
  count: () => number;
}

@Component({
  selector: 'app-my-reports',
  imports: [SharedModule],
  templateUrl: './my-reports.html',
  styleUrl: './my-reports.scss'
})
export class MyReports implements OnInit {
  private readonly portal = inject(EmployeePortalService);
  private readonly notify = inject(NotificationService);
  private readonly cd = inject(ChangeDetectorRef);

  assets: MyAsset[] = [];
  history: DetailedAssetHistory[] = [];
  requests: ProcurementRequest[] = [];
  issues: MyIssue[] = [];
  isLoading = true;

  /** Past holdings are included here: a report is usually wanted in full. */
  includeReturnedAssets = true;

  readonly reports: PortalReport[] = [
    {
      key: 'assets',
      title: 'My Assets',
      description: 'Every asset issued to you, with serials, status, assignment and warranty dates.',
      filename: 'My_Assets',
      headers: ['Asset Tag', 'Asset', 'Category', 'Subcategory', 'Make / Model', 'Serial No', 'Status', 'Assigned', 'Warranty End', 'Returned'],
      rows: () =>
        this.assets.map((asset) => [
          asset.AssetTag || '-',
          asset.Name || '-',
          asset.CategoryName || '-',
          asset.SubCategory || '-',
          asset.MakeModel || '-',
          asset.SerialNo || '-',
          asset.Status || '-',
          formatPortalDate(asset.AssignedDate),
          formatPortalDate(asset.WarrantyEnd),
          asset.IsReturned ? formatPortalDate(asset.ReturnedDate) : '-'
        ]),
      count: () => this.assets.length
    },
    {
      key: 'history',
      title: 'My Asset History',
      description: 'Assignments, returns and issues recorded against your name over time.',
      filename: 'My_Asset_History',
      headers: ['Date', 'Action', 'Asset Tag', 'Asset', 'Notes'],
      rows: () =>
        this.history.map((row) => [
          formatPortalDate(row.ActionDate),
          row.Action || '-',
          row.AssetTag || '-',
          row.AssetName || '-',
          row.Notes || '-'
        ]),
      count: () => this.history.length
    },
    {
      key: 'requests',
      title: 'My Equipment Requests',
      description: 'Equipment you have asked for, and the status of each request.',
      filename: 'My_Equipment_Requests',
      headers: ['Reference', 'Item', 'Quantity', 'Status', 'Raised On', 'Justification'],
      rows: () =>
        this.requests.map((request) => [
          request.Reference || '-',
          request.Item,
          request.Quantity,
          request.Status || 'Pending',
          formatPortalDate(request.CreatedAt),
          request.Justification || '-'
        ]),
      count: () => this.requests.length
    },
    {
      key: 'issues',
      title: 'My Reported Issues',
      description: 'Faults you reported and the work orders raised from them.',
      filename: 'My_Reported_Issues',
      headers: ['Reference', 'Asset', 'Reported On', 'Status', 'Vendor', 'Completed On', 'Details'],
      rows: () =>
        this.issues.map((issue) => [
          issue.Reference || '-',
          this.assetLabel(issue.DetailedAssetId),
          formatPortalDate(issue.CreatedAt),
          issue.Status || 'open',
          issue.VendorName || '-',
          formatPortalDate(issue.CompletedAt),
          issue.Notes || '-'
        ]),
      count: () => this.issues.length
    }
  ];

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.isLoading = true;

    this.portal.getMyAssets(this.includeReturnedAssets).subscribe({
      next: (assets) => {
        this.assets = assets || [];
        this.isLoading = false;
        this.cd.detectChanges();
      },
      error: () => {
        this.assets = [];
        this.isLoading = false;
        this.cd.detectChanges();
      }
    });

    this.portal.getMyHistory().subscribe({
      next: (history) => {
        this.history = history || [];
        this.cd.detectChanges();
      },
      error: () => {
        this.history = [];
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
  }

  onScopeChange(): void {
    this.loadAll();
  }

  private assetLabel(assetId?: number | null): string {
    const asset = this.assets.find((item) => item.DetailedAssetId === assetId);
    if (!asset) return assetId ? `Asset #${assetId}` : '-';
    return [asset.AssetTag, asset.Name].filter(Boolean).join(' - ') || `Asset #${assetId}`;
  }

  private generatedOn(): string {
    return formatPortalDate(new Date().toISOString());
  }

  downloadPdf(report: PortalReport): void {
    const rows = report.rows();
    if (!rows.length) {
      this.notify.info(`There is nothing in "${report.title}" to download yet.`);
      return;
    }
    savePortalTablePdf({
      filename: `${report.filename}.pdf`,
      title: report.title,
      subtitle: `${rows.length} record(s) - generated ${this.generatedOn()}`,
      headers: report.headers,
      rows
    });
  }

  downloadCsv(report: PortalReport): void {
    const rows = report.rows();
    if (!rows.length) {
      this.notify.info(`There is nothing in "${report.title}" to download yet.`);
      return;
    }
    savePortalCsv(`${report.filename}.csv`, report.headers, rows);
  }

  /** All four reports in a single PDF, so one download covers the whole picture. */
  downloadFullPack(): void {
    savePortalSectionsPdf({
      filename: 'My_OIMS_Report_Pack.pdf',
      title: 'My OIMS Report Pack',
      subtitle: `Generated ${this.generatedOn()}`,
      sections: this.reports.map((report) => ({
        heading: report.title,
        headers: report.headers,
        rows: report.rows(),
        emptyNote: `No records under ${report.title}.`
      }))
    });
  }

  get hasAnything(): boolean {
    return this.reports.some((report) => report.count() > 0);
  }
}
