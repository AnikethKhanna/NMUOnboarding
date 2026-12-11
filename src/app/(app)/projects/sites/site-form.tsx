"use client";

import { useActionState, useState } from "react";
import { Alert, buttonPrimary, inputClass, labelClass } from "@/components/ui";
import { createSite, type SiteFormState } from "./actions";

/** "Add site" form. City and State are separate so the location is always saved as "City, ST". */
export function SiteForm({ states, siteTypes, from }: {
  states: { code: string; name: string }[];
  siteTypes: readonly string[];
  /** "new-project" sends the person back to New Project with this site chosen */
  from?: string;
}) {
  const [state, action, pending] = useActionState<SiteFormState, FormData>(createSite, {});
  // Controlled inputs, so values survive a failed submit (React resets uncontrolled forms after an action).
  const [values, setValues] = useState({ name: "", city: "", state: "", partnerOrganization: "", siteType: "" });
  const fe = state.fieldErrors ?? {};
  const bind = (key: keyof typeof values) => ({
    id: `site-${key}`,
    name: key,
    value: values[key],
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value })),
    "aria-invalid": fe[key] ? true : undefined,
    "aria-describedby": fe[key] ? `site-${key}-error` : undefined,
    className: `mt-1 ${inputClass}`,
  });
  const error = (key: keyof typeof values) =>
    fe[key] && (
      <p id={`site-${key}-error`} className="mt-1 text-sm text-red-700">
        {fe[key]}
      </p>
    );

  return (
    <form action={action} className="space-y-4" aria-busy={pending}>
      {from && <input type="hidden" name="from" value={from} />}
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <div>
        <label htmlFor="site-name" className={labelClass}>
          Site name
        </label>
        <input {...bind("name")} required maxLength={100} placeholder="e.g. Sample University Pool" />
        {error("name")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="site-city" className={labelClass}>
            City
          </label>
          <input {...bind("city")} required maxLength={80} placeholder="e.g. Seattle" autoComplete="off" />
          {error("city")}
        </div>
        <div>
          <label htmlFor="site-state" className={labelClass}>
            State
          </label>
          <select {...bind("state")} required>
            <option value="" disabled>
              Choose a state…
            </option>
            {states.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
          {error("state")}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="site-partnerOrganization" className={labelClass}>
            Partner organization <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <input {...bind("partnerOrganization")} maxLength={200} placeholder="e.g. Sample University Swim Club" />
          {error("partnerOrganization")}
        </div>
        <div>
          <label htmlFor="site-siteType" className={labelClass}>
            Site type <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <select {...bind("siteType")}>
            <option value="">Not set</option>
            {siteTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          {error("siteType")}
        </div>
      </div>
      <button type="submit" className={buttonPrimary} disabled={pending}>
        {pending ? "Adding site…" : "Add site"}
      </button>
    </form>
  );
}
