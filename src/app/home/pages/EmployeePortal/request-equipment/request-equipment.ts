import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { NgForm } from '@angular/forms';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { NotificationService } from 'src/app/services/notification.service';
import { EmployeePortalService, MyRequestPayload } from 'src/app/services/employee-portal.service';
import { DetailedCategory, OimsCrudService, ProcurementRequest } from 'src/app/services/oims-crud.service';
import { formatPortalDate, savePortalCsv, savePortalTablePdf, statusBadgeClass } from '../portal-export.util';

const EXPORT_HEADERS = ['Reference', 'Item', 'Quantity', 'Category', 'Subcategory', 'Status', 'Raised On', 'Justification'];

@Component({
  selector: 'app-request-equipment',
  imports: [SharedModule],
  templateUrl: './request-equipment.html',
  styleUrl: './request-equipment.scss'
})
export class RequestEquipment implements OnInit {
  private readonly portal = inject(EmployeePortalService);
  private readonly crud = inject(OimsCrudService);
  private readonly notify = inject(NotificationService);
  private readonly cd = inject(ChangeDetectorRef);

  requests: ProcurementRequest[] = [];
  categories: DetailedCategory[] = [];
  topCategories: DetailedCategory[] = [];
  subCategories: DetailedCategory[] = [];

  model: MyRequestPayload = { Item: '', Quantity: 1, CategoryId: null, SubCategoryId: null, Justification: '' };
  isSaving = false;
  isLoading = true;

  search = '';
  page = 1;
  pageSize = 10;

  readonly formatDate = formatPortalDate;
  readonly badgeClass = statusBadgeClass;

  ngOnInit(): void {
    this.loadRequests();
    this.crud.getDetailedCategories().subscribe({
      next: (categories) => {
        this.categories = categories || [];
        // Only offer categories an administrator has left visible.
        this.topCategories = this.categories.filter((category) => !category.ParentId && Number(category.IsHidden) !== 1);
        this.cd.detectChanges();
      },
      error: () => {
        this.categories = [];
        this.topCategories = [];
        this.cd.detectChanges();
      }
    });
  }

  private loadRequests(): void {
    this.isLoading = true;
    this.portal.getMyRequests().subscribe({
      next: (requests) => {
        this.requests = requests || [];
        this.isLoading = false;
        this.cd.detectChanges();
      },
      error: () => {
        this.requests = [];
        this.isLoading = false;
        this.cd.detectChanges();
      }
    });
  }

  onCategoryChange(categoryId?: number | null): void {
    this.model.SubCategoryId = null;
    const parent = this.categories.find((category) => category.DetailedCategoryId === categoryId);
    this.subCategories = (parent?.children ?? []).filter((child) => Number(child.IsHidden) !== 1);
  }

  submit(form: NgForm): void {
    if (!form.valid) {
      form.form.markAllAsTouched();
      return;
    }

    this.isSaving = true;
    const payload: MyRequestPayload = {
      Item: (this.model.Item || '').trim(),
      Quantity: Number(this.model.Quantity) || 1,
      CategoryId: this.model.CategoryId ?? null,
      SubCategoryId: this.model.SubCategoryId ?? null,
      Justification: (this.model.Justification || '').trim() || null
    };

    this.portal.createMyRequest(payload).subscribe({
      next: (created) => {
        this.isSaving = false;
        this.notify.success(`Request ${created.Reference || ''} submitted.`);
        form.resetForm({ Quantity: 1 });
        this.model = { Item: '', Quantity: 1, CategoryId: null, SubCategoryId: null, Justification: '' };
        this.subCategories = [];
        this.loadRequests();
      },
      error: (error) => {
        this.isSaving = false;
        this.notify.error(error?.error?.detail || 'Unable to submit your request.');
        this.cd.detectChanges();
      }
    });
  }

  categoryName(categoryId?: number | null): string {
    if (!categoryId) return '—';
    const match = this.categories.find((category) => category.DetailedCategoryId === categoryId);
    if (match) return match.Name;
    for (const category of this.categories) {
      const child = (category.children ?? []).find((item) => item.DetailedCategoryId === categoryId);
      if (child) return child.Name;
    }
    return '—';
  }

  get filteredRequests(): ProcurementRequest[] {
    const query = this.search.trim().toLowerCase();
    if (!query) return this.requests;
    return this.requests.filter((request) =>
      [request.Reference, request.Item, request.Status]
        .map((value) => String(value ?? '').toLowerCase())
        .some((value) => value.includes(query))
    );
  }

  get pagedRequests(): ProcurementRequest[] {
    const start = (this.page - 1) * this.pageSize;
    return this.filteredRequests.slice(start, start + this.pageSize);
  }

  onFilterChange(): void {
    this.page = 1;
  }
  totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredRequests.length / this.pageSize));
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
    return this.filteredRequests.map((request) => [
      request.Reference || '-',
      request.Item,
      request.Quantity,
      this.categoryName(request.CategoryId),
      this.categoryName(request.SubCategoryId),
      request.Status || 'Pending',
      formatPortalDate(request.CreatedAt),
      request.Justification || '-'
    ]);
  }

  downloadPdf(): void {
    savePortalTablePdf({
      filename: 'My_Equipment_Requests.pdf',
      title: 'My Equipment Requests',
      subtitle: `${this.filteredRequests.length} request(s) - generated ${formatPortalDate(new Date().toISOString())}`,
      headers: EXPORT_HEADERS,
      rows: this.exportRows()
    });
  }

  downloadCsv(): void {
    savePortalCsv('My_Equipment_Requests.csv', EXPORT_HEADERS, this.exportRows());
  }
}
