# CurseForge Uploader

An action for interacting with the [CurseForge file upload API](https://support.curseforge.com/en/support/solutions/articles/9000197321-curseforge-api)

## Usage/Arguments

| Name           | Description                                                                                                                                                                                                                                                                    | Default Value | Required |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | -------- |
| token          | Token used to authenticate with CurseForge API. Use a repository secret for this.                                                                                                                                                                                              | N/A           | ✅       |
| project_id     | Project id (numerical) to upload file to. You can get the numerical ID from the sidebar on a project page.                                                                                                                                                                     | N/A           | ✅       |
| game_endpoint  | The game subdomain of curseforge.com where the upload request will be made. (`minecraft`, `bukkit`, `kerbal`, etc.)                                                                                                                                                            | N/A           | ✅       |
| file_path      | The path to the file you want to upload.                                                                                                                                                                                                                                       | N/A           | ✅       |
| game_versions  | The game version IDs to select on this file. Separate IDs with commas. See README for more info. Some CurseForge games require an Environment to be selected. If that's the case, this field must contain "Environment:Server" or "Environment:Client".                        | []            | ⚠️       |
| release_type   | The type of this release. Allowed values: `alpha`, `beta`, `release`.                                                                                                                                                                                                          | `release`     | ❌       |
| manual_release | If this file is marked for manual release (won't be published immediately).                                                                                                                                                                                                    | `false`       | ❌       |
| display_name   | The display name for this file.                                                                                                                                                                                                                                                | Filename      | ❌       |
| changelog      | Raw changelog text.                                                                                                                                                                                                                                                            | N/A           | ❌       |
| changelog_file | Path to a changelog file. Relative paths use GITHUB_WORKSPACE.                                                                                                                                                                                                                 | N/A           | ❌       |
| changelog_type | The type of the changelog. Allowed values: `text`, `html` (aka. WYSIWYG), `markdown`. Automatically inferred from the file extension when omitted.                                                                                                                             | N/A           | ❌       |
| relations      | List of projects this file is related to and their relation type. Separate with commas. Format: `projectslug:relationType` (slug is found in project URL) - Valid relationTypes are: `embeddedLibrary`, `incompatible`, `optionalDependency`, `requiredDependency`, and `tool` | []            | ❌       |
| parent_file_id | The id of the parent file to put this file under. (File IDs are integers, found in the URL)                                                                                                                                                                                    | None          | ❌       |

You can provide changelog content in two ways:

- `changelog`: Pass the changelog directly as text.
- `changelog_file`: Provide a path to a file containing the changelog.

Only one of these inputs can be used at a time. Relative file paths are resolved from `GITHUB_WORKSPACE`.

When using `changelog_file`, the changelog type is automatically inferred from its extension:

- `.md` / `.markdown`: Markdown
- `.html` / `.htm`: HTML
- Other extensions: Text

## Example Workflow

```yml
name: "Build Release"
on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0

      - name: "Set up JDK 17"
        uses: actions/setup-java@v6
        with:
          distribution: "temurin"
          java-version: "17"

      - name: "Build with Gradle"
        id: build
        run: chmod +x gradlew && ./gradlew build publish

      - name: "Upload to CurseForge"
        uses: itsmeow/curseforge-upload@v3
        with:
          file_path: "build/libs/examplemod-${{ steps.build.outputs.version }}.jar"
          game_endpoint: "minecraft"
          changelog_file: "CHANGELOG.md"
          relations: "fabric-api:requiredDependency"
          game_versions: "Minecraft 1.18:1.18.1,Java 17,Fabric,environment:server"
          project_id: "0"
          token: "${{ secrets.CF_API_TOKEN }}"
```

In this example, a file is uploaded with no custom title to project ID 0 in the Minecraft game category, with a dependency on Fabric API and game versions 1.18.1, Java 17, and Fabric loader.

The version in the filepath is not exported by default, so you can add this block to your buildscript to do so:

```groovy
def githubOutput = System.getenv("GITHUB_OUTPUT")

if (githubOutput != null) {
    new File(githubOutput) << "version=${project.version}\n"
}
```

## Getting an API token

Obtain them here: <https://www.curseforge.com/account/api-tokens>

Add the token to your repository's secrets tab to use it, found under Settings.

## Game Version IDs Explained

You **MUST** namespace Minecraft version IDs as there are duplicates in the system for Bukkit. Additionally, Minecraft requires an "Environment" namespaced version to be selected (`environment:server` or `environment:client`).

### API Method

You can use numerical IDs by making a request to and picking your versions from this API:

https://`endpoint`.curseforge.com/api/game/versions?token=`your_token`

Using this method is more efficient request wise, as otherwise the Action will have to search this API before requesting the upload.

### Inspect Element Method

Another method is using Inspect Element on the game version check boxes, the `value` field contains the version ID.

### Convenience Method

However, this is not always convenient. You can also use names and slugs from that API, for example: "1.12.2" and "Java 8" will be automatically parsed into the proper id.

You may encounter issues with names/slugs that have multiple entries with different game version types. The minecraft endpoint has "1.12" 5 separate times with different game version types for Bukkit, Minecraft 1.12, etc.
To fix this, you can prefix a game version with a Type's ID, slug, or name. For example "Minecraft 1.12:1.12" would get you ONLY the Minecraft 1.12 version and not the 4 others.

Another example is "java:Java 8". This filters to anything named "Java 8" with the type matching the slug/name "java".

You can get a list of game version type IDs from this API:

https://`endpoint`.curseforge.com/api/game/version-types?token=`your_token`
