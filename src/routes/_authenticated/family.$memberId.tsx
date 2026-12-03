import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileHeart,
  FileText,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { supabase } from "@/integrations/supabase/client";
import { memberInitials, memberStyle } from "@/lib/member-style";
import { familyMemberQuery, memberPrescriptionsQuery } from "@/lib/queries";
import type { Prescription } from "@/lib/types";
import { useActionError } from "@/lib/use-action-error";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/family/$memberId")({
  head: () => ({
    meta: [
      { title: "Family member — CareBox" },
      {
        name: "description",
        content: "Prescription history for this family member in CareBox.",
      },
      { property: "og:title", content: "Family member — CareBox" },
      {
        property: "og:description",
        content: "Prescription history for this family member in CareBox.",
      },
    ],
  }),
  component: MemberDetail,
});

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatMonthYear(value: string) {
  return new Date(value).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

function formatDoctorName(name: string | null) {
  const clean = name?.trim();
  if (!clean) return "No doctor recorded";
  if (/^(dr\.?\s|د\.?\s|د\/)/i.test(clean)) return clean;
  return `Dr. ${clean}`;
}

function MemberDetail() {
  const { memberId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const reportError = useActionError();
  const member = useQuery(familyMemberQuery(memberId));
  const prescriptions = useQuery(memberPrescriptionsQuery(memberId));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>("all");

  async function handleDelete() {
    const { error } = await supabase.from("family_members").delete().eq("id", memberId);
    if (error) {
      reportError(error, {
        fallback: "We couldn't delete this family member. Please try again.",
        retry: handleDelete,
      });
      return;
    }
    await queryClient.invalidateQueries();
    toast.success("Family member deleted");
    navigate({ to: "/dashboard", replace: true });
  }

  const list = prescriptions.data ?? [];
  const style = memberStyle(memberId);

  const uniqueDoctors = new Set(
    list.map((p) => p.doctor_name?.trim()).filter((v): v is string => Boolean(v)),
  ).size;
  const lastVisitDate = list[0]?.prescription_date;

  const specialties = Array.from(
    new Set(list.map((p) => p.specialty?.trim()).filter((v): v is string => Boolean(v))),
  );

  const filteredList =
    selectedSpecialty === "all"
      ? list
      : list.filter((p) => p.specialty?.trim() === selectedSpecialty);

  const groupedByMonth = new Map<string, (Prescription & { attachment_count: number })[]>();
  for (const item of filteredList) {
    const key = formatMonthYear(item.prescription_date);
    const group = groupedByMonth.get(key) ?? [];
    group.push(item);
    groupedByMonth.set(key, group);
  }

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-6 sm:space-y-8">
        {/* Top breadcrumb / action header */}
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/dashboard"
            className="inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" /> Back to family
          </Link>

          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  asChild
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 rounded-full border-border/80 bg-card shadow-[var(--shadow-card)]"
                >
                  <Link
                    to="/family/$memberId/edit"
                    params={{ memberId }}
                    aria-label="Edit family member"
                  >
                    <Pencil className="h-4 w-4" />
                  </Link>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Edit member</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 cursor-pointer rounded-full border-border/80 bg-card text-destructive shadow-[var(--shadow-card)] hover:bg-destructive/10 hover:text-destructive"
                  aria-label="Delete family member"
                  onClick={() => setConfirmOpen(true)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Delete member</TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Compact Member Banner */}
        {member.isLoading ? (
          <div className="surface-card p-5 sm:p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <Skeleton className="h-14 w-14 rounded-full" />
                <div className="space-y-2">
                  <Skeleton className="h-6 w-40" />
                  <Skeleton className="h-4 w-28" />
                </div>
              </div>
              <Skeleton className="h-11 w-40 rounded-full" />
            </div>
          </div>
        ) : (
          member.data && (
            <section
              className={cn(
                "rounded-[20px] border p-5 shadow-[var(--shadow-card)] sm:p-6",
                style.card,
              )}
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-center gap-3.5 sm:gap-4">
                  <span
                    className={cn(
                      "grid h-14 w-14 shrink-0 place-items-center rounded-full text-lg font-semibold ring-2 ring-card/85 sm:h-16 sm:w-16",
                      style.avatar,
                    )}
                  >
                    {memberInitials(member.data.name) || <Users className="h-6 w-6" />}
                  </span>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-page-title text-foreground capitalize">
                        {member.data.name}
                      </h1>
                      <span
                        dir="auto"
                        className="bilingual-badge border border-border/60 bg-card/85 text-foreground/85"
                      >
                        {member.data.relationship ?? "Family"}
                      </span>
                    </div>
                    {member.data.date_of_birth && (
                      <p className="text-xs font-medium text-muted-foreground tabular-nums">
                        Born {formatDate(member.data.date_of_birth)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between lg:justify-end">
                  <div className="grid grid-cols-3 divide-x divide-border/70 rounded-2xl border border-border/70 bg-card/85 px-1 py-2 text-center">
                    <div className="px-3 sm:px-4">
                      <p className="font-sans text-base font-semibold text-foreground tabular-nums sm:text-lg">
                        {list.length}
                      </p>
                      <p className="text-[11px] font-medium text-muted-foreground">Prescriptions</p>
                    </div>
                    <div className="px-3 sm:px-4">
                      <p className="font-sans text-base font-semibold text-foreground tabular-nums sm:text-lg">
                        {uniqueDoctors}
                      </p>
                      <p className="text-[11px] font-medium text-muted-foreground">Doctors</p>
                    </div>
                    <div className="px-3 sm:px-4">
                      <p className="font-sans text-base font-semibold text-foreground tabular-nums sm:text-lg">
                        {lastVisitDate
                          ? new Date(lastVisitDate).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                            })
                          : "—"}
                      </p>
                      <p className="text-[11px] font-medium text-muted-foreground">Last visit</p>
                    </div>
                  </div>

                  <Button asChild className="h-11 shrink-0 rounded-full px-5 font-semibold">
                    <Link to="/prescriptions/new" search={{ memberId }}>
                      <Plus className="mr-1.5 h-4 w-4" /> Add prescription
                    </Link>
                  </Button>
                </div>
              </div>

              {member.data.notes && (
                <div
                  dir="auto"
                  className="mt-4 rounded-xl border border-border/60 bg-card/75 px-4 py-2.5 text-sm leading-relaxed text-foreground/85"
                >
                  {member.data.notes}
                </div>
              )}
            </section>
          )
        )}

        {/* Specialty Filter Tabs */}
        {!prescriptions.isLoading && specialties.length > 1 && (
          <div
            role="group"
            aria-label="Filter prescriptions by specialty"
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            <button
              type="button"
              onClick={() => setSelectedSpecialty("all")}
              className={cn(
                "cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors",
                selectedSpecialty === "all"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border/80 bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              All records ({list.length})
            </button>
            {specialties.map((spec) => {
              const active = selectedSpecialty === spec;
              return (
                <button
                  key={spec}
                  type="button"
                  dir="auto"
                  onClick={() => setSelectedSpecialty(spec)}
                  className={cn(
                    "cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "border border-border/80 bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {spec}
                </button>
              );
            })}
          </div>
        )}

        {/* Single-Column Chronological Timeline */}
        <section className="max-w-3xl space-y-6">
          {prescriptions.isLoading ? (
            <div className="space-y-3.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="surface-card p-5">
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-5 w-36" />
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </div>
                  <Skeleton className="mt-3 h-4 w-48" />
                  <Skeleton className="mt-2 h-4 w-full" />
                </div>
              ))}
            </div>
          ) : list.length === 0 ? (
            <EmptyState
              icon={FileHeart}
              title="No prescriptions yet"
              description={`Save ${member.data?.name ?? "their"} first prescription — snap a photo or attach a PDF.`}
              action={
                <Button asChild className="h-11 rounded-full px-5">
                  <Link to="/prescriptions/new" search={{ memberId }}>
                    <Plus className="mr-1.5 h-4 w-4" /> Add prescription
                  </Link>
                </Button>
              }
            />
          ) : (
            <div className="relative space-y-8 pl-6 sm:pl-8">
              <div
                aria-hidden="true"
                className="absolute top-2 bottom-4 left-[7px] w-[1.5px] bg-border/85 sm:left-[11px]"
              />

              {Array.from(groupedByMonth.entries()).map(([monthLabel, items]) => (
                <div key={monthLabel} className="space-y-3.5">
                  <div className="relative flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="absolute -left-6 grid h-4 w-4 place-items-center rounded-full border border-primary/25 bg-secondary ring-4 ring-background sm:-left-8"
                    >
                      <span className="h-2 w-2 rounded-full bg-primary" />
                    </span>
                    <h2 className="text-section-title text-foreground">{monthLabel}</h2>
                    <span className="rounded-full border border-border/70 bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground tabular-nums">
                      {items.length} {items.length === 1 ? "visit" : "visits"}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {items.map((p) => (
                      <Link
                        key={p.id}
                        to="/prescriptions/$prescriptionId"
                        params={{ prescriptionId: p.id }}
                        className="card-interactive group animate-fade-in relative flex flex-col gap-3 rounded-[20px] p-4 sm:p-5"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute top-6 -left-[22px] h-2 w-2 rounded-full border border-border bg-card sm:-left-[26px]"
                        />

                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground tabular-nums">
                                <Calendar className="h-3.5 w-3.5 text-primary" />
                                {formatDate(p.prescription_date)}
                              </span>
                              {p.specialty && (
                                <span
                                  dir="auto"
                                  className="bilingual-badge border border-border/60 bg-secondary text-primary"
                                >
                                  {p.specialty}
                                </span>
                              )}
                            </div>

                            <p
                              dir="auto"
                              className="font-sans text-base font-semibold tracking-tight text-foreground sm:text-[17px]"
                            >
                              {formatDoctorName(p.doctor_name)}
                            </p>
                          </div>

                          <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground/70 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary" />
                        </div>

                        {(p.notes || p.doctor_instructions || p.symptoms) && (
                          <p
                            dir="auto"
                            className="line-clamp-2 rounded-xl border border-border/60 bg-surface px-3 py-2 text-xs leading-relaxed text-muted-foreground"
                          >
                            {p.notes || p.doctor_instructions || p.symptoms}
                          </p>
                        )}

                        <div className="flex items-center justify-between border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            {p.attachment_count > 0 ? (
                              <>
                                <Paperclip className="h-3.5 w-3.5 text-primary" />
                                <span className="tabular-nums">
                                  {p.attachment_count}{" "}
                                  {p.attachment_count === 1 ? "attachment" : "attachments"}
                                </span>
                              </>
                            ) : (
                              <>
                                <FileText className="h-3.5 w-3.5" />
                                <span>No attachments</span>
                              </>
                            )}
                          </span>
                          <span className="font-semibold text-primary">View record</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title="Delete this family member?"
          description="This also deletes all of their prescriptions and attached files. This can't be undone."
          onConfirm={handleDelete}
        />
      </div>
    </TooltipProvider>
  );
}
