
# setup-npm-publish-action

Action to setup npm and git for npm publish. It appends authentication tokens to local .npmrc file and configures git access so it can commit and push to branches. Git authenticates over HTTPS using a GitHub token, so the token needs permissions to push/open PRs (`contents: write`, `pull-requests: write`), not push access to protected branches directly.

## Inputs

| Input      | Required  | Description                 |
|------------|-----------|-----------------------------|
| email      | no        | Email to use with git       |
| username   | no        | Username to use with git    |
| npmrc-path | no        | Relative path to npmrc file |

## Environment variables

| Variable          | Required  | Description
|-------------------|-----------|-------------------------------------------------------------|
| GITHUB_TOKEN      | no        | Token to authenticate to the git repository over HTTPS. If omitted, git config is skipped (npm-only usage). |
| AUTH_TOKEN_STRING | no        | Authentication string that is injected to local .npmrc file |


## Usage example

The action is used as follows:

```yaml
- uses: smartlyio/setup-npm-publish-action@v1
  env:
    AUTH_TOKEN_STRING: |
      registry = https://myregistry.io/artifactory/api/npm/npm/
      //myregistry.io/artifactory/api/npm/npm/:_authToken=${{ secrets.NPM_TOKEN }}
    GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```
