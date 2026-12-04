"use client";

import { useActionState, useRef } from "react";
import { Alert, buttonDanger, buttonDangerOutline, buttonSecondary } from "@/components/ui";
import { deleteProject } from "../actions";

/**
 * "Delete project" button. Opens an "Are you sure?" dialog that says exactly
 * what will be deleted; nothing happens until the person confirms there.
 */
export function DeleteProjectButton({ projectId, projectName, taskCount }: {
  projectId: string;
  projectName: string;
  taskCount: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState(deleteProject, {});
  const tasks = `${taskCount} task${taskCount === 1 ? "" : "s"}`;

  return (
    <>
      <button type="button" className={buttonDangerOutline} onClick={() => dialog.current?.showModal()}>
        Delete project
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="delete-project-title"
        aria-describedby="delete-project-body"
        className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-xl border border-slate-200 p-0 shadow-xl backdrop:bg-slate-900/50"
        onCancel={(e) => pending && e.preventDefault() /* Esc can't close it mid-delete */}
      >
        <form action={action} className="space-y-4 p-6">
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="confirm" value="delete" />
          <h2 id="delete-project-title" className="text-lg font-semibold text-slate-900">
            Are you sure?
          </h2>
          <div id="delete-project-body" className="space-y-2 text-sm text-slate-700">
            <p>
              This permanently deletes <strong>{projectName}</strong> and its <strong>{tasks}</strong> from Airtable,
              for everyone. Synced Google Calendar events for these tasks are removed too.
            </p>
            <p className="font-semibold text-red-800">This can&apos;t be undone.</p>
          </div>
          {state.error && <Alert tone="error">{state.error}</Alert>}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              className={buttonSecondary}
              disabled={pending}
              autoFocus /* the safe choice is the default */
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" className={buttonDanger} disabled={pending}>
              {pending ? "Deleting…" : "Yes, delete project"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
