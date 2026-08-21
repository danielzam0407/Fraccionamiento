/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as apiKeys from "../apiKeys.js";
import type * as audit from "../audit.js";
import type * as chat from "../chat.js";
import type * as classify from "../classify.js";
import type * as houses from "../houses.js";
import type * as http from "../http.js";
import type * as incidents from "../incidents.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_budget from "../lib/budget.js";
import type * as lib_calendar from "../lib/calendar.js";
import type * as lib_classification from "../lib/classification.js";
import type * as lib_ids from "../lib/ids.js";
import type * as lib_llm from "../lib/llm.js";
import type * as lib_models from "../lib/models.js";
import type * as lib_pricing from "../lib/pricing.js";
import type * as lib_principal from "../lib/principal.js";
import type * as lib_signature from "../lib/signature.js";
import type * as lib_triage from "../lib/triage.js";
import type * as messages from "../messages.js";
import type * as rateLimit from "../rateLimit.js";
import type * as residents from "../residents.js";
import type * as seed from "../seed.js";
import type * as usage from "../usage.js";
import type * as visits from "../visits.js";
import type * as workspaces from "../workspaces.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  apiKeys: typeof apiKeys;
  audit: typeof audit;
  chat: typeof chat;
  classify: typeof classify;
  houses: typeof houses;
  http: typeof http;
  incidents: typeof incidents;
  "lib/audit": typeof lib_audit;
  "lib/budget": typeof lib_budget;
  "lib/calendar": typeof lib_calendar;
  "lib/classification": typeof lib_classification;
  "lib/ids": typeof lib_ids;
  "lib/llm": typeof lib_llm;
  "lib/models": typeof lib_models;
  "lib/pricing": typeof lib_pricing;
  "lib/principal": typeof lib_principal;
  "lib/signature": typeof lib_signature;
  "lib/triage": typeof lib_triage;
  messages: typeof messages;
  rateLimit: typeof rateLimit;
  residents: typeof residents;
  seed: typeof seed;
  usage: typeof usage;
  visits: typeof visits;
  workspaces: typeof workspaces;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
