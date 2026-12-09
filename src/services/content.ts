import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { recordAuditEvent } from "@/audit/record";
import { getDb, type DbExecutor } from "@/db/client";
import { logger } from "@/lib/logger";
import {
  cohortSessions,
  contentAssignments,
  contentVersions,
  contents,
  sessionTemplates,
  users,
  type Content,
  type ContentVersion,
} from "@/db/schema";
import {
  bodySchema,
  canTransitionContent,
  isEditable,
  isPublicContentType,
  isSessionContentType,
  parseBody,
  type ContentBody,
  type ContentStatus,
  type ContentType,
} from "@/domain/content";
import type { PublicLocale } from "@/domain/locale";
import { PUBLIC_BASE_PATH } from "@/domain/navigation";

/**
 * Study content (Phase 5).
 *
 * The publishing rules from docs/content-model.md, enforced here and by the
 * database rather than by convention:
 *   - Publishing NEVER mutates a published row. It archives the current live
 *     version and marks the new one published, in one transaction.
 *   - Only one PUBLISHED version exists per (content, locale) — a partial unique
 *     index guarantees it even under concurrent publishes.
 *   - Editing a published version is impossible; you create a new draft instead.
 */

export class InvalidTransitionError extends Error {
  constructor(from: string, to: string) {
    super(`Cannot move content version from ${from} to ${to}`);
    this.name = "InvalidTransitionError";
  }
}
export class NotFoundError extends Error {
  constructor(entity: string, id: string) {
    super(`${entity} ${id} not found in this study`);
    this.name = "NotFoundError";
  }
}
export class ConflictError extends Error {
  readonly reason: "duplicateKey" | "notEditable" | "invalidBody" | "noSession";
  constructor(reason: ConflictError["reason"]) {
    super(reason);
    this.name = "ConflictError";
    this.reason = reason;
  }
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export interface ContentListRow {
  id: string;
  type: ContentType;
  key: string;
  sessionCode: string | null;
  sessionName: string | null;
  /** The live Spanish version, when there is one. */
  publishedTitle: string | null;
  publishedVersion: number | null;
  /** A draft or in-review version waiting for attention. */
  workingStatus: ContentStatus | null;
  workingVersion: number | null;
  /** The working version's own id — lets the list open a status-change popup
   * directly, without a trip to the detail page first (2026-09-19 request:
   * "make them buttons and a pop-up appears with the options to change"). */
  workingVersionId: string | null;
  publishedVersionId: string | null;
  /** Galician (D-135): its live version number and any working draft's status. */
  galician: { publishedVersion: number | null; workingStatus: ContentStatus | null };
}

export async function listContents(studyId: string, locale: PublicLocale): Promise<ContentListRow[]> {
  const db = getDb();

  const rows = await db
    .select({
      id: contents.id,
      type: contents.type,
      key: contents.key,
      sessionCode: sessionTemplates.code,
      sessionName: sessionTemplates.nameEs,
    })
    .from(contents)
    .leftJoin(sessionTemplates, eq(sessionTemplates.id, contents.sessionTemplateId))
    .where(eq(contents.studyId, studyId))
    .orderBy(asc(contents.type), asc(contents.key));

  if (rows.length === 0) return [];

  const versions = await db
    .select({
      id: contentVersions.id,
      contentId: contentVersions.contentId,
      status: contentVersions.status,
      versionNumber: contentVersions.versionNumber,
      title: contentVersions.title,
    })
    .from(contentVersions)
    .where(
      and(
        inArray(
          contentVersions.contentId,
          rows.map((r) => r.id),
        ),
        eq(contentVersions.locale, locale),
        inArray(contentVersions.status, ["PUBLISHED", "DRAFT", "REVIEW"]),
      ),
    )
    .orderBy(desc(contentVersions.versionNumber));

  const galicianVersions = await db
    .select({
      contentId: contentVersions.contentId,
      status: contentVersions.status,
      versionNumber: contentVersions.versionNumber,
    })
    .from(contentVersions)
    .where(
      and(
        inArray(
          contentVersions.contentId,
          rows.map((r) => r.id),
        ),
        eq(contentVersions.locale, "gl"),
        inArray(contentVersions.status, ["PUBLISHED", "DRAFT", "REVIEW"]),
      ),
    );

  return rows.map((row) => {
    const gl = galicianVersions.filter((v) => v.contentId === row.id);
    const mine = versions.filter((v) => v.contentId === row.id);
    const published = mine.find((v) => v.status === "PUBLISHED");
    const working = mine.find((v) => v.status === "DRAFT" || v.status === "REVIEW");
    return {
      ...row,
      publishedTitle: published?.title ?? null,
      publishedVersion: published?.versionNumber ?? null,
      workingStatus: (working?.status as ContentStatus | undefined) ?? null,
      workingVersion: working?.versionNumber ?? null,
      workingVersionId: working?.id ?? null,
      publishedVersionId: published?.id ?? null,
      galician: {
        publishedVersion: gl.find((v) => v.status === "PUBLISHED")?.versionNumber ?? null,
        workingStatus:
          (gl.find((v) => v.status === "DRAFT" || v.status === "REVIEW")?.status as
            | ContentStatus
            | undefined) ?? null,
      },
    };
  });
}

export interface SessionSlotContent {
  contentId: string;
  /** The live Spanish title, else the working draft's, else the key. */
  title: string;
  /** Whether a Spanish version is live — only then does the public link work. */
  published: boolean;
}

/**
 * Each session template's preparation and integration content, for the
 * cohort panel's slots (D-159). The link on the content
 * (`contents.session_template_id`) IS the assignment, so whatever is linked
 * shows — published or not — and it's read in Spanish, the source (D-009,
 * D-135), whatever language the staff UI is in. Before this the panel read
 * only published pages in the UI's language, so with the Hub in English every
 * slot looked empty, and assigning a page "did nothing".
 *
 * If two items of one type point at the same session (nothing forbids it),
 * the one with a live version wins, then the first by key.
 */
export async function listSessionSlotContent(
  studyId: string,
): Promise<Map<string, { prep: SessionSlotContent | null; integration: SessionSlotContent | null }>> {
  const db = getDb();
  const rows = await db
    .select({ id: contents.id, type: contents.type, key: contents.key, templateId: contents.sessionTemplateId })
    .from(contents)
    .where(
      and(
        eq(contents.studyId, studyId),
        inArray(contents.type, ["SESSION_PREPARATION", "SESSION_INTEGRATION"]),
      ),
    )
    .orderBy(asc(contents.key));

  const linked = rows.filter((r) => r.templateId);
  const slots = new Map<string, { prep: SessionSlotContent | null; integration: SessionSlotContent | null }>();
  if (linked.length === 0) return slots;

  const versions = await db
    .select({ contentId: contentVersions.contentId, status: contentVersions.status, title: contentVersions.title })
    .from(contentVersions)
    .where(
      and(
        inArray(
          contentVersions.contentId,
          linked.map((r) => r.id),
        ),
        eq(contentVersions.locale, "es"),
        inArray(contentVersions.status, ["PUBLISHED", "DRAFT", "REVIEW"]),
      ),
    )
    .orderBy(desc(contentVersions.versionNumber));

  for (const row of linked) {
    const mine = versions.filter((v) => v.contentId === row.id);
    const live = mine.find((v) => v.status === "PUBLISHED");
    const candidate: SessionSlotContent = {
      contentId: row.id,
      title: live?.title ?? mine[0]?.title ?? row.key,
      published: Boolean(live),
    };
    const slot = slots.get(row.templateId as string) ?? { prep: null, integration: null };
    const field = row.type === "SESSION_PREPARATION" ? "prep" : "integration";
    const current = slot[field];
    if (!current || (!current.published && candidate.published)) slot[field] = candidate;
    slots.set(row.templateId as string, slot);
  }
  return slots;
}

/** `listContents` filtered to one session-content type — for a picker that lets
 * staff assign an EXISTING content item to a session slot (2026-09-19), rather
 * than only ever authoring a new one. */
export async function listContentsByType(
  studyId: string,
  locale: PublicLocale,
  type: Extract<ContentType, "SESSION_PREPARATION" | "SESSION_INTEGRATION">,
): Promise<ContentListRow[]> {
  const rows = await listContents(studyId, locale);
  return rows.filter((r) => r.type === type);
}

export interface ContentDetail {
  content: Content & { sessionCode: string | null };
  versions: (ContentVersion & { createdByName: string | null })[];
}

export async function getContentDetail(
  studyId: string,
  contentId: string,
  locale: PublicLocale,
): Promise<ContentDetail | null> {
  const db = getDb();

  const [row] = await db
    .select({ content: contents, sessionCode: sessionTemplates.code })
    .from(contents)
    .leftJoin(sessionTemplates, eq(sessionTemplates.id, contents.sessionTemplateId))
    .where(and(eq(contents.id, contentId), eq(contents.studyId, studyId)))
    .limit(1);
  if (!row) return null;

  const versions = await db
    .select({ version: contentVersions, createdByName: users.displayName })
    .from(contentVersions)
    .leftJoin(users, eq(users.id, contentVersions.createdBy))
    .where(and(eq(contentVersions.contentId, contentId), eq(contentVersions.locale, locale)))
    .orderBy(desc(contentVersions.versionNumber));

  return {
    content: { ...row.content, sessionCode: row.sessionCode },
    versions: versions.map((v) => ({ ...v.version, createdByName: v.createdByName })),
  };
}

export async function getVersion(
  studyId: string,
  versionId: string,
): Promise<{ version: ContentVersion; content: Content; sessionCode: string | null } | null> {
  const [row] = await getDb()
    .select({ version: contentVersions, content: contents, sessionCode: sessionTemplates.code })
    .from(contentVersions)
    .innerJoin(contents, eq(contents.id, contentVersions.contentId))
    .leftJoin(sessionTemplates, eq(sessionTemplates.id, contents.sessionTemplateId))
    .where(and(eq(contentVersions.id, versionId), eq(contents.studyId, studyId)))
    .limit(1);
  return row ?? null;
}

/**
 * The live page for a public slug. Used by the public site, which is why it
 * filters on PUBLISHED and on web-publishable types: a message template must
 * never be reachable as a web page.
 */
export async function getPublishedByKey(params: {
  key: string;
  locale: PublicLocale;
}): Promise<{
  title: string;
  body: ContentBody;
  coverImageUrl: string | null;
  coverImagePosition: number;
  updatedAt: Date;
  key: string;
} | null> {
  const [row] = await getDb()
    .select({
      title: contentVersions.title,
      body: contentVersions.body,
      coverImageUrl: contentVersions.coverImageUrl,
      coverImagePosition: contentVersions.coverImagePosition,
      updatedAt: contentVersions.publishedAt,
      key: contents.key,
      type: contents.type,
    })
    .from(contentVersions)
    .innerJoin(contents, eq(contents.id, contentVersions.contentId))
    .where(
      and(
        eq(contents.key, params.key),
        eq(contentVersions.locale, params.locale),
        eq(contentVersions.status, "PUBLISHED"),
      ),
    )
    .limit(1);

  if (!row || !isPublicContentType(row.type) || isSessionContentType(row.type)) return null;
  const { blocks, dropped } = parseBody(row.body);
  if (dropped > 0) logDroppedBlocks({ key: row.key, dropped });
  return {
    title: row.title,
    body: blocks,
    coverImageUrl: row.coverImageUrl,
    coverImagePosition: row.coverImagePosition,
    updatedAt: row.updatedAt ?? new Date(),
    key: row.key,
  };
}

/**
 * `parseBody` silently drops any block that fails schema validation rather
 * than take the whole public page down — the right call for availability,
 * but until this logging existed a drop was invisible everywhere: no error,
 * no metric, nothing a researcher or the founder would ever see (2026-09-29
 * finding, made while investigating an unrelated report). This is the one
 * place both public-read paths funnel through, so it only needs writing once.
 */
function logDroppedBlocks(params: { key: string; dropped: number }) {
  logger.warn(
    { event: "content.blocks_dropped", key: params.key, dropped: params.dropped },
    "a published content row had blocks that failed validation and were dropped from the public page",
  );
}

/**
 * Loads a public page in the reader's language, falling back to Spanish when
 * that language has no live version yet (D-135). `shown` says which one won,
 * so the page can tell the reader it is not in the language they chose.
 */
export async function inReadersLanguage<T>(
  locale: PublicLocale,
  load: (locale: PublicLocale) => Promise<T | null>,
): Promise<{ page: T; shown: PublicLocale } | null> {
  const wanted = await load(locale);
  if (wanted) return { page: wanted, shown: locale };
  if (locale === "es") return null;
  const spanish = await load("es");
  return spanish ? { page: spanish, shown: "es" } : null;
}

/** The live preparation or integration page for a session, by session code. */
export async function getPublishedForSession(params: {
  sessionCode: string;
  type: Extract<ContentType, "SESSION_PREPARATION" | "SESSION_INTEGRATION">;
  locale: PublicLocale;
}): Promise<{
  contentId: string;
  title: string;
  body: ContentBody;
  coverImageUrl: string | null;
  coverImagePosition: number;
  sessionName: string;
  updatedAt: Date;
} | null> {
  const [row] = await getDb()
    .select({
      contentId: contents.id,
      title: contentVersions.title,
      body: contentVersions.body,
      coverImageUrl: contentVersions.coverImageUrl,
      coverImagePosition: contentVersions.coverImagePosition,
      updatedAt: contentVersions.publishedAt,
      sessionName: sessionTemplates.nameEs,
    })
    .from(contentVersions)
    .innerJoin(contents, eq(contents.id, contentVersions.contentId))
    .innerJoin(sessionTemplates, eq(sessionTemplates.id, contents.sessionTemplateId))
    .where(
      and(
        eq(sessionTemplates.code, params.sessionCode),
        eq(contents.type, params.type),
        eq(contentVersions.locale, params.locale),
        eq(contentVersions.status, "PUBLISHED"),
      ),
    )
    .limit(1);

  if (!row) return null;
  const { blocks, dropped } = parseBody(row.body);
  if (dropped > 0) logDroppedBlocks({ key: `${params.sessionCode}/${params.type}`, dropped });
  return {
    contentId: row.contentId,
    title: row.title,
    body: blocks,
    coverImageUrl: row.coverImageUrl,
    coverImagePosition: row.coverImagePosition,
    sessionName: row.sessionName,
    updatedAt: row.updatedAt ?? new Date(),
  };
}

/** Every public page that currently exists, for the study index. */
export async function listPublishedPages(
  locale: PublicLocale,
): Promise<{ path: string; title: string }[]> {
  const rows = await getDb()
    .select({
      type: contents.type,
      key: contents.key,
      title: contentVersions.title,
      sessionCode: sessionTemplates.code,
      position: sessionTemplates.position,
    })
    .from(contentVersions)
    .innerJoin(contents, eq(contents.id, contentVersions.contentId))
    .leftJoin(sessionTemplates, eq(sessionTemplates.id, contents.sessionTemplateId))
    .where(and(eq(contentVersions.locale, locale), eq(contentVersions.status, "PUBLISHED")))
    .orderBy(asc(sessionTemplates.position), asc(contents.key));

  return rows
    .filter((r) => isPublicContentType(r.type))
    .map((r) => ({
      path: isSessionContentType(r.type)
        ? `${PUBLIC_BASE_PATH}/estudio/sesiones/${r.sessionCode}/${r.type === "SESSION_PREPARATION" ? "preparacion" : "integracion"}`
        : `${PUBLIC_BASE_PATH}/estudio/${r.key}`,
      title: r.title,
    }));
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export async function createContent(params: {
  studyId: string;
  actorId: string;
  type: ContentType;
  key: string;
  sessionTemplateId?: string | null;
  title: string;
  locale: PublicLocale;
}): Promise<string> {
  const { studyId, actorId, type, locale } = params;
  const key = params.key.trim().toLowerCase();

  if (isSessionContentType(type) && !params.sessionTemplateId) {
    throw new ConflictError("noSession");
  }

  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: contents.id })
      .from(contents)
      .where(and(eq(contents.studyId, studyId), eq(contents.key, key)))
      .limit(1);
    if (existing) throw new ConflictError("duplicateKey");

