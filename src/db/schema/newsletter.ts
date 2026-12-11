import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * The Numadelic newsletter list (D-167, migration 0039). Double opt-in: PENDING
 * until confirmed from the email, deleted when the person unsubscribes or never
 * confirms. Only the address and the language; no study, no name.
 */
export const newsletterSubscribers = pgTable(
  "newsletter_subscribers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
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
