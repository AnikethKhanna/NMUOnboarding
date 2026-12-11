import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Alert, Card, PageHeader, ProgressBar, ProjectStatusBadge, Badge, buttonPrimary, buttonSecondary } from "@/components/ui";
import { requireUser } from "@/lib/auth/current-user";
import { ACCESS_SUMMARY, can, canViewProject, canViewTask } from "@/lib/auth/permissions";
import { getStore } from "@/lib/data";
import { projectLocations } from "@/lib/data/task-scope";
import { formatDisplayDate, today } from "@/lib/domain/dates";
import { cityKey, locationOptions, matchesLocation, stateCode } from "@/lib/domain/location";
import { projectProgress } from "@/lib/domain/task-state";
import type { Project, Task, User } from "@/lib/domain/types";
import { LocationFilter } from "./location-filter";

export const metadata: Metadata = { title: "Projects" };

/**
 * Projects (Feature C, basic). Admins see every project; Staff see projects
 * where they have tasks, with progress counted over their own tasks only.
 * Can be narrowed to a state and city (from each project's site location).
 */
export default async function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  const user = await requireUser();
  const store = getStore();
  const params = await searchParams;
  const deleted = params.deleted;
  const param = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : "");
  const location = { state: stateCode(param("state")) || "all", city: param("city").trim().slice(0, 100) || "all" };

  // Active work first; finished projects (history) at the end.
  const done = (p: { status: string }) => (p.status === "Completed" || p.status === "Cancelled" ? 1 : 0);
  const [allProjects, sites] = await Promise.all([store.listProjects(), store.listSites()]);
  const visible = allProjects.filter((p) => canViewProject(user, p)).sort((a, b) => done(a) - done(b));
  const locationByProject = projectLocations(visible, sites);
  const projects = visible.filter((p) => matchesLocation(locationByProject.get(p.id), location));
  const locations = locationOptions(visible.map((p) => locationByProject.get(p.id)), location.state);
  const hasLocations = locations.state.length > 1 || locations.city.length > 1;
  // Tasks only feed the progress bars, which stream in once they arrive, so
  // the project cards show straight away instead of waiting for every task.
  const tasks = store.getTasksByIds(projects.flatMap((p) => p.taskIds));
  const seesAll = can(user, "task.viewAll");
  const now = today();

  return (
    <>
      <PageHeader
        title="Projects"
        description={`${seesAll ? "Every program launch." : "Program launches where you have tasks."} You are signed in as ${user.accessLevel}: ${ACCESS_SUMMARY[user.accessLevel]}`}
        actions={
          <>
            {can(user, "admin.manage") && (
              <Link href="/projects/sites" className={buttonSecondary}>
                Sites
              </Link>
            )}
            {can(user, "project.create") && (
              <Link href="/projects/new" className={buttonPrimary}>
                New project
              </Link>
            )}
          </>
        }
      />
      {deleted === "1" && (
        <div className="mb-6">
          <Alert tone="success">Project deleted, along with its tasks.</Alert>
        </div>
      )}
      {hasLocations && <LocationFilter values={location} options={locations} />}
      {visible.length === 0 ? (
        <Card className="p-8 text-center text-slate-600">No projects yet.</Card>
      ) : projects.length === 0 ? (
        <Card className="p-8 text-center text-slate-600">
          No projects in this location.{" "}
          <Link href="/projects" className="font-semibold text-brand-700 hover:underline">
            Show all projects
          </Link>
        </Card>
      ) : (
        <>
        <Suspense fallback={<OverallProgressPlaceholder />}>
          <OverallProgressSummary projects={projects} user={user} tasks={tasks} now={now} seesAll={seesAll} />
        </Suspense>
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
                          {p.siteName || "No site"}
                          {locationByProject.has(p.id) && <> ({locationLabel(locationByProject.get(p.id)!)})</>} ·{" "}
                          {p.templateName}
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
        </>
      )}
    </>
  );
}

function locationLabel(loc: { city: string; state: string }): string {
  return loc.city ? cityKey(loc) : loc.state;
}

/**
 * Progress across every visible project: task completion over in-flight
 * projects (finished and cancelled ones would skew it), plus how many projects
 * are done.
 */
async function OverallProgressSummary({ projects, user, tasks, now, seesAll }: {
  projects: Project[];
  user: User;
  tasks: Promise<Task[]>;
  now: string;
  seesAll: boolean;
}) {
  const inFlight = new Map(
    projects.filter((p) => p.status !== "Completed" && p.status !== "Cancelled").map((p) => [p.id, p]),
  );
  const inFlightTasks = (await tasks).filter((t) => {
    const project = t.projectId ? inFlight.get(t.projectId) : undefined;
    return !!project && canViewTask(user, project, t);
  });
  const progress = projectProgress(inFlightTasks, now);
  const counted = projects.filter((p) => p.status !== "Cancelled");
  const completed = counted.filter((p) => p.status === "Completed").length;
  const projectPercent = counted.length ? Math.round((completed / counted.length) * 100) : 0;

  return (
    <Card className="mb-6 p-5">
      <h2 className="font-semibold text-slate-900">Overall progress</h2>
      <div className="mt-4 grid gap-5 md:grid-cols-2">
        <div>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium text-slate-800">{seesAll ? "Tasks in active projects" : "Your tasks in active projects"}</span>
            <span className="text-slate-600">{progress.percent}%</span>
          </div>
          <div className="mt-2">
            <ProgressBar percent={progress.percent} label="Overall task progress across active projects" />
          </div>
          <p className="mt-2 text-xs text-slate-600">
            {progress.complete} of {progress.total} done across {inFlight.size} active project{inFlight.size === 1 ? "" : "s"}
          </p>
          <div className="mt-2 flex gap-2">
            {progress.overdue > 0 && <Badge tone="red">{progress.overdue} overdue</Badge>}
            {progress.blocked > 0 && <Badge tone="amber">{progress.blocked} blocked</Badge>}
          </div>
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium text-slate-800">Projects completed</span>
            <span className="text-slate-600">{projectPercent}%</span>
          </div>
          <div className="mt-2">
            <ProgressBar percent={projectPercent} label="Share of projects completed" />
          </div>
          <p className="mt-2 text-xs text-slate-600">
            {completed} of {counted.length} project{counted.length === 1 ? "" : "s"} completed (cancelled not counted)
          </p>
        </div>
      </div>
    </Card>
  );
}

function OverallProgressPlaceholder() {
  return (
    <Card className="mb-6 p-5">
      <h2 className="font-semibold text-slate-900">Overall progress</h2>
      <div className="mt-4 flex items-center gap-3" role="status">
        <div className="h-2 flex-1 rounded-full bg-slate-200 motion-safe:animate-pulse" />
        <span className="text-xs text-slate-500">Loading progress…</span>
      </div>
    </Card>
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
