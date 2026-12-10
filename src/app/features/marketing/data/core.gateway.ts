import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply, mockUpload, nowIso } from '../../../core/mocks/mock-http.util';
import { ApiService, UploadEvent } from '../../../core/services/api.service';
import { MARKETING_PERMISSIONS, MarketingPermission, PERMISSION_GROUP_OF, DEFAULT_TITLE_PERMISSIONS } from '../marketing.permissions';
import { Attachment, MARKETING_TITLES, MarketingTitle } from '../models/common.models';
import { MarketingSettings, MediaPurpose, MyMarketingAccess, PermissionsMatrix, TeamMemberLite } from '../models/core.models';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { arr, readCtx, writeCtx } from './marketing-http.util';

/** §3 permissions · §4 settings · §5 media · §20.2 members — flag `marketingCore`. */
export interface MarketingCoreGateway {
  myAccess(): Observable<MyMarketingAccess>;
  matrix(): Observable<PermissionsMatrix>;
  settings(): Observable<MarketingSettings>;
  saveSettings(input: MarketingSettings): Observable<MarketingSettings>;
  upload(file: File, purpose: MediaPurpose): Observable<UploadEvent<Attachment>>;
  deleteMedia(id: number): Observable<unknown>;
  members(): Observable<TeamMemberLite[]>;
  setTitle(userId: string, title: MarketingTitle): Observable<TeamMemberLite>;
}

const EP = API_ENDPOINTS.marketingHub;

/** Image ≤ 10 MB, video ≤ 200 MB, documents ≤ 25 MB (§5). */
export const MEDIA_LIMITS = {
  Image: { exts: ['jpg', 'jpeg', 'png', 'webp', 'gif'], maxBytes: 10 * 1024 * 1024 },
  Video: { exts: ['mp4', 'mov'], maxBytes: 200 * 1024 * 1024 },
  Document: { exts: ['pdf', 'docx', 'xlsx', 'pptx', 'zip'], maxBytes: 25 * 1024 * 1024 },
} as const;

export function mediaKindOf(fileName: string): Attachment['kind'] | null {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  for (const [kind, rule] of Object.entries(MEDIA_LIMITS)) {
    if ((rule.exts as readonly string[]).includes(ext)) return kind as Attachment['kind'];
  }
  return null;
}

class HttpCoreGateway implements MarketingCoreGateway {
  constructor(private readonly api: ApiService) {}

  myAccess(): Observable<MyMarketingAccess> {
    return this.api.get<MyMarketingAccess>(EP.permissionsMe, { context: readCtx() }).pipe(
      map((d) => ({ role: d.role, title: d.title ?? null, permissions: arr(d.permissions) })),
    );
  }

  matrix(): Observable<PermissionsMatrix> {
    return this.api.get<PermissionsMatrix>(EP.permissionsMatrix, { context: readCtx() }).pipe(
      map((d) => ({ permissions: arr(d.permissions), titles: arr(d.titles).map((t) => ({ title: t.title, permissions: arr(t.permissions) })) })),
    );
  }

  settings(): Observable<MarketingSettings> {
    return this.api.get<MarketingSettings>(EP.settings, { context: readCtx() });
  }

  saveSettings(input: MarketingSettings): Observable<MarketingSettings> {
    return this.api.put<MarketingSettings>(EP.settings, input, { context: writeCtx() });
  }

  upload(file: File, purpose: MediaPurpose): Observable<UploadEvent<Attachment>> {
    const body = new FormData();
    body.append('file', file);
    body.append('purpose', purpose);
    return this.api.upload<Attachment>(EP.media, body, { context: writeCtx() });
  }

  deleteMedia(id: number): Observable<unknown> {
    return this.api.delete(EP.mediaById(id), { context: writeCtx() });
  }

  members(): Observable<TeamMemberLite[]> {
    return this.api.get<TeamMemberLite[]>(EP.teamMembers, { context: readCtx() }).pipe(map(arr));
  }

  setTitle(userId: string, title: MarketingTitle): Observable<TeamMemberLite> {
    return this.api.put<TeamMemberLite>(EP.teamTitle(userId), { title }, { context: writeCtx() });
  }
}

@Injectable({ providedIn: 'root' })
export class MockCoreGateway implements MarketingCoreGateway {
  private readonly db = inject(MarketingMockDb);

  myAccess(): Observable<MyMarketingAccess> {
    return mockReply(() => {
      const s = this.db.read();
      const me = this.db.me(s);
      return { role: me.role, title: me.role === 'Marketing' ? me.title ?? 'MarketingStaff' : null, permissions: this.db.permissions(s) };
    }, 120);
  }

