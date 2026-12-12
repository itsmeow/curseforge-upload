import * as core from "@actions/core";
import * as fs from "fs";
import * as path from "path";
import {
  type GameVersionsAPIResponse,
  type GameVersionTypesAPIResponse,
  validate_game_version_response,
  validate_game_version_type_response,
  validate_upload_response,
} from "./api";
import { isID, handled_fetch } from "./util";

interface VersionPair {
  type_id: string | null;
  version_id: string;
}

interface UploadMetadataRelation {
  slug: string;
  projectID?: number;
  type:
    | "embeddedLibrary"
    | "incompatible"
    | "optionalDependency"
    | "requiredDependency"
    | "tool"
    | string;
}
const validRelationTypes = [
  "embeddedLibrary",
  "incompatible",
  "optionalDependency",
  "requiredDependency",
  "tool",
];

interface UploadMetadata {
  changelog: string;
  changelogType?: "text" | "html" | "markdown";
  displayName?: string;
  parentFileID?: number;
  gameVersions?: number[];
  gameVersionNames?: [];
  releaseType: "alpha" | "beta" | "release";
  isMarkedForManualRelease?: boolean;
  relations?: {
    projects: UploadMetadataRelation[];
  };
}

function infer_changelog_type(filePath: string): "text" | "html" | "markdown" {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".md" || ext === ".markdown") {
    return "markdown";
  }
  if (ext === ".html" || ext === ".htm") {
    return "html";
  }
  return "text";
}

function resolve_changelog(
  changelogText: string,
  changelogFile: string,
): {
  changelog: string;
  inferredType?: "text" | "html" | "markdown";
} {
  if (changelogText && changelogFile) {
    core.setFailed(
      "The 'changelog' and 'changelog_file' inputs cannot both be provided. Use 'changelog' for raw text or 'changelog_file' for a file path.",
    );
    process.exit(1);
  }

  if (!changelogFile) {
    return { changelog: changelogText };
  }

  const filePath = path.resolve(
    process.env["GITHUB_WORKSPACE"] || process.cwd(),
    changelogFile,
  );

  let isFile = false;
  try {
    isFile = fs.statSync(filePath).isFile();
  } catch {
    isFile = false;
  }

  if (!isFile) {
    core.setFailed(
      `Changelog file not found or is not a valid file: ${changelogFile} (resolved to ${filePath})`,
    );
    process.exit(1);
  }

  core.debug(`Reading changelog from file: ${filePath}`);
  // Remove the UTF-8 BOM (U+FEFF) that some editors add at the beginning of files.
  // This prevents it from being included in the uploaded changelog and interfering with Markdown parsing.
  const contents = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");

  if (!contents.trim()) {
    core.warning(`Changelog file is empty: ${filePath}`);
  }

  return {
    changelog: contents,
    inferredType: infer_changelog_type(filePath),
  };
}

async function get_requested_game_version_IDs(
  token: string,
  endpoint: string,
): Promise<number[]> {
  let requested_game_versions: Array<string> = core
    .getInput("game_versions", { required: false })
    .split(",")
    .map((version) => version.trim());

  let game_versions: number[] = [];
  let named_version_pairs: VersionPair[] = [];

  // Parse input into categories
  requested_game_versions.forEach((raw_version: string) => {
    if (!raw_version) {
      return;
    }

    if (isID(raw_version)) {
      game_versions.push(parseInt(raw_version));
    } else if (raw_version.includes(":")) {
      let split_version = raw_version.split(":").map((part) => part.trim());
      if (
        split_version.length != 2 ||
        !split_version[1] ||
        split_version[1].length === 0
      ) {
        core.setFailed(
          "Invalid game version type id pair: " +
            split_version +
            " - Valid Format: typeid:versionid",
        );
        process.exit(1);
      }
      named_version_pairs.push({
        type_id: split_version[0] ? split_version[0] : null,
        version_id: split_version[1],
      });
    } else {
      named_version_pairs.push({
        type_id: null,
        version_id: raw_version,
      });
    }
  });

  // Nothing else to do.
  if (named_version_pairs.length === 0) {
    return game_versions;
  }

  // Convert any named keys to IDs
  core.debug("Converting game version names to IDs via CF API request");
  const version_api_data = await handled_fetch<GameVersionsAPIResponse>(
    `https://${endpoint}.curseforge.com/api/game/versions`,
    {
      method: "GET",
      headers: {
        "X-Api-Token": token,
      },
    },
    validate_game_version_response,
  );

  // Fetch version types if there are any non-empty type segments.
  const version_type_api_data: GameVersionTypesAPIResponse =
    named_version_pairs.find(({ type_id }) => !!type_id)
      ? await handled_fetch(
          `https://${endpoint}.curseforge.com/api/game/version-types`,
          {
            method: "GET",
            headers: {
              "X-Api-Token": token,
            },
          },
          validate_game_version_type_response,
        )
      : [];

  // Find any matching version in the versions list.
  const matching_versions = version_api_data.filter((v) => {
    let matching_requests = named_version_pairs.filter(
      ({ version_id }) => version_id === v.name || version_id === v.slug,
    );
    if (matching_requests.length === 0) {
      return false;
    }
    return matching_requests.some((matching_request) => {
      let type_request = matching_request.type_id;
      if (!type_request) {
        return type_request === null; // explicitly empty type ID means this is a match. Blank should not be possible, so skip.
      }
      if (isID(type_request)) {
        // type ID matches the requested version's type ID?
        return type_request == v.gameVersionTypeID.toString();
      }
      // It's a name, need to look it up...
      let result = version_type_api_data.filter(
        (version_type) =>
          version_type.name == type_request || version_type.slug == type_request,
      );
      if (result.length != 1 || !result[0]) {
        core.setFailed(
          `Cannot evaluate requested version type '${type_request}' - there were ${result.length} matches from the API (must be exactly 1)`,
        );
        process.exit(1);
      }
      core.debug(
        `Converted version type '${type_request}' to ${result[0].id}`,
      );
      // type ID matches the requested version's type ID (after string lookup)?
      return result[0].id == v.gameVersionTypeID;
    });
  });

  matching_versions.forEach((v) => {
    game_versions.push(v.id);
    core.debug(`Converted ${v.slug} to ${v.id}`);
  });
  return game_versions;
}

