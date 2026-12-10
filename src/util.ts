import * as core from "@actions/core";
import { ValidateFunction } from "ajv";
import { exit } from "process";

export async function handled_fetch<T>(
  url: string,
  options: RequestInit,
  validator: ValidateFunction<T>,
): Promise<T> {
  try {
    const response = await fetch(url, options);
    // non-200 response can give a JSON body with errorCode/errorMessage properties.
    if (response.status != 200) {
      let json = null;
      try {
        json = await response.json();
      } catch (_) {}
      core.setFailed(
        `Request failed with error ${response.status}: ${response.statusText}\nResponse body was: ${JSON.stringify(json, null, 4)}`,
      );
      exit(1);
    }
    // 200, we can validate it now
    const response_json = await response.json();
    if (!validator(response_json)) {
      core.setFailed(
        `Response from CurseForge API did not conform to expected schema - the underlying API must have changed.`,
      );
      exit(1);
    }
    return response_json;
  } catch (error) {
    if (typeof error === "string") core.setFailed(error);
    else if (
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof error.message === "string"
    )
      core.setFailed(error.message);
    else core.setFailed("Unknown error during fetch");
    exit(1);
  }
}

export function isID(value: string) {
  return /^\d+$/.test(value);
}
