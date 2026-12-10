import Ajv, { type JSONSchemaType } from "ajv";
const ajv = new Ajv();

export type GameVersionsAPIResponse = GameVersionResponseEntry[];
export interface GameVersionResponseEntry {
  id: number;
  gameVersionTypeID: number;
  name: string;
  slug: string;
}
const game_version_response_schema: JSONSchemaType<GameVersionsAPIResponse> = {
  type: "array",
  items: {
    type: "object",
    required: ["id", "gameVersionTypeID", "name", "slug"],
    properties: {
      id: { type: "integer" },
      gameVersionTypeID: { type: "integer" },
      name: { type: "string" },
      slug: { type: "string" },
    },
  },
};
export const validate_game_version_response = ajv.compile(
  game_version_response_schema,
);

export type GameVersionTypesAPIResponse = GameVersionTypeResponseEntry[];
export interface GameVersionTypeResponseEntry {
  id: number;
  name: string;
  slug: string;
}
const game_version_type_response_schema: JSONSchemaType<GameVersionTypesAPIResponse> =
  {
    type: "array",
    items: {
      type: "object",
      required: ["id", "name", "slug"],
      properties: {
        id: { type: "integer" },
        name: { type: "string" },
        slug: { type: "string" },
      },
    },
  };
export const validate_game_version_type_response = ajv.compile(
  game_version_type_response_schema,
);

export interface UploadAPIResponse {
  id: number;
}
const upload_response_schema: JSONSchemaType<UploadAPIResponse> = {
  type: "object",
  required: ["id"],
  properties: {
    id: { type: "integer" },
  },
};
export const validate_upload_response = ajv.compile(upload_response_schema);
