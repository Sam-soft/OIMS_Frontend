import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { EmployeePortalService } from 'src/app/services/employee-portal.service';
import { DetailedAssetHistory } from 'src/app/services/oims-crud.service';
import { formatPortalDate, savePortalCsv, savePortalTablePdf } from '../portal-export.util';

const EXPORT_HEADERS = ['Date', 'Action', 'Asset Tag', 'Asset', 'Notes'];

@Component({
  selector: 'app-my-history',
  imports: [SharedModule],
  templateUrl: './my-history.html',
  styleUrl: './my-history.scss'
})
export class MyHistory implements OnInit {
  private readonly portal = inject(EmployeePortalService);
  private readonly cd = inject(ChangeDetectorRef);

  history: DetailedAssetHistory[] = [];
  isLoading = true;
  loadFailed = false;

  search = '';
  selectedAction = '';
  page = 1;
  pageSize = 15;

  readonly formatDate = formatPortalDate;

  ngOnInit(): void {
    this.isLoading = true;
    this.portal.getMyHistory().subscribe({
      next: (history) => {
        this.history = history || [];
        this.isLoading = false;
        this.cd.detectChanges();
      },
      error: () => {
        this.history = [];
        this.isLoading = false;
        this.loadFailed = true;
        this.cd.detectChanges();
      }
    });
  }

  /** Actions that actually appear in this employee's history. */
  get actions(): string[] {
    const values = this.history.map((row) => (row.Action || '').trim()).filter((action) => action.length > 0);
    return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b));
  }

  get filteredHistory(): DetailedAssetHistory[] {
    const query = this.search.trim().toLowerCase();
    return this.history.filter((row) => {
      if (this.selectedAction && (row.Action || '').trim() !== this.selectedAction) {
        return false;
      }
      if (!query) {
        return true;
      }
      return [row.AssetTag, row.AssetName, row.Action, row.Notes]
        .map((value) => String(value ?? '').toLowerCase())
        .some((value) => value.includes(query));
    });
  }

  get pagedHistory(): DetailedAssetHistory[] {
    const start = (this.page - 1) * this.pageSize;
    return this.filteredHistory.slice(start, start + this.pageSize);
  }

  get hasFilters(): boolean {
    return !!this.search.trim() || !!this.selectedAction;
  }

  resetFilters(): void {
    this.search = '';
    this.selectedAction = '';
    this.page = 1;
  }

  onFilterChange(): void {
    this.page = 1;
  }
  totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredHistory.length / this.pageSize));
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

  private exportRows(): Array<Array<string | number | null>> {
    return this.filteredHistory.map((row) => [
      formatPortalDate(row.ActionDate),
      row.Action || '-',
      row.AssetTag || '-',
      row.AssetName || '-',
      row.Notes || '-'
    ]);
  }

  downloadPdf(): void {
    savePortalTablePdf({
      filename: 'My_Asset_History.pdf',
      title: 'My Asset History',
      subtitle: `${this.filteredHistory.length} record(s) - generated ${formatPortalDate(new Date().toISOString())}`,
      headers: EXPORT_HEADERS,
      rows: this.exportRows()
    });
  }

  downloadCsv(): void {
    savePortalCsv('My_Asset_History.csv', EXPORT_HEADERS, this.exportRows());
  }
}
