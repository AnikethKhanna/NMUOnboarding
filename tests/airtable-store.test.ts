/**
 * Exercises the real AirtableStore + AirtableClient against FakeAirtable.
 * This verifies request shapes, batching and field mapping, but NOT the real
 * Airtable service — run `npm run airtable:inspect` against NMU's base for that.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { AirtableClient } from "@/lib/airtable/client";
import { AIRTABLE_SCHEMA as S } from "@/lib/airtable/schema";
import { AirtableStore } from "@/lib/data/airtable-store";
import { SAMPLE_TEMPLATES } from "@/lib/data/sample-data";
import { generateTaskDrafts } from "@/lib/domain/generate-tasks";
import { FakeAirtable } from "./fake-airtable";

let fake: FakeAirtable;
let store: AirtableStore;
let ids: { admin: string; staff: string; site: string; template: string; big: string };

/** Copy a sample template into the fake base (steps first, then their dependency links). */
function seedTemplate(tpl: (typeof SAMPLE_TEMPLATES)[number]): string {
  const F = S.steps.fields;
  const template = fake.seed(S.templates.table, { [S.templates.fields.name]: tpl.name, [S.templates.fields.active]: true });
  const stepIdMap = new Map<string, string>();
  for (const s of tpl.steps) {
    stepIdMap.set(s.id, fake.seed(S.steps.table, {
      [F.title]: s.title, [F.template]: [template], [F.order]: s.order, [F.phase]: s.phase,
      [F.offsetAmount]: s.offsetAmount, [F.offsetUnit]: s.offsetUnit, [F.timing]: s.timing, [F.anchor]: s.anchor,
      // Airtable returns a multiple-select as an array of names
      [F.defaultOwnerRoles]: s.defaultOwnerRoles,
    }));
  }
  for (const s of tpl.steps) fake.get(S.steps.table, stepIdMap.get(s.id)!)!.fields[F.dependsOn] = s.dependsOnStepIds.map((d) => stepIdMap.get(d)!);
  return template;
}

beforeEach(() => {
  fake = new FakeAirtable([
    { table: S.tasks.table, field: S.tasks.fields.project, otherTable: S.projects.table, otherField: S.projects.fields.tasks },
    { table: S.tasks.table, field: S.tasks.fields.assignees, otherTable: S.users.table, otherField: S.users.fields.assignedTasks },
    { table: S.projects.table, field: S.projects.fields.team, otherTable: S.users.table, otherField: S.users.fields.projects },
    { table: S.steps.table, field: S.steps.fields.template, otherTable: S.templates.table, otherField: S.templates.fields.steps },
  ]);
  const U = S.users.fields;
  const admin = fake.seed(S.users.table, { [U.name]: "Avery Admin", [U.email]: " Admin@Example.org", [U.accessLevel]: "Admin", [U.active]: true });
  const staff = fake.seed(S.users.table, { [U.name]: "Sam Staff", [U.email]: "staff@example.org", [U.accessLevel]: "Staff", [U.active]: true });
  const site = fake.seed(S.sites.table, { [S.sites.fields.name]: "Sample University Pool" });

  const template = seedTemplate(SAMPLE_TEMPLATES.find((t) => t.id === "tplYmca")!);
  const big = seedTemplate(SAMPLE_TEMPLATES.find((t) => t.id === "tplCollegiate")!);

  store = new AirtableStore(new AirtableClient({ token: "test-token", baseId: "appTEST", fetch: fake.fetch, minIntervalMs: 0, retryDelaysMs: [] }));
  ids = { admin, staff, site, template, big };
});

