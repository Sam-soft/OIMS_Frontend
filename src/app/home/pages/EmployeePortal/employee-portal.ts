import { Component } from '@angular/core';
import { RouterModule } from '@angular/router';

/**
 * Route shell for the employee portal. Its pages are reached from the main side
 * navigation and each one fills the page, so there is nothing to render here beyond the
 * outlet itself.
 */
@Component({
  selector: 'app-employee-portal',
  imports: [RouterModule],
  templateUrl: './employee-portal.html',
  styleUrl: './employee-portal.scss'
})
export class EmployeePortal {}
