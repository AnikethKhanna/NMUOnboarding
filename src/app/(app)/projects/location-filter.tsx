"use client";

import Link from "next/link";
import { useRef } from "react";
import { buttonSecondary, inputClass } from "@/components/ui";

interface Option {
  value: string;
  label: string;
}

/**
 * State and City filters for the Projects page. A plain GET form (works without
 * JavaScript via "Apply"); with JavaScript, changing a dropdown applies it immediately.
 */
export function LocationFilter({
  values,
  options,
}: {
  values: { state: string; city: string };
  options: { state: Option[]; city: Option[] };
}) {
  const ref = useRef<HTMLFormElement>(null);
  const active = values.state !== "all" || values.city !== "all";
  const selectClass = (on: boolean) =>
    on ? inputClass.replace("border-slate-300", "border-brand-600 ring-1 ring-brand-600").replace("bg-white", "bg-brand-50") : inputClass;

  return (
    <form
      ref={ref}
      method="get"
      action="/projects"
      aria-label="Filter projects by location"
      className="mb-6 flex flex-wrap items-end gap-3"
    >
      <label className="min-w-44 text-sm">
        <span className="mb-1 block font-medium text-slate-800">State</span>
        <select
          name="state"
          defaultValue={values.state}
          className={selectClass(values.state !== "all")}
          onChange={() => {
            // A city belongs to one state, so picking a new state clears the city.
            const city = ref.current?.elements.namedItem("city");
            if (city instanceof HTMLSelectElement) city.value = "all";
            ref.current?.requestSubmit();
          }}
        >
          {options.state.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="min-w-44 text-sm">
        <span className="mb-1 block font-medium text-slate-800">City</span>
        <select
          name="city"
          defaultValue={values.city}
          className={selectClass(values.city !== "all")}
          onChange={() => ref.current?.requestSubmit()}
        >
          {options.city.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className={`${buttonSecondary} h-[38px]`}>
        Apply
      </button>
      {active && (
        <Link href="/projects" className="pb-2 text-sm font-semibold text-brand-700 hover:underline">
          Clear location
        </Link>
      )}
    </form>
  );
}