    const [content] = await tx
      .insert(contents)
      .values({
        studyId,
        type,
        key,
        sessionTemplateId: isSessionContentType(type) ? params.sessionTemplateId! : null,
      })
      .returning({ id: contents.id });

    const [version] = await tx
      .insert(contentVersions)
      .values({
        contentId: content.id,
        locale,
        versionNumber: 1,
        title: params.title.trim(),
        body: [],
        status: "DRAFT",
        createdBy: actorId,
      })
      .returning({ id: contentVersions.id });

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "content.created",
      entityType: "content",
      entityId: content.id,
      after: { type, key, locale, firstVersionId: version.id },
    });

    return content.id;
  });
}

/**
 * Change which session a piece of session-content (preparation or
 * integration) belongs to — the property the founder asked for so an
 * existing content item can be assigned to, or moved between, the S0–S6
 * slots after it was created rather than only at creation time (2026-09-19).
 * Only session-typed content has this relation; anything else is a
 * programming error, not a user-facing one, so it throws rather than
 * silently no-opping.
 */
export async function relinkContentSession(params: {
  studyId: string;
  contentId: string;
  actorId: string;
  sessionTemplateId: string;
}): Promise<void> {
  const { studyId, contentId, actorId, sessionTemplateId } = params;

  await getDb().transaction(async (tx) => {
    const [content] = await tx
      .select({ id: contents.id, type: contents.type, key: contents.key, sessionTemplateId: contents.sessionTemplateId })
      .from(contents)
      .where(and(eq(contents.id, contentId), eq(contents.studyId, studyId)))
      .limit(1);
    if (!content) throw new NotFoundError("content", contentId);
    if (!isSessionContentType(content.type)) throw new ConflictError("noSession");

    const [template] = await tx
      .select({ id: sessionTemplates.id, code: sessionTemplates.code })
      .from(sessionTemplates)
      .where(and(eq(sessionTemplates.id, sessionTemplateId), eq(sessionTemplates.studyId, studyId)))
      .limit(1);
    if (!template) throw new NotFoundError("session template", sessionTemplateId);

    await tx.update(contents).set({ sessionTemplateId }).where(eq(contents.id, contentId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "content.session_relinked",
      entityType: "content",
      entityId: contentId,
      before: { sessionTemplateId: content.sessionTemplateId },
      after: { sessionTemplateId, sessionCode: template.code, key: content.key },
    });
  });
}

