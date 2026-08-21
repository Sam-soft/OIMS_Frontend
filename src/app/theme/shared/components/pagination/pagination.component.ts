import { CommonModule } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';

/** Placeholder pushed between page numbers when a run of pages is skipped. */
export const PAGINATION_ELLIPSIS = '…';

/**
 * The pagination footer every listing shares: `Prev 1 2 3 … 19 Next`.
 *
 * Only the pages around the current one are printed, plus the first and the last, so a
 * list with hundreds of pages still fits on one line. The host keeps owning the page
 * number - it passes the current page in and reacts to `pageChange`.
 */
@Component({
  selector: 'app-pagination',
  imports: [CommonModule],
  templateUrl: './pagination.component.html',
  styleUrls: ['./pagination.component.scss']
})
export class PaginationComponent {
  page = input(1);
  totalPages = input(1);
  /** Hides the whole control while there is nothing to page through. */
  hideWhenSinglePage = input(false);

  pageChange = output<number>();

  readonly ellipsis = PAGINATION_ELLIPSIS;

  private readonly total = computed(() => Math.max(1, Math.floor(this.totalPages() || 1)));
  readonly current = computed(() => Math.min(this.total(), Math.max(1, Math.floor(this.page() || 1))));
  readonly visible = computed(() => !this.hideWhenSinglePage() || this.total() > 1);

  /** The links to draw: page numbers, with an ellipsis wherever pages are skipped. */
  readonly items = computed<Array<number | string>>(() => {
    const total = this.total();
    const current = this.current();

    // Three numbers around the current page, pinned to the ends of the range so the
    // first and last pages are always one click away.
    let start = Math.max(1, current - 1);
    let end = Math.min(total, current + 1);
    if (current <= 2) {
      start = 1;
      end = Math.min(total, 3);
    } else if (current >= total - 1) {
      start = Math.max(1, total - 2);
      end = total;
    }

    const items: Array<number | string> = [];
    if (start > 1) {
      items.push(1);
      if (start > 2) {
        items.push(PAGINATION_ELLIPSIS);
      }
    }
    for (let page = start; page <= end; page += 1) {
      items.push(page);
    }
    if (end < total) {
      if (end < total - 1) {
        items.push(PAGINATION_ELLIPSIS);
      }
      items.push(total);
    }
    return items;
  });

  isNumber(item: number | string): boolean {
    return typeof item === 'number';
  }

  go(page: number | string): void {
    if (typeof page !== 'number') {
      return;
    }
    const target = Math.min(this.total(), Math.max(1, page));
    if (target !== this.current()) {
      this.pageChange.emit(target);
    }
  }
}
