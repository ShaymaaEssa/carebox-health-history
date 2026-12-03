import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, HeartPulse } from "lucide-react";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy — CareBox" },
      {
        name: "description",
        content: "Learn what CareBox stores, how it is used, and how to request deletion of your records.",
      },
      { property: "og:title", content: "Privacy — CareBox" },
      {
        property: "og:description",
        content: "Learn what CareBox stores, how it is used, and how to request deletion of your records.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/70 bg-background/85">
        <div className="mx-auto flex min-h-16 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-primary transition-colors hover:bg-secondary">
            <ArrowLeft className="h-4 w-4" />
            Back to CareBox
          </Link>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-secondary text-primary">
            <HeartPulse className="h-5 w-5" />
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-5 py-9 sm:px-8 sm:py-12">
        <header className="border-b border-border/70 pb-6">
          <p className="text-xs font-bold tracking-wider text-primary uppercase">CareBox</p>
          <h1 className="font-display mt-2 text-page-title text-foreground">Privacy</h1>
          <p className="text-meta mt-2">Last updated: December 2, 2026</p>
        </header>

        <article className="space-y-8 py-7 text-sm leading-7 text-muted-foreground">
          <section>
            <h2 className="text-section-title text-foreground">What CareBox is</h2>
            <p className="mt-2">
              CareBox is a personal tool for keeping prescription records for you and your family.
              It is not a medical service and does not give medical advice.
            </p>
          </section>

          <section>
            <h2 className="text-section-title text-foreground">What we store</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-primary">
              <li>Your account email and the name you provide when signing up or through Google sign-in.</li>
              <li>The family member profiles you create.</li>
              <li>The prescription details you enter.</li>
              <li>The images and PDFs you upload.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-section-title text-foreground">Where it is stored</h2>
            <p className="mt-2">
              Your account details, family profiles, prescription details, images, and PDFs are stored
              with Supabase in its database and file storage. The website is hosted by Vercel. If you
              choose Google sign-in, CareBox receives your name and email address from Google.
            </p>
          </section>

          <section>
            <h2 className="text-section-title text-foreground">Who can see your data</h2>
            <p className="mt-2">
              Within the app, only you can see your records. Other users cannot. The person who runs
              CareBox can technically access the database and file storage for maintenance, security,
              and abuse prevention. They will not open or read your prescriptions or uploaded files
              except when needed to fix a problem you report, to process a deletion request, to
              investigate suspected abuse or a security issue, or where the law requires it. Routine
              maintenance, such as checking storage usage or keeping the service online, does not
              involve reading your content. Our service providers (Supabase for the database and file
              storage, and Vercel for hosting) process data to run the service under their own terms.
            </p>
          </section>

          <section>
            <h2 className="text-section-title text-foreground">Sharing and service providers</h2>
            <p className="mt-2">
              We do not sell your data or share it with advertisers. It is processed by the service
              providers named here: Supabase for account and record storage, Vercel for website
              hosting, Google for optional sign-in and website fonts, and Lovable for visitor
              analytics. When your browser requests Google Fonts, Google receives that font request;
              your prescription records are not sent as part of loading fonts.
            </p>
          </section>

          <section>
            <h2 className="text-section-title text-foreground">Visitor analytics</h2>
            <p className="mt-2">
              On the published site, clicks on buttons and links are recorded for visitors whose
              browsers do not send a Global Privacy Control signal. CareBox sends error reports,
              which are included as errors; other app events are recorded only if CareBox sends them.
              Page visits, referring sources, country, browser, operating system, device type, time on
              page, page speed, and errors are recorded for every visitor.
            </p>
            <p className="mt-2">
              Lovable analytics uses no cookies, stores nothing on your device, does not keep your IP
              address, and does not identify you. Detailed data is kept for 90 days and daily summaries
              for a year. Lovable collects this data for us. Read{" "}
              <a
                href="https://lovable.dev/privacy"
                className="font-semibold text-primary underline-offset-4 hover:underline"
                target="_blank"
                rel="noreferrer"
              >
                Lovable’s privacy policy
              </a>
              .
            </p>
          </section>

          <section>
            <h2 className="text-section-title text-foreground">Please use sample data</h2>
            <p className="mt-2">
              CareBox is a small independent project. If you try it, please use sample data rather
              than information you would not be comfortable storing here.
            </p>
          </section>

          <section>
            <h2 className="text-section-title text-foreground">Keeping you signed in</h2>
            <p className="mt-2">CareBox uses your browser’s storage to keep you signed in.</p>
          </section>

          <section>
            <h2 className="text-section-title text-foreground">Deleting your data</h2>
            <p className="mt-2">
              Email{" "}
              <a
                href="mailto:careboxsupport@gmail.com"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                careboxsupport@gmail.com
              </a>{" "}
              and we will delete your account and everything stored in it.
            </p>
          </section>

          <section>
            <h2 className="text-section-title text-foreground">Changes</h2>
            <p className="mt-2">If this page changes, the date above will change.</p>
          </section>

          <section>
            <h2 className="text-section-title text-foreground">Contact</h2>
            <p className="mt-2">
              <a
                href="mailto:careboxsupport@gmail.com"
                className="text-primary underline-offset-4 hover:underline"
              >
                careboxsupport@gmail.com
              </a>
            </p>
          </section>
        </article>

        <footer className="border-t border-border/70 pt-5">
          <Link to="/" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-primary transition-colors hover:bg-secondary">
            <ArrowLeft className="h-4 w-4" />
            Back to CareBox
          </Link>
        </footer>
      </main>
    </div>
  );
}