/**
 * Rename a content item's key (its public URL slug for non-session types;
 * an internal-only identifier for session-linked types, whose public URL is
 * instead determined by the linked session template's own `code` — see
 * `publicPathFor` in `src/domain/content.ts`). Renaming does not create a
 * redirect from the old slug: there is no such infrastructure today, so an
 * already-shared link using the old key starts 404ing immediately. The
 * calling UI is expected to warn about that before submitting.
 */
export async function renameContentKey(params: {
  studyId: string;
  contentId: string;
  actorId: string;
  key: string;
}): Promise<void> {
  const { studyId, contentId, actorId } = params;
  const key = params.key.trim().toLowerCase();

  await getDb().transaction(async (tx) => {
    const [content] = await tx
      .select({ id: contents.id, key: contents.key })
      .from(contents)
      .where(and(eq(contents.id, contentId), eq(contents.studyId, studyId)))
      .limit(1);
    if (!content) throw new NotFoundError("content", contentId);
    if (content.key === key) return;

    const [existing] = await tx
      .select({ id: contents.id })
      .from(contents)
      .where(and(eq(contents.studyId, studyId), eq(contents.key, key)))
      .limit(1);
    if (existing) throw new ConflictError("duplicateKey");

    await tx.update(contents).set({ key }).where(eq(contents.id, contentId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "content.key_renamed",
      entityType: "content",
      entityId: contentId,
      before: { key: content.key },
      after: { key },
    });
  });
}

