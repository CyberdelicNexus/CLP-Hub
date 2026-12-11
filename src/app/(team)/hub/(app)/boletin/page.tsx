import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { getStudyContext } from "@/auth/study-context";
import { NoAccess } from "@/components/team/no-access";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NEWSLETTER_PENDING_DAYS, NEWSLETTER_STATUSES, type NewsletterStatus } from "@/domain/newsletter";
import { TEAM_BASE_PATH } from "@/domain/navigation";
import { countNewsletterSubscribers, listNewsletterSubscribers } from "@/services/newsletter";
import { ExportButton, RemoveButton } from "./controls";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("newsletter") };
}

const TAB: Record<NewsletterStatus, string> = { CONFIRMED: "confirmados", PENDING: "pendientes" };

/**
 * The Numadelic newsletter list (D-167): who signed up at
 * numadelic.org/newsletter. Confirmed addresses are the list; pending ones
 * have not clicked their confirmation link yet and delete themselves after
 * NEWSLETTER_PENDING_DAYS. The newsletter itself is sent elsewhere, from the
 * CSV export, which carries each person's unsubscribe link.
 */
export default async function NewsletterPage({ searchParams }: { searchParams: Promise<{ lista?: string }> }) {
  const ctx = await getStudyContext();
  if (!ctx) return null;

  const t = await getTranslations();
  if (!ctx.permissions.has("newsletter.manage")) {
    return <NoAccess message={t("common.noAccess")} />;
  }

  const { lista } = await searchParams;
  const status: NewsletterStatus = lista === TAB.PENDING ? "PENDING" : "CONFIRMED";
  const [rows, counts] = await Promise.all([listNewsletterSubscribers(status), countNewsletterSubscribers()]);

  const formatter = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short", timeZone: ctx.study.timezone });
  const errors = {
    forbidden: t("newsletter.errors.forbidden"),
    notFound: t("newsletter.errors.notFound"),
    failed: t("newsletter.errors.failed"),
  };
  const sourceLabel = (source: string) =>
    t.has(`newsletter.source.${source}`) ? t(`newsletter.source.${source}`) : source;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("nav.newsletter")}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{t("newsletter.subtitle")}</p>
        </div>
        {counts.CONFIRMED > 0 ? (
          <ExportButton
            labels={{
              export: t("newsletter.export"),
              exporting: t("newsletter.exporting"),
              exported: t("newsletter.exported"),
              errors,
            }}
          />
        ) : null}
      </header>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {NEWSLETTER_STATUSES.slice()
              .reverse()
              .map((s) => (
                <Link
                  key={s}
                  href={`${TEAM_BASE_PATH}/boletin${s === "PENDING" ? `?lista=${TAB.PENDING}` : ""}`}
                  className="rounded-lg focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <StatusBadge tone={s === status ? "info" : "neutral"}>
                    {t(`newsletter.tabs.${s}`, { count: counts[s] })}
                  </StatusBadge>
                </Link>
              ))}
          </div>
          <CardTitle className="text-sm font-normal text-muted-foreground">
            {status === "CONFIRMED"
              ? t("newsletter.confirmedHelp")
              : t("newsletter.pendingHelp", { days: NEWSLETTER_PENDING_DAYS })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("newsletter.empty")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("newsletter.columns.email")}</TableHead>
                  <TableHead>{t("newsletter.columns.locale")}</TableHead>
                  <TableHead>{t("newsletter.columns.source")}</TableHead>
                  <TableHead>{t(status === "CONFIRMED" ? "newsletter.columns.confirmed" : "newsletter.columns.requested")}</TableHead>
                  <TableHead className="w-0" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.email}</TableCell>
                    <TableCell className="uppercase text-muted-foreground">{r.locale}</TableCell>
                    <TableCell className="text-muted-foreground">{sourceLabel(r.source)}</TableCell>
                    <TableCell data-numeric className="text-muted-foreground">
                      {formatter.format(r.confirmedAt ?? r.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <RemoveButton
                        id={r.id}
                        labels={{
                          remove: t("newsletter.remove"),
                          confirm: t("newsletter.removeConfirm"),
                          removed: t("newsletter.removed"),
                          errors,
                        }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
