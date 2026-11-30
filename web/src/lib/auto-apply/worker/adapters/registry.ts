import { AtsAdapter } from "../../types";
import { greenhouseAdapter } from "./greenhouse";
import { leverAdapter } from "./lever";
import { ashbyAdapter } from "./ashby";
import { linkedinEasyApplyAdapter } from "./linkedin-easy-apply";
import { genericAdapter } from "./generic";

const ADAPTERS: AtsAdapter[] = [
  greenhouseAdapter,
  leverAdapter,
  ashbyAdapter,
  linkedinEasyApplyAdapter,
  genericAdapter,
];

export function resolveAtsAdapterForUrl(url: string, htmlHint = ""): AtsAdapter {
  for (const adapter of ADAPTERS) {
    if (adapter.id !== "generic" && adapter.matches(url, htmlHint)) {
      return adapter;
    }
  }
  return genericAdapter;
}
