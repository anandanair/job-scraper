import type { Job, StepFeeling } from "@/types";
import type { AppliedStatus } from "@/lib/applied-status";
import type { NewStepInput } from "./AddStepDialog";

/** Everything the tracker list and detail panel can do to an application. */
export interface TrackerActions {
  openAddStep: (job: Job) => void;
  addStep: (job: Job, input: NewStepInput) => Promise<void>;
  reviewStep: (job: Job, stepId: string, feeling: StepFeeling) => Promise<void>;
  deleteStep: (job: Job, stepId: string) => Promise<void>;
  followedUp: (job: Job) => Promise<void>;
  remindLater: (job: Job, days: number) => Promise<void>;
  moveTo: (job: Job, status: AppliedStatus) => Promise<void>;
  openOutcome: (job: Job) => void;
  saveNotes: (jobId: string, notes: string) => Promise<void>;
  undoApplication: (job: Job) => Promise<void>;
}
