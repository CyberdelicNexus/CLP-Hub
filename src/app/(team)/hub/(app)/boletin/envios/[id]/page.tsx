import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getStudyContext } from "@/auth/study-context";
import { getEnv } from "@/config/env";
import { NoAccess } from "@/components/team/no-access";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { TEAM_BASE_PATH } from "@/domain/navigation";
import { countNewsletterSubscribers } from "@/services/newsletter";
import { getNewsletterIssue, newsletterSendProgress } from "@/services/newsletter-issues";
import { EmailPreview, IssueEditor, SendProgress } from "./issue-editor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("newsletter") };
}

/**
 * One newsletter issue (D-174): the editor while it is a draft, the progress
 * while it is going out, and a read-only preview once sent.
 */
export default async function NewsletterIssuePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getStudyContext();
  if (!ctx) return null;
  const t = await getTranslations();
  if (!ctx.permissions.has("newsletter.manage")) return <NoAccess message={t("common.noAccess")} />;

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const issue = await getNewsletterIssue(id);
  if (!issue) notFound();

  const { APP_URL } = getEnv();
  const appUrl = APP_URL ? APP_URL.replace(/\/$/, "") : null;

  if (issue.status === "DRAFT") {
    const counts = await countNewsletterSubscribers();
    return (
      <IssueEditor
        id={issue.id}
        initial={{ subject: issue.subject, preview: issue.preview, body: issue.body }}
        recipients={counts.CONFIRMED}
        appUrl={appUrl}
        staffEmail={ctx.session.email}
      />
    );
  }

  const progress = await newsletterSendProgress(issue.id);
  const formatter = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeStyle: "short", timeZone: ctx.study.timezone });

  return (
    <div className="space-y-6">
      <Link
        href={`${TEAM_BASE_PATH}/boletin`}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("newsletter.issues.back")}
      </Link>
      <header className="space-y-2">
        <StatusBadge tone={issue.status === "SENT" ? "success" : "info"}>{t(`newsletter.issues.status.${issue.status}`)}</StatusBadge>
        <h1 className="text-2xl font-semibold tracking-tight">{issue.subject}</h1>
      </header>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,36rem)]">
        <div className="space-y-4">
          {issue.status === "SENDING" ? (
            <SendProgress id={issue.id} initial={progress} />
          ) : (
            <Card>
              <CardContent className="space-y-2 pt-6 text-sm">
                <p>
                  {t("newsletter.issues.sentSummary", {
                    date: formatter.format(issue.sentAt ?? issue.updatedAt),
                    sent: progress.sent,
                    total: progress.total,
                  })}
                </p>
                {progress.failed > 0 ? (
                  <p className="text-destructive">{t("newsletter.issues.progressFailed", { count: progress.failed })}</p>
                ) : null}
                {progress.skipped > 0 ? (
                  <p className="text-muted-foreground">{t("newsletter.issues.progressSkipped", { count: progress.skipped })}</p>
                ) : null}
                <p className="text-xs text-muted-foreground">{t("newsletter.issues.readOnly")}</p>
              </CardContent>
            </Card>
          )}
        </div>
        <section className="space-y-2" aria-label={t("newsletter.issues.previewTitle")}>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {t("newsletter.issues.previewSample", { name: t("newsletter.issues.sampleName") })}
          </p>
          <EmailPreview
            subject={issue.subject}
            preview={issue.preview}
            body={issue.body}
            sampleName={t("newsletter.issues.sampleName")}
            appUrl={appUrl}
          />
        </section>
      </div>
    </div>
  );
}