/** Save a draft body. Refuses on a published or archived version. */
export async function saveVersion(params: {
  studyId: string;
  versionId: string;
  actorId: string;
  title: string;
  body: unknown;
  /** Optional banner image. The editor always resubmits this field, so
   * `null` (cleared) and a URL are the only two states this ever sees. */
  coverImageUrl: string | null;
  /** Vertical crop focus, 0-100. Meaningless without a cover image but kept
   * even when `coverImageUrl` is null — clearing the image and clearing the
   * position are two separate acts, and there is no reason to force one to
   * imply the other. */
  coverImagePosition: number;
}): Promise<void> {
  const { studyId, versionId, actorId } = params;

  const parsed = bodySchema.safeParse(params.body);
  if (!parsed.success) throw new ConflictError("invalidBody");

  await getDb().transaction(async (tx) => {
    const current = await loadVersion(tx, studyId, versionId);
    if (!isEditable(current.status)) throw new ConflictError("notEditable");

    await tx
      .update(contentVersions)
      .set({
        title: params.title.trim(),
        body: parsed.data,
        coverImageUrl: params.coverImageUrl,
        coverImagePosition: params.coverImagePosition,
      })
      .where(eq(contentVersions.id, versionId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "content_version.saved",
      entityType: "content_version",
      entityId: versionId,
      // The body itself is not snapshotted: it is long, and the version row is
      // the record. Block count is enough to see that something changed.
      before: { title: current.title, blocks: asBlockCount(current.body) },
      after: { title: params.title.trim(), blocks: parsed.data.length },
    });
  });
}