async function run() {
  try {
    const token = core.getInput("token", { required: true });
    const projectId = core.getInput("project_id", { required: true });
    if (!isID(projectId)) {
      core.setFailed("Invalid project ID! (Must be a positive integer)");
      process.exit(1);
    }
    const endpoint = core.getInput("game_endpoint", { required: true });
    const filePath = core.getInput("file_path", { required: true });
    if (!fs.existsSync(filePath)) {
      core.setFailed("Specified file at " + filePath + " does not exist!");
      process.exit(1);
    }
    const changelogText = core.getInput("changelog", { required: false });
    const changelogFile = core.getInput("changelog_file", {
      required: false,
    });
    const { changelog, inferredType: inferredChangelogType } =
      resolve_changelog(changelogText, changelogFile);
    const changelogType = core.getInput("changelog_type", { required: false });
    let manualRelease: boolean | string = core.getInput("manual_release", {
      required: false,
    });
    if (manualRelease) {
      if (["true", "True", "TRUE"].includes(manualRelease)) {
        manualRelease = true;
      } else if (["false", "False", "FALSE"].includes(manualRelease)) {
        manualRelease = false;
      } else {
        core.setFailed(
          "manual_release must be a valid boolean value (true/false) or be omitted!",
        );
        process.exit(1);
      }
    } else {
      manualRelease = false;
    }
    const displayName = core.getInput("display_name", { required: false });
    const parentFileIDStr = core.getInput("parent_file_id", {
      required: false,
    });
    if (parentFileIDStr && !isID(parentFileIDStr)) {
      core.setFailed(
        `Invalid parent file ID '${parentFileIDStr}' - must be a positive integer.`,
      );
      process.exit(1);
    }
    const gameVersions = await get_requested_game_version_IDs(token, endpoint);
    const releaseType = core.getInput("release_type", { required: false });
    const relationsString = core.getInput("relations", { required: false });
    const projectRelations: UploadMetadataRelation[] = [];
    relationsString.split(",").map((relation) => relation.trim()).forEach((v) => {
      if (!v) {
        return;
      }
      const projectSplit = v.split(":").map((part) => part.trim());
      if (projectSplit.length !== 2 || !projectSplit[0] || !projectSplit[1]) {
        core.warning(
          `Project relation '${v}' did not have two segments (in format 'id:relationType'). Skipping.`,
        );
        return;
      }
      let relationType = projectSplit[1];
      if (!validRelationTypes.includes(relationType)) {
        core.warning(
          `Invalid project relation type for '${projectSplit}' - must be one of: ${JSON.stringify(validRelationTypes)}. Skipping.`,
        );
        return;
      }
      projectRelations.push({
        slug: projectSplit[0],
        type: relationType,
      });
    });
    if (
      releaseType != "" &&
      releaseType != "alpha" &&
      releaseType != "beta" &&
      releaseType != "release"
    ) {
      core.setFailed(
        `Invalid release type: ${releaseType} (valid values: "alpha", "beta", "release")`,
      );
      process.exit(1);
    }
    if (
      changelogType != "" &&
      changelogType != "markdown" &&
      changelogType != "html" &&
      changelogType != "text"
    ) {
      core.setFailed(
        `Invalid changelog type: ${changelogType} (valid values: "markdown", "html", "text")`,
      );
      process.exit(1);
    }

    const metadata: UploadMetadata = {
      changelog: changelog || "",
      changelogType: changelogType || inferredChangelogType || "markdown",
      releaseType: releaseType == "" ? "release" : releaseType,
    };
    if (gameVersions.length > 0) {
      metadata.gameVersions = gameVersions;
    }
    if (typeof manualRelease === "boolean") {
      metadata.isMarkedForManualRelease = manualRelease;
    }
    if (displayName) {
      metadata.displayName = displayName;
    }
    if (parentFileIDStr) {
      metadata.parentFileID = parseInt(parentFileIDStr);
    }
    if (projectRelations.length > 0) {
      metadata.relations = { projects: projectRelations };
    }
    core.debug(`Request meta: ${JSON.stringify(metadata)}`);

    let formData = new FormData();
    const file = await fs.openAsBlob(filePath);
    formData.append("file", file, path.basename(filePath));
    formData.append("metadata", JSON.stringify(metadata));
    const response = await handled_fetch(
      `https://${endpoint}.curseforge.com/api/projects/${projectId}/upload-file`,
      {
        method: "POST",
        headers: {
          //"Content-Type": "multipart/form-data", this is set by fetch()
          "X-Api-Token": token,
        },
        body: formData,
      },
      validate_upload_response,
    );
    core.setOutput("id", response.id);
  } catch (error) {
    if (typeof error === "string") core.setFailed(error);
    else if (
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof error.message === "string"
    )
      core.setFailed(error.message);
    else core.setFailed("Unknown error");
    throw error;
  }
}

run();