  matrix(): Observable<PermissionsMatrix> {
    return mockReply(() => {
      this.db.requireHub();
      return {
        permissions: MARKETING_PERMISSIONS.map((code) => ({ code, group: PERMISSION_GROUP_OF[code] })),
        titles: MARKETING_TITLES.map((title) => ({ title, permissions: [...DEFAULT_TITLE_PERMISSIONS[title]] as MarketingPermission[] })),
      };
    });
  }

  settings(): Observable<MarketingSettings> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      return s.settings;
    });
  }

  saveSettings(input: MarketingSettings): Observable<MarketingSettings> {
    return mockReply(() =>
      this.db.write(null, (s) => {
        this.db.require('settings.manage', s);
        const errors: Record<string, string[]> = {};
        if (input.budgetWarningPercent < 1 || input.budgetWarningPercent > 100) errors['budgetWarningPercent'] = ['من 1 لـ 100'];
        if (input.campaignEndingSoonDays < 1 || input.campaignEndingSoonDays > 30) errors['campaignEndingSoonDays'] = ['من 1 لـ 30'];
        if (input.noLeadsAfterDays < 1 || input.noLeadsAfterDays > 60) errors['noLeadsAfterDays'] = ['من 1 لـ 60'];
        if (!/^\d{2}:\d{2}$/.test(input.automationRunTime)) errors['automationRunTime'] = ['الوقت لازم يكون HH:mm'];
        if (Object.keys(errors).length) throw { status: 400, message: 'راجع البيانات', fieldErrors: errors, reason: 'validation' };
        s.settings = { ...input, currency: s.settings.currency };
        return s.settings;
      }),
    );
  }

  upload(file: File, purpose: MediaPurpose): Observable<UploadEvent<Attachment>> {
    const kind = mediaKindOf(file.name);
    return mockUpload(file.size, () => {
      if (!kind) fail(400, 'file_type_not_allowed', 'نوع الملف غير مسموح');
      if (file.size > MEDIA_LIMITS[kind].maxBytes) fail(400, 'file_too_large', 'حجم الملف أكبر من المسموح');
      // Mock: the file lives as an object URL for this session only.
      const url = URL.createObjectURL(file);
      return this.db.write(null, (s) => {
        const me = this.db.me(s);
        const row: Attachment = {
          id: this.db.nextId(s, 'media'),
          fileName: file.name,
          url,
          contentType: file.type || 'application/octet-stream',
          kind,
          sizeBytes: file.size,
          width: null,
          height: null,
          durationSeconds: null,
          thumbnailUrl: kind === 'Image' ? url : null,
          uploadedBy: { id: me.id, fullName: me.fullName, imageUrl: me.imageUrl },
          uploadedAt: nowIso(),
        };
        s.media.push(row);
        void purpose;
        return row;
      });
    });
  }

  deleteMedia(id: number): Observable<unknown> {
    return mockReply(() =>
      this.db.write(null, (s) => {
        const used =
          s.content.some((c) => !c.isDeleted && c.mediaIds.includes(id)) ||
          s.requests.some((r) => !r.isDeleted && (r.attachmentIds.includes(id) || r.deliverableIds.includes(id))) ||
          s.tasks.some((t) => !t.isDeleted && t.attachmentIds.includes(id)) ||
          s.expenses.some((e) => !e.isDeleted && e.receiptId === id) ||
          s.ideas.some((i) => !i.isDeleted && i.attachmentIds.includes(id));
        if (used) fail(409, 'attachment_in_use', 'الملف مستخدم ومينفعش يتمسح');
        s.media = s.media.filter((m) => m.id !== id);
        return null;
      }),
    );
  }

  members(): Observable<TeamMemberLite[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      return this.db.team(s).map((u) => ({ id: u.id, fullName: u.fullName, imageUrl: u.imageUrl, title: u.title ?? 'MarketingStaff' }));
    }, 150);
  }

  setTitle(userId: string, title: MarketingTitle): Observable<TeamMemberLite> {
    return mockReply(() =>
      this.db.write(null, (s) => {
        if (this.db.me(s).role !== 'Admin') fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        const u = s.users.find((x) => x.id === userId);
        if (!u || u.role !== 'Marketing') fail(400, 'user_not_marketing', 'المستخدم مش من فريق التسويق');
        u.title = title;
        return { id: u.id, fullName: u.fullName, imageUrl: u.imageUrl, title };
      }),
    );
  }
}

/** Picks the live adapter, or the mock while `CONTRACT_MOCKS.marketingCore` is on. */
@Injectable({ providedIn: 'root' })
export class MarketingCoreService {
  private readonly http = new HttpCoreGateway(inject(ApiService));
  private readonly mock = inject(MockCoreGateway);

  get gateway(): MarketingCoreGateway {
    return isMocked('marketingCore') ? this.mock : this.http;
  }
}