export async function setVersionStatus(params: {
  studyId: string;
  versionId: string;
  actorId: string;
  status: Extract<ContentStatus, "DRAFT" | "REVIEW">;
}): Promise<void> {
  const { studyId, versionId, actorId, status } = params;

  await getDb().transaction(async (tx) => {
    const current = await loadVersion(tx, studyId, versionId);
    if (!canTransitionContent(current.status, status)) {
      throw new InvalidTransitionError(current.status, status);
    }

    await tx.update(contentVersions).set({ status }).where(eq(contentVersions.id, versionId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "content_version.status_changed",
      entityType: "content_version",
      entityId: versionId,
      before: { status: current.status },
      after: { status },
    });
  });
}

/**
 * Publish a version.
 *
 * Archives whatever was live for this (content, locale) and marks this version
 * published, in one transaction. The previously published row is not edited in
 * any way other than its status and it keeps its `published_at`, so the record
 * of what was live and when stays intact.
 */
export async function publishVersion(params: {
  studyId: string;
  versionId: string;
  actorId: string;
}): Promise<void> {
  const { studyId, versionId, actorId } = params;

  await getDb().transaction(async (tx) => {
    const current = await loadVersion(tx, studyId, versionId);
    if (!canTransitionContent(current.status, "PUBLISHED")) {
      throw new InvalidTransitionError(current.status, "PUBLISHED");
    }

    const [live] = await tx
      .select({ id: contentVersions.id, versionNumber: contentVersions.versionNumber })
      .from(contentVersions)
      .where(
        and(
          eq(contentVersions.contentId, current.contentId),
          eq(contentVersions.locale, current.locale),
          eq(contentVersions.status, "PUBLISHED"),
        ),
      )
      .limit(1);

    if (live) {
      await tx
        .update(contentVersions)
        .set({ status: "ARCHIVED" })
        .where(eq(contentVersions.id, live.id));

      await recordAuditEvent(tx, {
        studyId,
        actor: { type: "STAFF", id: actorId },
        action: "content_version.archived",
        entityType: "content_version",
        entityId: live.id,
        before: { status: "PUBLISHED" },
        after: { status: "ARCHIVED", replacedBy: versionId },
      });
    }

    await tx
      .update(contentVersions)
      .set({ status: "PUBLISHED", publishedAt: new Date(), approvedBy: actorId })
      .where(eq(contentVersions.id, versionId));

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "content_version.published",
      entityType: "content_version",
      entityId: versionId,
      before: { status: current.status },
      after: {
        status: "PUBLISHED",
        versionNumber: current.versionNumber,
        replacedVersion: live?.versionNumber ?? null,
      },
    });
  });
}

