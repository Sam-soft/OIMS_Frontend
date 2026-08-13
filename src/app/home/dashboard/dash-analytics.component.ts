import { ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { ApexOptions, ChartComponent, NgApexchartsModule } from 'ng-apexcharts';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { OimsCrudService } from 'src/app/services/oims-crud.service';
import { RouterModule } from '@angular/router';
import { PendingActionsAlert } from './pending-actions-alert/pending-actions-alert';

@Component({
  selector: 'app-dash-analytics',
  imports: [SharedModule, NgApexchartsModule, RouterModule, PendingActionsAlert],
  templateUrl: './dash-analytics.component.html',
  styleUrls: ['./dash-analytics.component.scss']
})
export class DashAnalyticsComponent implements OnInit, OnDestroy {
  @ViewChild('inventoryTrendChart') inventoryTrendChart?: ChartComponent;
  @ViewChild('assetHealthChart') assetHealthChart?: ChartComponent;

  data: any;
  chartOptions: Partial<ApexOptions> = {
    chart: {
      height: 260,
      type: 'line',
      toolbar: { show: false },
      // Draw once on load, then update without re-animating: an animated redraw fires on
      // every resize step, which reads as the chart flickering rather than settling.
      animations: { enabled: true, dynamicAnimation: { enabled: false } },
      redrawOnWindowResize: true,
      redrawOnParentResize: true
    },
    dataLabels: { enabled: false },
    stroke: { width: 3, curve: 'smooth' },
    series: [{ name: 'Assets Added', data: [] }],
    legend: { position: 'top' },
    xaxis: { categories: [], axisBorder: { show: false } },
    yaxis: { min: 0 },
    colors: ['#2563eb'],
    fill: {
      type: 'gradient',
      gradient: {
        shade: 'light',
        gradientToColors: ['#60a5fa'],
        shadeIntensity: 0.3,
        type: 'horizontal',
        opacityFrom: 0.9,
        opacityTo: 0.8,
        stops: [0, 100]
      }
    },
    grid: { borderColor: '#e5e7eb' }
  };

  statusChartOptions: Partial<ApexOptions> = {
    chart: {
      type: 'donut',
      height: 220,
      animations: { enabled: true, dynamicAnimation: { enabled: false } },
      redrawOnWindowResize: true,
      redrawOnParentResize: true
    },
    dataLabels: { enabled: true },
    labels: ['In use', 'Available', 'Maintenance', 'Needs review'],
    series: [0, 0, 0, 0],
    legend: { position: 'bottom' },
    colors: ['#2563eb', '#16a34a', '#f59e0b', '#ef4444'],
    plotOptions: { pie: { donut: { size: '68%' } } },
    tooltip: { theme: 'light' }
  };

  /** True while the health donut has nothing to draw, so the card can say so. */
  hasAssetHealthData = false;

  summaryCards: Array<{ title: string; value: string; trend: string; icon: string; accent: string }> = [];
  renewals: Array<{ name: string; owner: string; due: string; severity: string }> = [];
  activityFeed: Array<{ title: string; detail: string; time: string }> = [];
  lowStockAlerts: Array<{ name: string; quantity: number; detail: string }> = [];
  criticalItems: Array<{ title: string; detail: string; severity: string }> = [];
  heatmap: Array<{ department: string; count: number }> = [];
  lastUpdated = '';
  isLoading = true;
  /** Pending debounced reflow, so a burst of resize events only redraws once. */
  private reflowTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly crud: OimsCrudService, private readonly cdr: ChangeDetectorRef) { }

  ngOnInit(): void {
    this.loadDashboardData();
  }

  ngOnDestroy(): void {
    if (this.reflowTimer !== null) {
      clearTimeout(this.reflowTimer);
    }
  }

  loadDashboardData(): void {

    this.isLoading = true;

    forkJoin({
      // assets: this.crud.getAssets().pipe(catchError(() => of([]))),
      detailedAssets: this.crud.getDetailedAssets().pipe(catchError(() => of([]))),
      // assignments: this.crud.getAssetAssignments(),
      assignments: this.crud.getDetailedAssignments().pipe(catchError(() => of([]))),
      employees: this.crud.getEmployees().pipe(catchError(() => of([]))),
      procurements: this.crud.getProcurements().pipe(catchError(() => of([]))),
      licenses: this.crud.getLicenses().pipe(catchError(() => of([])))
    }).subscribe({

      next: (data) => {
        // const assets = data.assets || [];
        const detailedAssets = data.detailedAssets || [];
        const assignments = data.assignments || [];
        const employees = data.employees || [];
        const procurements = data.procurements || [];
        const licenses = data.licenses || [];
        
        // An asset is in use when it has an assignment that has not been returned.
        const openAssignments = assignments.filter((assignment: any) => !Number(assignment.IsReturned));
        const assetsInUse = new Set<number>(openAssignments.map((assignment: any) => Number(assignment.DetailedAssetId)));
        const maintenanceAssets = detailedAssets.filter((asset: any) => /maintenance|damaged|repair|warning/i.test(String(asset.Status || '')));
        const reviewAssets = detailedAssets.filter(
          (asset: any) => !maintenanceAssets.includes(asset) && /review|needs|pending/i.test(String(asset.Status || ''))
        );
        // Counted off the asset list rather than by subtracting assignment rows, which
        // could once report a negative total when an asset carried several of them.
        const inUseAssets = detailedAssets.filter(
          (asset: any) =>
            assetsInUse.has(Number(asset.DetailedAssetId)) && !maintenanceAssets.includes(asset) && !reviewAssets.includes(asset)
        );
        const availableAssets = detailedAssets.filter(
          (asset: any) =>
            !assetsInUse.has(Number(asset.DetailedAssetId)) && !maintenanceAssets.includes(asset) && !reviewAssets.includes(asset)
        );
        const pendingProcurements = procurements.filter(
          (item: any) => !['completed', 'received', 'rejected', 'cancelled', 'delivered'].includes(String(item.Status || '').toLowerCase())
        );

        this.summaryCards = [
          { title: 'Total Assets', value: String(detailedAssets.length), trend: `${availableAssets.length} available now`, icon: 'icon-box', accent: 'bg-primary' },
          { title: 'Assets In Use', value: String(inUseAssets.length), trend: `${openAssignments.length}  assigned assignment(s)`, icon: 'icon-user', accent: 'bg-success' },
          { title: 'Maintenance', value: String(maintenanceAssets.length), trend: `${reviewAssets.length} need review`, icon: 'icon-tool', accent: 'bg-warning' },
          { title: 'Procurement', value: String(procurements.length), trend: `${pendingProcurements.length} awaiting action`, icon: 'icon-shopping-cart', accent: 'bg-danger' }
        ];

        this.chartOptions = {
          ...this.chartOptions,
          xaxis: { categories: this.buildMonthLabels(), axisBorder: { show: true } },
          series: [{ name: 'Assets added', data: this.buildMonthSeries(detailedAssets) }]
        };

        // Real counts only: the donut used to floor every slice at 1, so an empty
        // category still drew a wedge and the percentages were wrong.
        const healthSeries = [inUseAssets.length, availableAssets.length, maintenanceAssets.length, reviewAssets.length];
        this.hasAssetHealthData = healthSeries.some((value) => value > 0);
        this.statusChartOptions = { ...this.statusChartOptions, series: healthSeries };

        // Warranty cover, in place of the old "low stock" list: detailed assets carry no
        // quantity, so that list matched every asset and reported "0 left" for each.
        this.lowStockAlerts = detailedAssets
          .filter((asset: any) => this.isExpiringSoon(asset.WarrantyEnd))
          .sort((a: any, b: any) => String(a.WarrantyEnd).localeCompare(String(b.WarrantyEnd)))
          .slice(0, 5)
          .map((asset: any) => ({
            name: asset.AssetTag ? `${asset.AssetTag} · ${asset.Name}` : asset.Name || 'Unnamed asset',
            quantity: this.daysUntil(asset.WarrantyEnd) ?? 0,
            detail: `Warranty ends ${asset.WarrantyEnd}`
          }));

        this.renewals = licenses
          .filter((license: any) => license.RenewalDate)
          .sort((a: any, b: any) => String(a.RenewalDate).localeCompare(String(b.RenewalDate)))
          .slice(0, 3)
          .map((license: any) => ({
            name: license.SoftwareName,
            owner: license.Vendor || 'IT Operations',
            due: `Due ${license.RenewalDate}`,
            severity: this.getRenewalSeverity(license.RenewalDate)
          }));

        this.heatmap = this.buildAssignmentHeatmap(assignments, employees);

        this.criticalItems = [
          ...maintenanceAssets.slice(0, 2).map((asset: any) => ({
            title: asset.Name || 'Unnamed asset',
            detail: `Status: ${asset.Status || 'Unknown'}`,
            severity: 'high'
          })),
          ...this.lowStockAlerts.slice(0, 2).map((item: any) => ({
            title: item.name,
            detail: item.detail,
            severity: 'medium'
          })),
          ...licenses.filter((license: any) => this.isExpiringSoon(license.RenewalDate)).slice(0, 2).map((license: any) => ({
            title: license.SoftwareName,
            detail: `Renewal: ${license.RenewalDate || 'Not set'}`,
            severity: 'medium'
          }))
        ].slice(0, 6);

        this.activityFeed = [
          { title: 'Asset inventory refreshed', detail: `${detailedAssets.length} assets loaded from the backend.`, time: 'Just now' },
          { title: 'Assignments synced', detail: `${openAssignments.length} of ${assignments.length} assignment records are still open.`, time: 'Updated live' },
          { title: 'Warranty review generated', detail: `${this.lowStockAlerts.length} asset(s) need warranty attention.`, time: 'Based on current records' }
        ];

        this.lastUpdated = new Date().toLocaleString();
        this.isLoading = false;
        this.cdr.detectChanges();
        this.reflowCharts();
      },
      error: () => {
        this.summaryCards = [];
        this.renewals = [];
        this.activityFeed = [];
        this.lowStockAlerts = [];
        this.criticalItems = [];
        this.heatmap = [];
        this.lastUpdated = 'Unable to load data';
        this.isLoading = false;
        this.cdr.detectChanges();
        this.reflowCharts();
      }

    });



  }

  /**
   * Nudges both charts to re-measure their container, once the layout has settled.
   *
   * Deliberately does NOT dispatch a window resize event: doing that from inside the
   * resize handler re-entered this method forever, so every window resize or browser
   * zoom left the charts redrawing on a loop and the tooltip flickering. Redraws are
   * unanimated for the same reason - an animated redraw on every resize step reads as a
   * flicker.
   */
  private reflowCharts(): void {
    if (this.reflowTimer !== null) {
      clearTimeout(this.reflowTimer);
    }
    this.reflowTimer = setTimeout(() => {
      this.reflowTimer = null;
      this.inventoryTrendChart?.updateOptions({}, false, false, false);
      this.assetHealthChart?.updateOptions({}, false, false, false);
    }, 150);
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.reflowCharts();
  }

  private buildMonthSeries(records: Array<any>): number[] {
    const labels = this.buildMonthLabels();
    const now = new Date();
    const keys: string[] = labels.map((_, idx) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (labels.length - 1 - idx), 1);
      return `${d.getFullYear()}-${String(d.getMonth()).padStart(2, '0')}`;
    });

    const counts = Array(keys.length).fill(0);

    records.forEach((record: any) => {
      const created = record.CreatedAt || record.createdAt || record.PurchaseDate || record.PurchaseDateTime || record.DateAdded || record.date || null;
      if (!created) return;
      const date = new Date(String(created));
      if (isNaN(date.getTime())) return;
      const key = `${date.getFullYear()}-${String(date.getMonth()).padStart(2, '0')}`;
      const idx = keys.indexOf(key);
      if (idx >= 0) counts[idx] += 1;
    });

    return counts;
  }

  private buildMonthLabels(): string[] {
    const labels: string[] = [];
    const now = new Date();
    // produce last 6 months, oldest -> newest
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      labels.push(d.toLocaleString(undefined, { month: 'short' }));
    }
    return labels;
  }

  private getRenewalSeverity(renewalDate: string | null | undefined): string {
    if (!renewalDate) return 'info';
    const today = new Date();
    const due = new Date(renewalDate);
    const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 7) return 'warning';
    if (diffDays <= 30) return 'info';
    return 'success';
  }

  /** Whole days from today until `value`; negative once past, null when unset or unparseable. */
  private daysUntil(value: string | null | undefined): number | null {
    if (!value) return null;
    const target = new Date(value);
    if (Number.isNaN(target.getTime())) return null;
    const today = new Date();
    const startOfDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    return Math.round((startOfDay(target) - startOfDay(today)) / 86400000);
  }

  /** Within the next 30 days, or already past. */
  private isExpiringSoon(renewalDate: string | null | undefined): boolean {
    const days = this.daysUntil(renewalDate);
    return days !== null && days <= 30;
  }

  private buildAssignmentHeatmap(assignments: Array<any>, employees: Array<any>): Array<{ department: string; count: number }> {
    const counts = new Map<string, number>();
    assignments.forEach((assignment: any) => {
      const employee = employees.find((item: any) => item.EmployeeId === assignment.EmployeeId);
      const department = employee?.Department || 'Unassigned';
      counts.set(department, (counts.get(department) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([department, count]) => ({ department, count })).slice(0, 6);
  }
}
