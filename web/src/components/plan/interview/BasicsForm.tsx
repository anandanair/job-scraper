"use client";

import { LocationCombobox } from "@/components/setup/LocationCombobox";
import { JOB_TYPE_LABELS, WORK_MODE_LABELS } from "@/lib/plan/labels";
import type { PlanBasics } from "@/lib/plan/interview/types";
import { JOB_TYPES, WORK_MODES } from "@/lib/plan/types";
import { ChoiceChips, FieldLabel, ListField } from "../fields";
import { SalaryField } from "../SalaryField";
import { usePlaces } from "../usePlaces";
import { WorkPermissionField } from "../WorkPermissionField";

/** The facts everyone is asked for before the questions. */
export function BasicsForm({ basics, onChange }: { basics: PlanBasics; onChange: (basics: PlanBasics) => void }) {
  const places = usePlaces();
  const update = (changes: Partial<PlanBasics>) => onChange({ ...basics, ...changes });
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <FieldLabel>Where do you want to work?</FieldLabel>
        <LocationCombobox
          locations={places}
          selectedLocation={basics.place?.name ?? ""}
          onSelect={({ name, geoId }) => update({ place: { name, geoId } })}
        />
      </div>
      <ChoiceChips
        label="Ways of working"
        hint="Choose all that are fine. None means you're open to anything."
        options={WORK_MODES}
        labels={WORK_MODE_LABELS}
        value={basics.workModes}
        onChange={(workModes) => update({ workModes })}
      />
      <ChoiceChips
        label="Job types"
        hint="Choose all that are fine. None means you're open to anything."
        options={JOB_TYPES}
        labels={JOB_TYPE_LABELS}
        value={basics.jobTypes}
        onChange={(jobTypes) => update({ jobTypes })}
      />
      <SalaryField
        value={basics.salaryFloor}
        fallbackCurrency={basics.place?.name.toLowerCase().includes("singapore") ? "SGD" : "USD"}
        onChange={(salaryFloor) => update({ salaryFloor })}
      />
      <WorkPermissionField value={basics.workAuthorization} onChange={(workAuthorization) => update({ workAuthorization })} />
      <ListField
        label="Languages you can work in"
        hint="We start with the ones in your resume. A job that needs another language won't count as a good match."
        items={basics.languages}
        onChange={(languages) => update({ languages })}
        placeholder="e.g. English"
        limit={10}
        maxLength={40}
      />
    </div>
  );
}