describe("AirtableStore", () => {
  it("finds users by email case-insensitively and maps access level", async () => {
    const u = await store.getUserByEmail("ADMIN@example.org");
    expect(u).toMatchObject({ id: ids.admin, accessLevel: "Admin", active: true, email: "admin@example.org" });
    expect(await store.getUserByEmail("nobody@example.org")).toBeNull();
  });

  it("loads templates with steps, dependencies and multiple owner roles", async () => {
    const t = await store.getTemplate(ids.template);
    expect(t?.steps).toHaveLength(8);
    const ship = t!.steps.find((s) => s.title === "Ship curriculum materials")!;
    expect(ship.dependsOnStepIds).toHaveLength(1);
    expect(ship).toMatchObject({ offsetAmount: 3, offsetUnit: "Weeks", timing: "Before", anchor: "Program Start", defaultOwnerRoles: ["Operations Director"] });
    const big = (await store.getTemplate(ids.big))!;
    expect(big.steps).toHaveLength(141);
    expect(big.steps.find((s) => s.title === "Select lead instructors")!.defaultOwnerRoles).toEqual(["Program Manager", "Executive Director"]);
  });

  it("creates all 141 spreadsheet tasks in batches of 10", async () => {
    const template = (await store.getTemplate(ids.big))!;
    const { drafts } = generateTaskDrafts({ steps: template.steps, startDate: "2027-06-14", endDate: "2027-06-18" });
    const project = await store.createProjectWithTasks(
      { name: "Big", siteId: ids.site, templateId: ids.big, startDate: "2027-06-14", endDate: "2027-06-18", teamUserIds: [], createdByUserId: ids.admin },
      drafts,
    );
    const counts = fake.requests.filter((r) => r.method === "POST" && r.table === S.tasks.table).map((r) => r.count);
    expect(counts).toEqual([...Array(14).fill(10), 1]);
    expect(project.taskIds).toHaveLength(141);
    expect(project.status).toBe("Planning");
  });

  it("creates a site and shows it in the (cached) site list straight away", async () => {
    expect((await store.listSites()).map((s) => s.name)).toEqual(["Sample University Pool"]); // now cached
    const site = await store.createSite({ name: "Lakeside Pool", location: "Tacoma, WA", partnerOrganization: "", siteType: "YMCA" });
    expect(site).toMatchObject({ name: "Lakeside Pool", location: "Tacoma, WA", siteType: "YMCA", partnerOrganization: "" });
    expect((await store.listSites()).map((s) => s.name).sort()).toEqual(["Lakeside Pool", "Sample University Pool"]);
  });

  it("deletes a project's tasks (in batches of 10) before the project itself", async () => {
    const template = (await store.getTemplate(ids.big))!;
    const { drafts } = generateTaskDrafts({ steps: template.steps, startDate: "2027-06-14", endDate: "2027-06-18" });
    const keep = await store.createProjectWithTasks(
      { name: "Keep", siteId: ids.site, templateId: ids.template, startDate: "2027-06-14", endDate: null, teamUserIds: [], createdByUserId: ids.admin },
      generateTaskDrafts({ steps: (await store.getTemplate(ids.template))!.steps, startDate: "2027-06-14", endDate: "2027-06-18" }).drafts,
    );
    const doomed = await store.createProjectWithTasks(
      { name: "Doomed", siteId: ids.site, templateId: ids.big, startDate: "2027-06-14", endDate: "2027-06-18", teamUserIds: [], createdByUserId: ids.admin },
      drafts,
    );
    fake.requests.length = 0;

    expect(await store.deleteProject(doomed.id)).toEqual({ deletedTasks: 141 });
    const deletes = fake.requests.filter((r) => r.method === "DELETE");
    expect(deletes.map((r) => r.table)).toEqual([...Array(15).fill(S.tasks.table), S.projects.table]);
    expect(await store.getProject(doomed.id)).toBeNull();
    expect(await store.getTasksByIds(doomed.taskIds)).toEqual([]);
    // Other programs are untouched.
    expect((await store.getTasksByIds(keep.taskIds)).length).toBe(keep.taskIds.length);
    expect(await store.deleteProject(doomed.id)).toEqual({ deletedTasks: 0 });
  });

  it("creates a project with generated tasks, dependencies, and a status that persists", async () => {
    const template = (await store.getTemplate(ids.template))!;
    const { drafts } = generateTaskDrafts({
      steps: template.steps, startDate: "2027-04-15", endDate: "2027-05-20",
      roleAssignments: { "Site Partner": [ids.staff] },
    });

    const project = await store.createProjectWithTasks(
      { name: "Spring 2027 – Sample U", siteId: ids.site, templateId: ids.template, startDate: "2027-04-15", endDate: "2027-05-20", teamUserIds: [ids.staff], createdByUserId: ids.admin },
      drafts,
    );


    expect(project).toMatchObject({ name: "Spring 2027 – Sample U", status: "Planning", siteName: "Sample University Pool", templateName: template.name, startDate: "2027-04-15" });
    expect(project.taskIds).toHaveLength(8);
    expect(project.teamUserIds.sort()).toEqual([ids.admin, ids.staff].sort());

    const tasks = await store.getTasksByIds(project.taskIds);
    const ship = tasks.find((t) => t.title === "Ship curriculum materials")!;
    expect(ship.dueDate).toBe("2027-03-25");
    expect(ship.status).toBe("Not Started");
    expect(ship.dependsOnTaskIds.map((id) => tasks.find((t) => t.id === id)!.title)).toEqual(["Confirm shipping address"]);
    expect(tasks.find((t) => t.title === "Confirm YMCA has opened registration")!.assigneeIds).toEqual([ids.staff]);

    // Staff user's inverse links now include the project and their tasks (used for access checks)
    const staff = (await store.getUser(ids.staff))!;
    expect(staff.projectIds).toEqual([project.id]);
    expect(staff.assignedTaskIds.length).toBeGreaterThan(0);

    // Status change persists (re-read from "Airtable")
    await store.updateTask(ship.id, { status: "Done" });
    const reread = (await store.getTask(ship.id))!;
    expect(reread.status).toBe("Done");
    expect(reread.completedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await store.updateTask(ship.id, { status: "In Progress" });
    expect((await store.getTask(ship.id))!.completedAt).toBeNull();
  });

  it("does not modify template records when creating projects", async () => {
    const before = JSON.stringify(fake.all(S.steps.table).map((r) => ({ ...r, fields: { ...r.fields } })));
    const template = (await store.getTemplate(ids.template))!;
    const { drafts } = generateTaskDrafts({ steps: template.steps, startDate: "2027-04-15", endDate: null });
    await store.createProjectWithTasks({ name: "P", siteId: ids.site, templateId: ids.template, startDate: "2027-04-15", endDate: null, teamUserIds: [], createdByUserId: ids.admin }, drafts);
    // Only inverse "Tasks generated from this step" style links could change; core step fields must not.
    expect(fake.requests.some((r) => r.method !== "GET" && r.table === S.steps.table)).toBe(false);
    expect(fake.requests.some((r) => r.method !== "GET" && r.table === S.templates.table)).toBe(false);
    expect(before.length).toBeGreaterThan(0);
  });

  it("leaves the project in 'Setting Up' if task creation fails", async () => {
    const template = (await store.getTemplate(ids.template))!;
    const { drafts } = generateTaskDrafts({ steps: template.steps, startDate: "2027-04-15", endDate: null });
    const failing = new AirtableStore(new AirtableClient({
      token: "t", baseId: "appTEST", minIntervalMs: 0, retryDelaysMs: [],
      fetch: async (url, init) =>
        init?.method === "POST" && url.includes(encodeURIComponent(S.tasks.table))
          ? new Response(JSON.stringify({ error: { type: "SERVER_ERROR" } }), { status: 500 })
          : fake.fetch(url, init),
    }));
    await expect(
      failing.createProjectWithTasks({ name: "Broken", siteId: ids.site, templateId: ids.template, startDate: "2027-04-15", endDate: null, teamUserIds: [], createdByUserId: ids.admin }, drafts),
    ).rejects.toThrow(/Airtable request failed \(500\)/);
    const projects = await store.listProjects();
    expect(projects.find((p) => p.name === "Broken")?.status).toBe("Setting Up");
  });
});

describe("AirtableClient", () => {
  it("retries on 429 and then succeeds", async () => {
    let calls = 0;
    const client = new AirtableClient({
      token: "t", baseId: "app", minIntervalMs: 0, retryDelaysMs: [1, 1],
      fetch: async () => (++calls < 3 ? new Response("{}", { status: 429 }) : new Response(JSON.stringify({ records: [] }), { status: 200 })),
    });
    expect(await client.list("Users")).toEqual([]);
    expect(calls).toBe(3);
  });

  it("never includes the token in error messages", async () => {
    const client = new AirtableClient({
      token: "patSECRET123", baseId: "app", minIntervalMs: 0, retryDelaysMs: [],
      fetch: async () => new Response(JSON.stringify({ error: { type: "INVALID_PERMISSIONS", message: "nope" } }), { status: 403 }),
    });
    const err = await client.list("Users").catch((e: Error) => e);
    expect(String(err)).not.toContain("patSECRET123");
    expect(String(err)).toContain("403");
  });
});

describe("AirtableStore load-time behaviour", () => {
  it("fetches records by ID with one POST /listRecords per 100 IDs", async () => {
    const big = (await store.getTemplate(ids.big))!; // 141 steps
    expect(big.steps).toHaveLength(141);
    const stepReads = fake.requests.filter((r) => r.table === S.steps.table);
    expect(stepReads).toHaveLength(2);
    expect(stepReads.every((r) => r.listRecords)).toBe(true);
  });

  it("reuses the user list and site/template names instead of re-reading them", async () => {
    const project = await createSmallProject();
    fake.requests = [];
    await Promise.all([store.listUsers(), store.listUsers()]);
    await store.listUsers();
    await store.getProject(project.id);
    await store.listProjects();
    const tables = fake.requests.map((r) => r.table);
    expect(tables.filter((t) => t === S.users.table)).toHaveLength(1);
    expect(tables.filter((t) => t === S.sites.table)).toHaveLength(0); // already loaded by createProjectWithTasks
    expect(tables.filter((t) => t === S.templates.table)).toHaveLength(0);
  });

  it("returns a copy of the cached user list", async () => {
    (await store.listUsers())[0].name = "Changed";
    expect((await store.listUsers())[0].name).not.toBe("Changed");
  });

  it("re-reads names when a project links a site that isn't cached yet", async () => {
    const project = await createSmallProject();
    const newSite = fake.seed(S.sites.table, { [S.sites.fields.name]: "New Lake" });
    fake.get(S.projects.table, project.id)!.fields[S.projects.fields.site] = [newSite];
    expect((await store.getProject(project.id))!.siteName).toBe("New Lake");
  });

  it("loads templates' steps by ID and reuses them until a template is created", async () => {
    fake.requests = [];
    const first = await store.listTemplates({ activeOnly: true });
    expect(first.find((t) => t.id === ids.big)!.steps).toHaveLength(141);
    expect(fake.requests.filter((r) => r.table === S.steps.table).every((r) => r.listRecords)).toBe(true);
    await store.listTemplates({ activeOnly: true });
    await store.listSites();
    await store.listSites();
    expect(fake.requests.filter((r) => r.table === S.templates.table)).toHaveLength(1);
    expect(fake.requests.filter((r) => r.table === S.sites.table)).toHaveLength(1);

    const big = first.find((t) => t.id === ids.big)!;
    await store.createTemplate(
      { name: "Copy", programType: "", description: "" },
      big.steps.slice(0, 2).map((st) => ({ ...st, key: st.id, dependsOnKeys: [] })),
    );
    expect((await store.listTemplates({ activeOnly: true })).map((t) => t.name)).toContain("Copy");
  });

  it("can turn the lookup cache off", async () => {
    const uncached = new AirtableStore(
      new AirtableClient({ token: "t", baseId: "appTEST", fetch: fake.fetch, minIntervalMs: 0, retryDelaysMs: [] }),
      { lookupTtlMs: 0 },
    );
    fake.requests = [];
    await uncached.listUsers();
    await uncached.listUsers();
    expect(fake.requests.filter((r) => r.table === S.users.table)).toHaveLength(2);
  });
});

async function createSmallProject() {
  const template = (await store.getTemplate(ids.template))!;
  const { drafts } = generateTaskDrafts({ steps: template.steps, startDate: "2027-06-14", endDate: "2027-06-18" });
  return store.createProjectWithTasks(
    { name: "Cache test", siteId: ids.site, templateId: ids.template, startDate: "2027-06-14", endDate: "2027-06-18", teamUserIds: [], createdByUserId: ids.admin },
    drafts,
  );
}
