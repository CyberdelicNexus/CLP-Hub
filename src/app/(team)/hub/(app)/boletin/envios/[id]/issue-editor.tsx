"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Send, Trash2, FlaskConical } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TEAM_BASE_PATH } from "@/domain/navigation";
import {
  NEWSLETTER_NAME_PLACEHOLDER,
  NEWSLETTER_PREVIEW_MAX,
  NEWSLETTER_SUBJECT_MAX,
  issueProblems,
  personalizeDoc,
  type NewsletterIssueInput,
  type NewsletterSendProgress,
} from "@/domain/newsletter-issue";
import type { RichTextDoc } from "@/domain/rich-text";
import { newsletterIssueHtml } from "@/emails/html";
import { RichTextField } from "../../../contenido/rich-text-field";
import {
  continueSendAction,
  deleteIssueAction,
  saveIssueAction,
  sendTestAction,
  startSendAction,
  type IssueActionError,
} from "../../issue-actions";

const BACK = `${TEAM_BASE_PATH}/boletin`;
const AUTOSAVE_MS = 1200;

/** The email exactly as `newsletterIssueHtml` draws it, in a sandboxed frame. */
export function EmailPreview({
  subject,
  preview,
  body,
  sampleName,
  appUrl,
}: {
  subject: string;
  preview: string;
  body: RichTextDoc;
  sampleName: string;
  appUrl: string | null;
}) {
  const html = useMemo(
    () =>
      newsletterIssueHtml({
        subject: subject || "—",
        preview,
        doc: personalizeDoc(body, sampleName),
        locale: "es",
        unsubscribeUrl: appUrl ? `${appUrl}/newsletter/baja` : "#",
        baseUrl: appUrl,
        logoSrc: "",
      }),
    [subject, preview, body, sampleName, appUrl],
  );
  return (
    <iframe
      title="preview"
      srcDoc={html.replace("<body style=\"margin:0;padding:0;\">", '<body style="margin:0;padding:0;background:#05060c;">')}
      sandbox=""
      className="h-[min(78vh,56rem)] w-full rounded-xl border border-border bg-black"
    />
  );
}

function useErrorText() {
  const t = useTranslations("newsletter.issues.errors");
  return useCallback((code: IssueActionError) => t(code), [t]);
}

type SaveState = "saved" | "dirty" | "saving" | "failed";