/**
 * Start a new draft from the current published version, so editing live content
 * is always "make the next version" rather than "change what people can see".
 */
export async function createDraftFrom(params: {
  studyId: string;
  versionId: string;
  actorId: string;
}): Promise<string> {
  const { studyId, versionId, actorId } = params;

  return getDb().transaction(async (tx) => {
    const source = await loadVersion(tx, studyId, versionId);

    const [{ max }] = await tx
      .select({ max: sql<number>`coalesce(max(${contentVersions.versionNumber}), 0)` })
      .from(contentVersions)
      .where(
        and(
          eq(contentVersions.contentId, source.contentId),
          eq(contentVersions.locale, source.locale),
        ),
      );

    const [created] = await tx
      .insert(contentVersions)
      .values({
        contentId: source.contentId,
        locale: source.locale,
        versionNumber: Number(max) + 1,
        title: source.title,
        body: source.body,
        coverImageUrl: source.coverImageUrl,
        coverImagePosition: source.coverImagePosition,
        status: "DRAFT",
        createdBy: actorId,
      })
      .returning({ id: contentVersions.id });

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "content_version.drafted",
      entityType: "content_version",
      entityId: created.id,
      after: { versionNumber: Number(max) + 1, copiedFrom: versionId },
    });

    return created.id;
  });
}

