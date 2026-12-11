import { index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import type { RichTextDoc } from "@/domain/rich-text";
import { users } from "./users";

/**
 * The Numadelic newsletter list (D-167, migration 0039). Double opt-in: PENDING
 * until confirmed from the email, deleted when the person unsubscribes or never
 * confirms. Name, surname, address and language (D-169); no study.
 */
export const newsletterSubscribers = pgTable(
  "newsletter_subscribers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Required by the form (D-169); nullable in SQL for the deploy order (migration 0041).
    firstName: text("first_name"),
    lastName: text("last_name"),
    email: text("email").notNull(),
    emailNormalized: text("email_normalized").notNull().unique(),
    locale: text("locale").notNull().default("es"),
    status: text("status").notNull().default("PENDING"),
    source: text("source").notNull().default("WEB"),
    token: text("token").notNull().unique(),
    consentVersion: text("consent_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (t) => [index("newsletter_subscribers_status_idx").on(t.status, t.createdAt)],
);

export type NewsletterSubscriber = typeof newsletterSubscribers.$inferSelect;

/**
 * One email to the confirmed list, written in the Hub (D-174, migration 0042).
 * `body` is the content editor's rich-text JSON, re-validated on every save.
 */
export const newsletterIssues = pgTable(
  "newsletter_issues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subject: text("subject").notNull().default(""),
    preview: text("preview").notNull().default(""),
    body: jsonb("body").$type<RichTextDoc>().notNull(),
    status: text("status").notNull().default("DRAFT"),
    createdBy: uuid("created_by").references(() => users.id),
    sentBy: uuid("sent_by").references(() => users.id),
    recipientCount: integer("recipient_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    sendStartedAt: timestamp("send_started_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [index("newsletter_issues_created_idx").on(t.createdAt)],
);

export type NewsletterIssue = typeof newsletterIssues.$inferSelect;

/** One recipient of one issue: the send's work list and its record (D-174). No address. */
export const newsletterDeliveries = pgTable(
  "newsletter_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => newsletterIssues.id, { onDelete: "cascade" }),
    subscriberId: uuid("subscriber_id").references(() => newsletterSubscribers.id, { onDelete: "set null" }),
    status: text("status").notNull().default("PENDING"),
    failure: text("failure"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [
    unique("newsletter_deliveries_issue_id_subscriber_id_key").on(t.issueId, t.subscriberId),
    index("newsletter_deliveries_work_idx").on(t.issueId, t.status),
  ],
);
