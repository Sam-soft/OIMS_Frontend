import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import { Observable, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { DetailedAssetHistory, ProcurementRequest } from './oims-crud.service';

/**
 * The signed-in employee's own corner of the inventory.
 *
 * Every call here hits `/portal`, where the backend resolves the employee from the
 * bearer token, so nothing in this service takes an employee id: an employee can only
 * ever read or create their own records.
 */

/** A detailed asset as its holder sees it, together with the assignment that issued it. */
export interface MyAsset {
  AssignmentId: number;
  DetailedAssetId: number;
  AssetTag?: string | null;
  Name?: string | null;
  DetailedCategoryId?: number | null;
  CategoryName?: string | null;
  SubCategory?: string | null;
  MakeModel?: string | null;
  SerialNo?: string | null;
  Specifications?: string | null;
  Status?: string | null;
  PurchaseDate?: string | null;
  WarrantyEnd?: string | null;
  CustomValues?: string | null;
  AssignedDate?: string | null;
  ReturnedDate?: string | null;
  AssignedBy?: string | null;
  ReturnedBy?: string | null;
  Remarks?: string | null;
  IsReturned?: number | null;
}

export interface MyPortalSummary {
  EmployeeId: number;
  FullName?: string | null;
  Department?: string | null;
  Designation?: string | null;
  AssignedAssetCount: number;
  ReturnedAssetCount: number;
  OpenRequestCount: number;
  OpenIssueCount: number;
  ExpiringWarrantyCount: number;
}

/** A work order the employee raised against one of their own assets. */
export interface MyIssue {
  WorkOrderId: number;
  Reference?: string | null;
  DetailedAssetId: number;
  ReportedByEmployeeId?: number | null;
  ReportedByName?: string | null;
  VendorName?: string | null;
  Status?: string | null;
  RepairCost?: number | null;
  Notes?: string | null;
  CreatedAt?: string | null;
  CompletedAt?: string | null;
}

export interface MyRequestPayload {
  Item: string;
  Quantity: number;
  CategoryId?: number | null;
  SubCategoryId?: number | null;
  Justification?: string | null;
}

@Injectable({ providedIn: 'root' })
export class EmployeePortalService {
  private http = inject(HttpClient);
  private readonly base = `${environment.apiUrl.replace(/\/+$/, '')}/portal`;

  getSummary() {
    return this.http.get<MyPortalSummary>(`${this.base}/summary`);
  }

  /** Assets in hand. Past holdings are only included when `includeReturned` is set. */
  getMyAssets(includeReturned = false) {
    return this.http.get<MyAsset[]>(`${this.base}/assets`, {
      params: { include_returned: includeReturned }
    });
  }

  /**
   * The employee's whole history. The endpoint pages its results, so a plain GET would
   * stop at the first page and quietly hide the older events the screen filters over.
   */
  getMyHistory(): Observable<DetailedAssetHistory[]> {
    // 1000 is the largest page the API accepts; the page count is a runaway guard.
    const pageSize = 1000;
    const maxPages = 50;

    const readPage = (skip: number, collected: DetailedAssetHistory[], page: number): Observable<DetailedAssetHistory[]> =>
      this.http
        .get<DetailedAssetHistory[]>(`${this.base}/history`, { params: { skip, limit: pageSize } })
        .pipe(
          switchMap((batch) => {
            const rows = collected.concat(batch ?? []);
            if ((batch?.length ?? 0) < pageSize || page >= maxPages) {
              return of(rows);
            }
            return readPage(skip + pageSize, rows, page + 1);
          })
        );

    return readPage(0, [], 1);
  }

  getMyRequests() {
    return this.http.get<ProcurementRequest[]>(`${this.base}/requests`);
  }

  createMyRequest(payload: MyRequestPayload) {
    return this.http.post<ProcurementRequest>(`${this.base}/requests`, payload);
  }

  getMyIssues() {
    return this.http.get<MyIssue[]>(`${this.base}/issues`);
  }

  reportIssue(payload: { DetailedAssetId: number; Notes: string }) {
    return this.http.post<MyIssue>(`${this.base}/issues`, payload);
  }
}