/**
 * Start the first version of a content item in another language (D-135),
 * copied from the Spanish text so the translator edits rather than retypes.
 * Spanish stays the source: the copy is taken from its working version, else
 * its live one. Refused when the language already has any version, so it can
 * never overwrite a translation; changing a live translation goes through
 * `createDraftFrom` like any other page.
 */
export async function createTranslationDraft(params: {
  studyId: string;
  contentId: string;
  actorId: string;
  locale: Exclude<PublicLocale, "es">;
}): Promise<string> {
  const { studyId, contentId, actorId, locale } = params;

  return getDb().transaction(async (tx) => {
    const [content] = await tx
      .select({ id: contents.id })
      .from(contents)
      .where(and(eq(contents.id, contentId), eq(contents.studyId, studyId)))
      .limit(1);
    if (!content) throw new NotFoundError("content", contentId);

    const [existing] = await tx
      .select({ id: contentVersions.id })
      .from(contentVersions)
      .where(and(eq(contentVersions.contentId, contentId), eq(contentVersions.locale, locale)))
      .limit(1);
    if (existing) throw new ConflictError("notEditable");

    const spanish = await tx
      .select({
        id: contentVersions.id,
        status: contentVersions.status,
        title: contentVersions.title,
        body: contentVersions.body,
        coverImageUrl: contentVersions.coverImageUrl,
        coverImagePosition: contentVersions.coverImagePosition,
      })
      .from(contentVersions)
      .where(
        and(
          eq(contentVersions.contentId, contentId),
          eq(contentVersions.locale, "es"),
          inArray(contentVersions.status, ["PUBLISHED", "DRAFT", "REVIEW"]),
        ),
      )
      .orderBy(desc(contentVersions.versionNumber));
    const source =
      spanish.find((v) => v.status === "DRAFT" || v.status === "REVIEW") ??
      spanish.find((v) => v.status === "PUBLISHED");
    if (!source) throw new NotFoundError("content version", contentId);

    const [created] = await tx
      .insert(contentVersions)
      .values({
        contentId,
        locale,
        versionNumber: 1,
        title: source.title,
        body: source.body,
        coverImageUrl: source.coverImageUrl,
        coverImagePosition: source.coverImagePosition,
        status: "DRAFT",
        createdBy: actorId,
      })
      .returning({ id: contentVersions.id });

    await recordAuditEvent(tx, {
      studyId,
      actor: { type: "STAFF", id: actorId },
      action: "content_version.translation_started",
      entityType: "content_version",
      entityId: created.id,
      after: { locale, copiedFrom: source.id },
    });

    return created.id;
  });
}

// ---------------------------------------------------------------------------
// Version pinning
// ---------------------------------------------------------------------------

