/**
 * Loads the tasks one person may see in a dashboard-style view (My Tasks,
 * Calendar). Shared so every view applies exactly the same permission rules:
 *
 * - only active programs (not Completed/Cancelled) the user can view;
 * - scope "mine": tasks assigned to the user;
 * - scope "all": every task in those programs, only for people with
 *   "task.viewAll" (parseFilters already forces "mine" for everyone else, and
 *   canViewTask re-checks each task here as a second line of defence).
 *
 * Takes the store as a parameter (instead of calling getStore) so it can be
 * unit-tested against the in-memory store.
 */
import { canViewProject, canViewTask } from "@/lib/auth/permissions";
import type { DashboardRow, Scope } from "@/lib/domain/task-dashboard";
import { parseLocation, type Location } from "@/lib/domain/location";
import { isComplete, openPrerequisites } from "@/lib/domain/task-state";
import type { Project, Site, Task, User } from "@/lib/domain/types";
import type { DataStore } from "./store";

export interface ScopedTasks {
  /** Active programs this user may view */
  projects: Project[];
  projectById: Map<string, Project>;
  /** Tasks in scope that the user may view */
  tasks: Task[];
  /** Tasks in scope plus their prerequisites (for "blocked" checks) */
  byId: Map<string, Task>;
  users: User[];
  userName: Map<string, string>;
  /** City/state of each program's site (programs without a usable site location are missing) */
  locationByProject: Map<string, Location>;
  rows: DashboardRow[];
}

export function isActiveProject(p: Pick<Project, "status">): boolean {
  return p.status !== "Completed" && p.status !== "Cancelled";
}

export async function loadTasksInScope(store: DataStore, user: User, scope: Scope): Promise<ScopedTasks> {
  // The user list doesn't depend on anything else, so fetch it alongside.
  const usersPromise = store.listUsers();
  const sitesPromise = store.listSites();
  // Awaited below; avoid unhandled rejections if an earlier step throws.
  usersPromise.catch(() => {});
  sitesPromise.catch(() => {});
  const projects = (await store.listProjects()).filter((p) => canViewProject(user, p) && isActiveProject(p));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const taskIds = scope === "all" ? projects.flatMap((p) => p.taskIds) : user.assignedTaskIds;
  const tasks = (await store.getTasksByIds(taskIds)).filter((t) => {
    const project = t.projectId ? projectById.get(t.projectId) : undefined;
    if (!project || !canViewTask(user, project, t)) return false;
    return scope === "all" || t.assigneeIds.includes(user.id);
  });
  const inScope = new Set(tasks.map((t) => t.id));
  const [prereqs, users, sites] = await Promise.all([
    store.getTasksByIds([...new Set(tasks.flatMap((t) => t.dependsOnTaskIds))].filter((id) => !inScope.has(id))),
    usersPromise,
    sitesPromise,
  ]);
  const locationByProject = projectLocations(projects, sites);
  const byId = new Map([...tasks, ...prereqs].map((t) => [t.id, t]));
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const rows: DashboardRow[] = tasks.map((t) => ({
    task: t,
    projectName: projectById.get(t.projectId!)!.name,
    blocked: !isComplete(t) && openPrerequisites(t, byId).length > 0,
    assigneeNames: t.assigneeIds.map((id) => userName.get(id) ?? "Unknown"),
    location: locationByProject.get(t.projectId!),
  }));
  return { projects, projectById, tasks, byId, users, userName, locationByProject, rows };
}

/** City/state of each project's site, parsed from the site's Location text. */
export function projectLocations(
  projects: Pick<Project, "id" | "siteId">[],
  sites: Pick<Site, "id" | "location">[],
): Map<string, Location> {
  const siteLocation = new Map(sites.map((s) => [s.id, parseLocation(s.location)]));
  const out = new Map<string, Location>();
  for (const p of projects) {
    const loc = p.siteId ? siteLocation.get(p.siteId) : undefined;
    if (loc && (loc.city || loc.state)) out.set(p.id, loc);
  }
  return out;
}
