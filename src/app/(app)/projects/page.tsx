import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, PageHeader, ProgressBar, ProjectStatusBadge, Badge, buttonPrimary } from "@/components/ui";
import { requireUser } from "@/lib/auth/current-user";
import { ACCESS_SUMMARY, can, canViewProject, canViewTask } from "@/lib/auth/permissions";
import { getStore } from "@/lib/data";
import { formatDisplayDate, today } from "@/lib/domain/dates";
import { projectProgress } from "@/lib/domain/task-state";
import type { Project, Task, User } from "@/lib/domain/types";

export const metadata: Metadata = { title: "All Projects" };

/**
 * All Projects (Feature C, basic). Admins see every project; Staff see projects
 * where they have tasks, with progress counted over their own tasks only.
 */
export default async function ProjectsPage() {
  const user = await requireUser();
  const store = getStore();
  // Active work first; finished projects (history) at the end.
  const done = (p: { status: string }) => (p.status === "Completed" || p.status === "Cancelled" ? 1 : 0);
  const projects = (await store.listProjects())
    .filter((p) => canViewProject(user, p))
    .sort((a, b) => done(a) - done(b));
  // Tasks only feed the progress bars, which stream in once they arrive, so
  // the project cards show straight away instead of waiting for every task.
  const tasks = store.getTasksByIds(projects.flatMap((p) => p.taskIds));
  const seesAll = can(user, "task.viewAll");
  const now = today();

  return (
    <>
      <PageHeader
        title="All Projects"
        description={`${seesAll ? "Every program launch." : "Program launches where you have tasks."} You are signed in as ${user.accessLevel}: ${ACCESS_SUMMARY[user.accessLevel]}`}
        actions={
          can(user, "project.create") && (
            <Link href="/projects/new" className={buttonPrimary}>
              New project
            </Link>
          )
        }
      />
      {projects.length === 0 ? (
        <Card className="p-8 text-center text-slate-600">No projects yet.</Card>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {projects.map((p) => {
            return (
              <li key={p.id}>
                <Link href={`/projects/${p.id}`} className="block rounded-lg focus-visible:outline-offset-4">
                  <Card className="p-5 transition hover:border-brand-600">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="font-semibold text-slate-900">{p.name}</h2>
                        <p className="text-sm text-slate-600">
                          {p.siteName || "No site"} · {p.templateName}
                        </p>
                      </div>
                      <ProjectStatusBadge status={p.status} />
                    </div>
                    <p className="mt-3 text-sm text-slate-700">Program starts {formatDisplayDate(p.startDate)}</p>
                    <Suspense fallback={<ProgressPlaceholder />}>
                      <ProjectProgressSummary project={p} user={user} tasks={tasks} now={now} seesAll={seesAll} />
                    </Suspense>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** A project's progress bar and overdue/blocked counts, once its tasks have loaded. */
async function ProjectProgressSummary({ project, user, tasks, now, seesAll }: {
  project: Project;
  user: User;
  tasks: Promise<Task[]>;
  now: string;
  seesAll: boolean;
}) {
  const progress = projectProgress(
    (await tasks).filter((t) => t.projectId === project.id && canViewTask(user, project, t)),
    now,
  );
  return (
    <>
      <div className="mt-3 flex items-center gap-3">
        <ProgressBar percent={progress.percent} label={`${project.name} progress`} />
        <span className="whitespace-nowrap text-xs text-slate-600">
          {progress.complete}/{progress.total} {seesAll ? "done" : "of yours done"}
        </span>
      </div>
      <div className="mt-3 flex gap-2">
        {progress.overdue > 0 && <Badge tone="red">{progress.overdue} overdue</Badge>}
        {progress.blocked > 0 && <Badge tone="amber">{progress.blocked} blocked</Badge>}
      </div>
    </>
  );
}

function ProgressPlaceholder() {
  return (
    <div className="mt-3 flex items-center gap-3" role="status">
      <div className="h-2 flex-1 rounded-full bg-slate-200 motion-safe:animate-pulse" />
      <span className="text-xs text-slate-500">Loading progress…</span>
    </div>
  );
}