/** A draft: subject, preview line, rich body, live preview; test and send. */
export function IssueEditor({
  id,
  initial,
  recipients,
  appUrl,
  staffEmail,
}: {
  id: string;
  initial: NewsletterIssueInput;
  recipients: number;
  appUrl: string | null;
  staffEmail: string;
}) {
  const t = useTranslations("newsletter.issues");
  const rt = useTranslations("content.richText");
  const errorText = useErrorText();
  const router = useRouter();

  const [subject, setSubject] = useState(initial.subject);
  const [preview, setPreview] = useState(initial.preview);
  const [body, setBody] = useState<RichTextDoc>(initial.body);
  const [save, setSave] = useState<SaveState>("saved");
  const [confirming, setConfirming] = useState(false);
  const [armedDelete, setArmedDelete] = useState(false);
  const [busy, startBusy] = useTransition();
  const [testing, startTesting] = useTransition();

  const current = useCallback((): NewsletterIssueInput => ({ subject, preview, body }), [subject, preview, body]);
  const first = useRef(true);
  const seq = useRef(0);

  // Autosave a moment after the last change.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSave("dirty");
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      setSave("saving");
      const result = await saveIssueAction(id, { subject, preview, body });
      if (mine !== seq.current) return;
      setSave(result.ok ? "saved" : "failed");
      if (!result.ok && result.error !== "invalid") toast.error(errorText(result.error));
    }, AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [id, subject, preview, body, errorText]);

  // Leaving with unsaved changes: the browser asks first.
  useEffect(() => {
    if (save === "saved") return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [save]);

  const problems = issueProblems({ subject, body });
  const canSend = problems.length === 0 && recipients > 0;

  const sendTest = () =>
    startTesting(async () => {
      seq.current++;
      const result = await sendTestAction(id, current());
      if (result.ok) {
        setSave("saved");
        toast.success(t("testSent", { email: result.value }));
      } else toast.error(errorText(result.error));
    });

  const startSend = () =>
    startBusy(async () => {
      seq.current++;
      const result = await startSendAction(id, current());
      if (!result.ok) {
        toast.error(errorText(result.error));
        return;
      }
      setSave("saved");
      setConfirming(false);
      router.refresh();
    });

  const remove = () => {
    if (!armedDelete) {
      setArmedDelete(true);
      setTimeout(() => setArmedDelete(false), 4000);
      return;
    }
    startBusy(async () => {
      seq.current++;
      setSave("saved");
      const result = await deleteIssueAction(id);
      if (result && !result.ok) toast.error(errorText(result.error));
      else toast.success(t("deleted"));
    });
  };

  const saveLabel =
    save === "saving" ? t("saving") : save === "dirty" ? t("unsaved") : save === "failed" ? t("saveFailed") : t("saved");

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link href={BACK} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`text-xs ${save === "failed" ? "text-destructive" : "text-muted-foreground"}`}
            role="status"
            aria-live="polite"
          >
            {saveLabel}
          </span>
          <Button size="sm" variant={armedDelete ? "destructive" : "ghost"} className="gap-1.5" onClick={remove} disabled={busy}>
            <Trash2 className="size-3.5" aria-hidden />
            {armedDelete ? t("deleteConfirm") : t("delete")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={sendTest}
            disabled={testing || problems.length > 0}
            title={staffEmail}
          >
            {testing ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <FlaskConical className="size-3.5" aria-hidden />}
            {testing ? t("sendingTest") : t("sendTest")}
          </Button>
          <Button size="sm" className="gap-1.5" onClick={() => setConfirming(true)} disabled={!canSend || busy}>
            <Send className="size-3.5" aria-hidden />
            {t("send", { count: recipients })}
          </Button>
        </div>
      </header>

      {recipients === 0 ? (
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">{t("noRecipients")}</p>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,36rem)]">
        <Card>
          <CardContent className="space-y-5 pt-6">
            <div className="space-y-1.5">
              <Label htmlFor="issue-subject">{t("subject")}</Label>
              <Input
                id="issue-subject"
                value={subject}
                maxLength={NEWSLETTER_SUBJECT_MAX}
                placeholder={t("subjectPlaceholder")}
                onChange={(e) => setSubject(e.target.value)}
                className="text-base"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="issue-preview">{t("preview")}</Label>
              <Input
                id="issue-preview"
                value={preview}
                maxLength={NEWSLETTER_PREVIEW_MAX}
                onChange={(e) => setPreview(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">{t("previewHelp")}</p>
            </div>
            <div className="space-y-1.5">
              <Label>{t("body")}</Label>
              <div className="rounded-xl border border-input bg-card px-4 py-3 shadow-xs transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
                <RichTextField
                  value={initial.body}
                  onChange={setBody}
                  placeholder={t("body")}
                  className="min-h-[22rem] text-[15px]"
                  labels={{
                    paragraph: rt("paragraph"),
                    heading: rt("heading"),
                    bold: rt("bold"),
                    italic: rt("italic"),
                    underline: rt("underline"),
                    code: rt("code"),
                    link: rt("link"),
                    removeLink: rt("removeLink"),
                    bulletList: rt("bulletList"),
                    orderedList: rt("orderedList"),
                    linkUrl: rt("linkUrl"),
                    linkApply: rt("linkApply"),
                    linkCancel: rt("linkCancel"),
                    color: rt("color"),
                    removeColor: rt("removeColor"),
                  }}
                />
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t("bodyHelp", { placeholder: NEWSLETTER_NAME_PLACEHOLDER })}
              </p>
            </div>
          </CardContent>
        </Card>

        <section className="space-y-2 xl:sticky xl:top-4" aria-label={t("previewTitle")}>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {t("previewSample", { name: t("sampleName") })}
          </p>
          <EmailPreview subject={subject} preview={preview} body={body} sampleName={t("sampleName")} appUrl={appUrl} />
        </section>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("sendConfirmTitle")}</DialogTitle>
            <DialogDescription>{t("sendConfirmBody", { subject: subject.trim(), count: recipients })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={busy}>
              {t("cancel")}
            </Button>
            <Button onClick={startSend} disabled={busy} className="gap-1.5">
              {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Send className="size-3.5" aria-hidden />}
              {busy ? t("starting") : t("sendConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * A send in progress: keeps asking the server to send the next recipients
 * until none are left, showing the count. Closing the page pauses it;
 * opening it again carries on.
 */
export function SendProgress({ id, initial }: { id: string; initial: NewsletterSendProgress }) {
  const t = useTranslations("newsletter.issues");
  const errorText = useErrorText();
  const router = useRouter();
  const [progress, setProgress] = useState(initial);
  const [paused, setPaused] = useState(false);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (initial.status !== "SENDING") return;
    let cancelled = false;
    (async () => {
      while (!cancelled) {
        const result = await continueSendAction(id);
        if (cancelled) return;
        if (!result.ok) {
          toast.error(errorText(result.error));
          setPaused(true);
          return;
        }
        setProgress(result.value);
        if (result.value.status === "SENT") {
          router.refresh();
          return;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, initial.status, run, router, errorText]);

  const done = progress.sent + progress.failed + progress.skipped;
  const pct = progress.total > 0 ? Math.round((done / progress.total) * 100) : 0;

  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 font-medium">
            {paused ? null : <Loader2 className="size-4 animate-spin text-primary" aria-hidden />}
            {paused ? t("paused") : t("progressTitle")}
          </p>
          <p className="text-sm text-muted-foreground" data-numeric>
            {t("progress", { sent: progress.sent, total: progress.total })}
          </p>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <div className="h-full rounded-full bg-[image:var(--gradient-brand)] transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
        {progress.failed > 0 ? <p className="text-sm text-destructive">{t("progressFailed", { count: progress.failed })}</p> : null}
        {progress.skipped > 0 ? (
          <p className="text-sm text-muted-foreground">{t("progressSkipped", { count: progress.skipped })}</p>
        ) : null}
        <p className="text-xs text-muted-foreground">{t("keepOpen")}</p>
        {paused ? (
          <Button
            size="sm"
            onClick={() => {
              setPaused(false);
              setRun((n) => n + 1);
            }}
          >
            {t("resume")}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
