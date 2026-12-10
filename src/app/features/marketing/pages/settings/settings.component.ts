import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MarketingCoreService } from '../../data/core.gateway';
import { MarketingSettings } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';

/** `/marketing/settings` — §4 thresholds used by alerts, budget and automation. */
@Component({
  selector: 'app-mkt-settings',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, MockRibbonComponent, LoadErrorComponent, TranslatePipe],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingSettingsComponent implements OnInit {
  private readonly core = inject(MarketingCoreService);
  private readonly access = inject(MarketingAccessStore);
  private readonly feedback = inject(MarketingFeedback);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly canManage = computed(() => this.access.can('settings.manage'));
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly currency = signal('EGP');
  private readonly serverErrors = signal<Record<string, string[]>>({});

  readonly form = this.fb.group({
    budgetWarningPercent: [80, [Validators.required, Validators.min(1), Validators.max(100)]],
    campaignEndingSoonDays: [3, [Validators.required, Validators.min(1), Validators.max(30)]],
    lowConversionPercent: [5, [Validators.required, Validators.min(0), Validators.max(100)]],
    maxCostPerLead: [null as number | null, [Validators.min(0.01)]],
    maxCostPerBuyer: [null as number | null, [Validators.min(0.01)]],
    noLeadsAfterDays: [3, [Validators.required, Validators.min(1), Validators.max(60)]],
    automationRunTime: ['09:00', [Validators.required, Validators.pattern(/^\d{2}:\d{2}$/)]],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.core.gateway
      .settings()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.apply(s);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(this.feedback.message(err));
          this.loading.set(false);
        },
      });
  }

  err(field: string): string | null {
    const server = this.serverErrors()[field]?.[0];
    if (server) return server;
    const c = this.form.get(field);
    return c?.invalid && (c.touched || c.dirty) ? this.feedback.t('marketing.settings.invalid') : null;
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving() || !this.canManage()) return;
    const v = this.form.getRawValue();
    const body: MarketingSettings = {
      budgetWarningPercent: Number(v.budgetWarningPercent),
      campaignEndingSoonDays: Number(v.campaignEndingSoonDays),
      lowConversionPercent: Number(v.lowConversionPercent),
      maxCostPerLead: v.maxCostPerLead ? Number(v.maxCostPerLead) : null,
      maxCostPerBuyer: v.maxCostPerBuyer ? Number(v.maxCostPerBuyer) : null,
      noLeadsAfterDays: Number(v.noLeadsAfterDays),
      automationRunTime: v.automationRunTime ?? '09:00',
      currency: this.currency(),
    };
    this.saving.set(true);
    this.serverErrors.set({});
    this.core.gateway
      .saveSettings(body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.saving.set(false);
          this.apply(s);
          this.feedback.success('marketing.common.saved');
        },
        error: (err) => {
          this.saving.set(false);
          this.serverErrors.set(fieldErrorsOf(err));
          this.feedback.error(err);
        },
      });
  }

  private apply(s: MarketingSettings): void {
    this.currency.set(s.currency || 'EGP');
    this.form.reset({
      budgetWarningPercent: s.budgetWarningPercent,
      campaignEndingSoonDays: s.campaignEndingSoonDays,
      lowConversionPercent: s.lowConversionPercent,
      maxCostPerLead: s.maxCostPerLead,
      maxCostPerBuyer: s.maxCostPerBuyer,
      noLeadsAfterDays: s.noLeadsAfterDays,
      automationRunTime: s.automationRunTime,
    });
    if (this.canManage()) this.form.enable();
    else this.form.disable();
  }
}
