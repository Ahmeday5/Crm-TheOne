import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TRANSLATIONS, resolveKey } from '../../../../core/i18n';
import { LanguageService } from '../../../../core/services/language.service';
import { MultiSelectComponent, MultiSelectOption } from '../../../../shared/components/multi-select/multi-select.component';
import { SlidePanelComponent } from '../../../../shared/components/slide-panel/slide-panel.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import {
  CONTRACT_STATES,
  FOLLOW_UP_OUTCOMES,
  FOLLOW_UP_PRIORITIES,
  FOLLOW_UP_STATUSES,
  FollowUpFilterParams,
  FollowUpLookups,
} from '../../models/customer-follow-up.models';
import { FilterKey, cleanFilters, hasInvertedRange } from '../../utils/follow-up-filters.util';

interface MultiField {
  key: FilterKey;
  label: string;
  options: MultiSelectOption[];
}

interface RangeField {
  label: string;
  from: FilterKey;
  to: FilterKey;
}

const UNASSIGNED = '__unassigned__';

/**
 * Every filter of the list. Edits a draft and emits it on "apply", so the
 * list isn't reloaded on each keystroke. Mounted only while open.
 */
@Component({
  selector: 'app-follow-up-filters-panel',
  standalone: true,
  imports: [FormsModule, MultiSelectComponent, NgTemplateOutlet, SlidePanelComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './filters-panel.component.html',
  styleUrl: './filters-panel.component.scss',
})
export class FollowUpFiltersPanelComponent implements OnInit {
  private readonly language = inject(LanguageService);

  readonly filters = input.required<FollowUpFilterParams>();
  readonly lookups = input<FollowUpLookups | null>(null);
  /** Rep / support / "last contacted by" pickers — only for who sees the whole team. */
  readonly showPeople = input(false);
  readonly applied = output<FollowUpFilterParams>();
  readonly closed = output<void>();

  protected readonly unassigned = UNASSIGNED;
  protected readonly draft = signal<FollowUpFilterParams>({});
  protected readonly inverted = computed(() => hasInvertedRange(cleanFilters(this.draft())));
  protected readonly salesPerson = computed(() => (this.draft().Unassigned ? UNASSIGNED : this.draft().SalesPersonId ?? null));

  protected readonly followUpMulti = computed<MultiField[]>(() => [
    this.enumField('Status', 'status', 'status', FOLLOW_UP_STATUSES),
    this.enumField('ExcludeStatus', 'excludeStatus', 'status', FOLLOW_UP_STATUSES),
    this.enumField('LastOutcome', 'lastOutcome', 'outcome', FOLLOW_UP_OUTCOMES),
    this.enumField('Priority', 'priority', 'priority', FOLLOW_UP_PRIORITIES),
  ]);
  protected readonly contractMulti = computed<MultiField[]>(() => [
    this.enumField('ContractState', 'contractState', 'contractState', CONTRACT_STATES),
  ]);
  protected readonly customerMulti = computed<MultiField[]>(() => [
    { key: 'ServiceId', label: 'service', options: this.lookups()?.services ?? [] },
  ]);

  protected readonly followUpFlags = [
    { key: 'DoNotContact', label: 'doNotContact' },
    { key: 'HasOpenTickets', label: 'hasOpenTickets' },
    { key: 'HasNextFollowUp', label: 'hasNextFollowUp' },
  ] as const;
  protected readonly followUpDates: RangeField[] = [
    { label: 'contacted', from: 'ContactedFrom', to: 'ContactedTo' },
    { label: 'nextFollowUp', from: 'NextFollowUpFrom', to: 'NextFollowUpTo' },
  ];
  protected readonly contractDates: RangeField[] = [
    { label: 'contractStart', from: 'ContractStartFrom', to: 'ContractStartTo' },
    { label: 'contractEnd', from: 'ContractEndFrom', to: 'ContractEndTo' },
  ];
  protected readonly customerDates: RangeField[] = [{ label: 'created', from: 'CreatedFrom', to: 'CreatedTo' }];
  protected readonly contractNumbers: RangeField[] = [
    { label: 'price', from: 'MinPrice', to: 'MaxPrice' },
    { label: 'contractsCount', from: 'MinContracts', to: 'MaxContracts' },
  ];
  protected readonly customerLookups = computed(() => [
    { key: 'SourceId' as const, label: 'source', options: this.lookups()?.sources ?? [] },
    { key: 'CountryId' as const, label: 'country', options: this.lookups()?.countries ?? [] },
    { key: 'GovernorateId' as const, label: 'governorate', options: this.lookups()?.governorates ?? [] },
  ]);

  ngOnInit(): void {
    this.draft.set({ ...this.filters() });
  }

  protected set(key: FilterKey, value: unknown): void {
    this.draft.update((d) => ({ ...d, [key]: value === null || value === '' ? undefined : value }));
  }

  protected setSalesPerson(value: string | null): void {
    const unassigned = value === UNASSIGNED;
    this.draft.update((d) => ({ ...d, Unassigned: unassigned || undefined, SalesPersonId: unassigned ? undefined : value ?? undefined }));
  }

  /** The search box lives outside the panel, so "clear" leaves it alone. */
  protected reset(): void {
    this.draft.set({ Search: this.draft().Search });
  }

  protected apply(): void {
    if (this.inverted()) return;
    this.applied.emit(cleanFilters(this.draft()));
  }

  private enumField(key: FilterKey, label: string, group: string, values: readonly string[]): MultiField {
    const dict = TRANSLATIONS[this.language.lang()];
    return { key, label, options: values.map((id) => ({ id, name: resolveKey(dict, `customerFollowUp.${group}.${id}`) })) };
  }
}
