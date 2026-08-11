import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { EmployeePortalService, MyAsset } from 'src/app/services/employee-portal.service';
import {
  daysUntil,
  formatPortalDate,
  savePortalCsv,
  savePortalTablePdf,
  statusBadgeClass
} from '../portal-export.util';

/** Columns shared by this page's PDF and CSV exports, so both carry the same data. */
const EXPORT_HEADERS = [
  'Asset Tag',
  'Asset',
  'Category',
  'Subcategory',
  'Make / Model',
  'Serial No',
  'Status',
  'Assigned Date',
  'Warranty End',
  'Returned Date'
];

@Component({
  selector: 'app-my-assets',
  imports: [SharedModule, RouterModule],
  templateUrl: './my-assets.html',
  styleUrl: './my-assets.scss'
})
export class MyAssets implements OnInit {
  private readonly portal = inject(EmployeePortalService);
  private readonly router = inject(Router);
  private readonly cd = inject(ChangeDetectorRef);

  assets: MyAsset[] = [];
  isLoading = true;
  loadFailed = false;

  /** Past holdings are hidden by default: the page is about what the employee has now. */
  includeReturned = false;
  search = '';
  selectedCategory: string = '';
  page = 1;
  pageSize = 10;

  readonly formatDate = formatPortalDate;
  readonly badgeClass = statusBadgeClass;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading = true;
    this.loadFailed = false;
    this.portal.getMyAssets(this.includeReturned).subscribe({
      next: (assets) => {
        this.assets = assets || [];
        this.isLoading = false;
        this.page = 1;
        this.cd.detectChanges();
      },
      error: () => {
        this.assets = [];
        this.isLoading = false;
        this.loadFailed = true;
        this.cd.detectChanges();
      }
    });
  }

  onScopeChange(): void {
    this.load();
  }

  /** Categories present in the employee's own assets - no point listing the rest. */
  get categories(): string[] {
    const names = this.assets
      .map((asset) => (asset.CategoryName || '').trim())
      .filter((name) => name.length > 0);
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
  }

  get filteredAssets(): MyAsset[] {
    const query = this.search.trim().toLowerCase();
    return this.assets.filter((asset) => {
      if (this.selectedCategory && (asset.CategoryName || '').trim() !== this.selectedCategory) {
        return false;
      }
      if (!query) {
        return true;
      }
      return [asset.AssetTag, asset.Name, asset.MakeModel, asset.SerialNo, asset.SubCategory, asset.Status]
        .map((value) => String(value ?? '').toLowerCase())
        .some((value) => value.includes(query));
    });
  }

  get pagedAssets(): MyAsset[] {
    const start = (this.page - 1) * this.pageSize;
    return this.filteredAssets.slice(start, start + this.pageSize);
  }

  get hasFilters(): boolean {
    return !!this.search.trim() || !!this.selectedCategory || this.includeReturned;
  }

  resetFilters(): void {
    this.search = '';
    this.selectedCategory = '';
    this.page = 1;
    if (this.includeReturned) {
      this.includeReturned = false;
      this.load();
    }
  }

  onFilterChange(): void {
    this.page = 1;
  }

  totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredAssets.length / this.pageSize));
  }
  prevPage(): void {
    this.page = Math.max(1, this.page - 1);
  }
  nextPage(): void {
    this.page = Math.min(this.totalPages(), this.page + 1);
  }
  gotoPage(page: number): void {
    this.page = page;
  }

  /** Custom values as readable lines for the details popover. */
  customValueLines(asset: MyAsset): string[] {
    if (!asset.CustomValues) return [];
    try {
      const parsed = JSON.parse(asset.CustomValues);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return Object.entries(parsed)
          .filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '')
          .map(([key, value]) => `${key}: ${value}`);
      }
      return [];
    } catch {
      // Not JSON - show the raw text rather than dropping it.
      return [String(asset.CustomValues)];
    }
  }

  warrantyNote(asset: MyAsset): string {
    const days = daysUntil(asset.WarrantyEnd);
    if (days === null) return '';
    if (days < 0) return 'Warranty expired';
    if (days <= 30) return `Warranty ends in ${days} day(s)`;
    return '';
  }

  /** Takes the employee to the issue form with this asset already chosen. */
  reportProblem(asset: MyAsset): void {
    this.router.navigate(['/portal/report-issue'], { queryParams: { assetId: asset.DetailedAssetId } });
  }

  private exportRows(): Array<Array<string | number | null>> {
    return this.filteredAssets.map((asset) => [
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
    ]);
  }

  downloadPdf(): void {
    savePortalTablePdf({
      filename: 'My_Assets.pdf',
      title: 'My Assets',
      subtitle: `${this.filteredAssets.length} asset(s) - generated ${formatPortalDate(new Date().toISOString())}`,
      headers: EXPORT_HEADERS,
      rows: this.exportRows()
    });
  }

  downloadCsv(): void {
    savePortalCsv('My_Assets.csv', EXPORT_HEADERS, this.exportRows());
  }
}