/**
 * Pin the currently published content for a session, at scheduling time (D-027).
 *
 * Called from the session service inside its transaction. Pins only what is
 * published right now; if nothing is published yet, nothing is pinned and the
 * session simply has no assignment, which is honest rather than inventing one.
 */
export async function pinSessionContent(
  tx: DbExecutor,
  params: { studyId: string; cohortSessionId: string; templateId: string | null; actorId: string },
): Promise<number> {
  if (!params.templateId) return 0;

  const live = await tx
    .select({ id: contentVersions.id, type: contents.type })
    .from(contentVersions)
    .innerJoin(contents, eq(contents.id, contentVersions.contentId))
    .where(
      and(
        eq(contents.sessionTemplateId, params.templateId),
        // The Spanish page is the record of what a cohort received; a
        // translation shares its URL and is not pinned separately (D-135).
        eq(contentVersions.locale, "es"),
        eq(contentVersions.status, "PUBLISHED"),
      ),
    );

  if (live.length === 0) return 0;

  await tx
    .insert(contentAssignments)
    .values(
      live.map((v) => ({
        studyId: params.studyId,
        cohortSessionId: params.cohortSessionId,
        contentVersionId: v.id,
        pinnedBy: params.actorId,
      })),
    )
    .onConflictDoNothing();

  await recordAuditEvent(tx, {
    studyId: params.studyId,
    actor: { type: "STAFF", id: params.actorId },
    action: "content_assignment.pinned",
    entityType: "cohort_session",
    entityId: params.cohortSessionId,
    after: { pinned: live.length, versionIds: live.map((v) => v.id) },
  });

  return live.length;
}

/** What a session was pinned to, for the session page. */
export async function listSessionContent(
  cohortSessionId: string,
): Promise<{ title: string; versionNumber: number; type: ContentType; key: string; pinnedAt: Date }[]> {
  const rows = await getDb()
    .select({
      title: contentVersions.title,
      versionNumber: contentVersions.versionNumber,
      type: contents.type,
      key: contents.key,
      pinnedAt: contentAssignments.pinnedAt,
    })
    .from(contentAssignments)
    .innerJoin(contentVersions, eq(contentVersions.id, contentAssignments.contentVersionId))
    .innerJoin(contents, eq(contents.id, contentVersions.contentId))
    .where(
      and(
        eq(contentAssignments.cohortSessionId, cohortSessionId),
        isNull(contentAssignments.supersededAt),
      ),
    )
    .orderBy(asc(contents.type));
  return rows;
}

/** Sessions in a study whose pinned content is no longer the published one. */
export async function countStaleAssignments(studyId: string): Promise<number> {
  const rows = await getDb()
    .select({ id: contentAssignments.id })
    .from(contentAssignments)
    .innerJoin(contentVersions, eq(contentVersions.id, contentAssignments.contentVersionId))
    .innerJoin(cohortSessions, eq(cohortSessions.id, contentAssignments.cohortSessionId))
    .where(
      and(
        eq(contentAssignments.studyId, studyId),
        isNull(contentAssignments.supersededAt),
        eq(cohortSessions.status, "SCHEDULED"),
        // Pinned to something that is no longer live.
        sql`${contentVersions.status} <> 'PUBLISHED'`,
      ),
    );
  return rows.length;
}

// ---------------------------------------------------------------------------

async function loadVersion(tx: DbExecutor, studyId: string, versionId: string) {
  const [row] = await tx
    .select({
      id: contentVersions.id,
      contentId: contentVersions.contentId,
      locale: contentVersions.locale,
      versionNumber: contentVersions.versionNumber,
      title: contentVersions.title,
      body: contentVersions.body,
      coverImageUrl: contentVersions.coverImageUrl,
      coverImagePosition: contentVersions.coverImagePosition,
      status: contentVersions.status,
    })
    .from(contentVersions)
    .innerJoin(contents, eq(contents.id, contentVersions.contentId))
    .where(and(eq(contentVersions.id, versionId), eq(contents.studyId, studyId)))
    .limit(1);
  if (!row) throw new NotFoundError("content version", versionId);
  return row;
}

function asBlockCount(body: unknown): number {
  return Array.isArray(body) ? body.length : 0;
}
