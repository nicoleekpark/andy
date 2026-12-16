/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as aiPermission from "../aiPermission.js";
import type * as answer from "../answer.js";
import type * as answerPrompt from "../answerPrompt.js";
import type * as appleSignIn from "../appleSignIn.js";
import type * as appleTokens from "../appleTokens.js";
import type * as calendar from "../calendar.js";
import type * as calendarMatch from "../calendarMatch.js";
import type * as calendarNames from "../calendarNames.js";
import type * as claude from "../claude.js";
import type * as claudeModels from "../claudeModels.js";
import type * as cleanup from "../cleanup.js";
import type * as email from "../email.js";
import type * as emailPrompt from "../emailPrompt.js";
import type * as embeddingModel from "../embeddingModel.js";
import type * as embeddings from "../embeddings.js";
import type * as entityType from "../entityType.js";
import type * as eventPrompt from "../eventPrompt.js";
import type * as extraction from "../extraction.js";
import type * as extractionPrompt from "../extractionPrompt.js";
import type * as featureFlags from "../featureFlags.js";
import type * as followUp from "../followUp.js";
import type * as followUpScope from "../followUpScope.js";
import type * as naming from "../naming.js";
import type * as notes from "../notes.js";
import type * as offline from "../offline.js";
import type * as offlineViews from "../offlineViews.js";
import type * as people from "../people.js";
import type * as peopleSearch from "../peopleSearch.js";
import type * as photos from "../photos.js";
import type * as possessive from "../possessive.js";
import type * as profiles from "../profiles.js";
import type * as promptBoundary from "../promptBoundary.js";
import type * as search from "../search.js";
import type * as spendLimit from "../spendLimit.js";
import type * as users from "../users.js";
import type * as writeTo from "../writeTo.js";
import type * as writeToClaude from "../writeToClaude.js";
import type * as writeToPrompt from "../writeToPrompt.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  aiPermission: typeof aiPermission;
  answer: typeof answer;
  answerPrompt: typeof answerPrompt;
  appleSignIn: typeof appleSignIn;
  appleTokens: typeof appleTokens;
  calendar: typeof calendar;
  calendarMatch: typeof calendarMatch;
  calendarNames: typeof calendarNames;
  claude: typeof claude;
  claudeModels: typeof claudeModels;
  cleanup: typeof cleanup;
  email: typeof email;
  emailPrompt: typeof emailPrompt;
  embeddingModel: typeof embeddingModel;
  embeddings: typeof embeddings;
  entityType: typeof entityType;
  eventPrompt: typeof eventPrompt;
  extraction: typeof extraction;
  extractionPrompt: typeof extractionPrompt;
  featureFlags: typeof featureFlags;
  followUp: typeof followUp;
  followUpScope: typeof followUpScope;
  naming: typeof naming;
  notes: typeof notes;
  offline: typeof offline;
  offlineViews: typeof offlineViews;
  people: typeof people;
  peopleSearch: typeof peopleSearch;
  photos: typeof photos;
  possessive: typeof possessive;
  profiles: typeof profiles;
  promptBoundary: typeof promptBoundary;
  search: typeof search;
  spendLimit: typeof spendLimit;
  users: typeof users;
  writeTo: typeof writeTo;
  writeToClaude: typeof writeToClaude;
  writeToPrompt: typeof writeToPrompt;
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
